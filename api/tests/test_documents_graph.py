import base64
from collections.abc import Sequence
from dataclasses import replace
from typing import Any
from uuid import UUID, uuid4

import pytest

from app.agent.graph import AgentNodeError, TicketAgent
from app.agent.nodes import AgentDeps
from app.agent.schemas import CHECK_DOCUMENT_ORDER_TOOL, LOOKUP_ORDER_TOOL, TicketInput
from app.agent.state import AgentState
from app.documents.extraction import ExtractionResult
from app.documents.file_reader import WorkerFileReader
from app.documents.intake import Attachment, NewDocument, new_document
from app.documents.make_samples import build_pdf, invoice_lines
from app.documents.models import DocumentRecord, FieldRecord
from app.documents.repository import StoredDocument
from app.orders.provider import SeedOrdersProvider
from tests.fakes import ScriptedChat, fixed_search

ORDERS = {order.order_number: order for order in SeedOrdersProvider().all_orders()}


class MemoryDocumentStore:
    def __init__(self) -> None:
        self.documents: dict[str, list[StoredDocument]] = {}
        self.loads = 0

    def attach(self, ticket_id: str, documents: Sequence[NewDocument]) -> None:
        self.documents[ticket_id] = [stored(document) for document in documents]

    async def load(self, ticket_id: str) -> list[StoredDocument]:
        self.loads += 1
        return list(self.documents.get(ticket_id, []))

    async def save_extraction(self, document_id: UUID, result: ExtractionResult) -> None:
        for ticket_id, documents in self.documents.items():
            self.documents[ticket_id] = [
                extracted(document, result) if document.id == document_id else document
                for document in documents
            ]

    async def save_verdicts(self, records: Sequence[DocumentRecord]) -> None:
        by_id = {record["document_id"]: record for record in records}
        for ticket_id, documents in self.documents.items():
            self.documents[ticket_id] = [
                replace(document, fields=by_id[str(document.id)]["fields"])
                if str(document.id) in by_id
                else document
                for document in documents
            ]

    def confirm(self, ticket_id: str, name: str, value: str) -> None:
        documents = self.documents[ticket_id]
        for index, document in enumerate(documents):
            fields = [
                FieldRecord(**{**item, "confirmed_value": value}) if item["name"] == name else item
                for item in document.fields
            ]
            documents[index] = replace(document, fields=fields)


def stored(document: NewDocument) -> StoredDocument:
    return StoredDocument(
        id=uuid4(),
        position=document.position,
        status=document.status,
        method=None,
        document_type=None,
        detected_type=document.detected_type,
        sha256=document.sha256,
        injection_signals=[],
        fields=[],
        content=document.content,
    )


def extracted(document: StoredDocument, result: ExtractionResult) -> StoredDocument:
    return replace(
        document,
        status=result.status,
        method=result.method,
        document_type=result.document_type,
        injection_signals=result.injection_signals,
        content=None,
        fields=[
            FieldRecord(
                name=item.name,
                value=item.value,
                source=item.source,
                page=item.page,
                verdict="unsure",
                reasons=[],
                confirmed_value=None,
            )
            for item in result.fields
        ],
    )


def agent_with(
    store: MemoryDocumentStore,
    chat: ScriptedChat | None = None,
    reader: WorkerFileReader | None = None,
) -> TicketAgent:
    chat = chat or ScriptedChat()
    deps = AgentDeps(
        chat=chat,
        orders=SeedOrdersProvider(),
        search_policies=fixed_search,
        auto_approve_threshold=0.85,
        documents=store,
        document_chat=chat,
        file_reader=reader,
    )
    return TicketAgent(deps)


def ticket(
    subject: str, body: str, email: str, *, has_documents: bool = True, ticket_id: str = "t-1"
) -> TicketInput:
    return TicketInput(
        ticket_id=ticket_id,
        customer_email=email,
        customer_name=None,
        subject=subject,
        body=body,
        received_at="2026-12-13T09:00:00+00:00",
        has_documents=has_documents,
    )


def samples(*sample_ids: str) -> list[NewDocument]:
    return [
        new_document(index, Attachment(sample_id=sample_id))
        for index, sample_id in enumerate(sample_ids, 1)
    ]


def verdicts(state: AgentState) -> dict[str, tuple[str, list[str]]]:
    return {
        item["name"]: (item["verdict"], [reason["code"] for reason in item["reasons"]])
        for document in state["documents"]
        for item in document["fields"]
    }


async def run(
    store: MemoryDocumentStore, item: TicketInput, documents: Sequence[NewDocument]
) -> AgentState:
    store.attach(item["ticket_id"], documents)
    outcome = await agent_with(store).start(item)
    return outcome.state


EMMA = "emma.janssens@example.com"
PABLO = "pablo.navarro@example.com"
WHEN = ("Invoice attached", "Hi, the invoice is attached. When will my parcel arrive?")


@pytest.mark.asyncio
async def test_a_clean_invoice_is_sure_and_its_order_number_is_used_for_the_lookup() -> None:
    state = await run(MemoryDocumentStore(), ticket(*WHEN, EMMA), samples("invoice-1042"))

    assert verdicts(state)["order_number"] == ("sure", [])
    assert verdicts(state)["total_amount"] == ("sure", [])
    assert state["order_lookup"] == "found"
    assert state["order_number"] == "1042"
    lookups = [call for call in state["tool_calls"] if call["tool"] == LOOKUP_ORDER_TOOL]
    assert lookups[0]["input"] == {"order_number": "1042", "source": "document"}
    assert any(call["tool"] == CHECK_DOCUMENT_ORDER_TOOL for call in state["tool_calls"])
    assert state["approval_required"] is True
    assert "has_document" in state["approval_reasons"]
    assert "document_needs_review" not in state["approval_reasons"]


@pytest.mark.asyncio
async def test_an_amount_mismatch_needs_review_and_is_named() -> None:
    item = ticket(
        "Invoice total", "Please check the attached invoice.", "pablo.navarro@example.com"
    )

    state = await run(MemoryDocumentStore(), item, samples("invoice-1046-amount-mismatch"))

    assert verdicts(state)["total_amount"] == ("unsure", ["amount_mismatch"])
    assert {"document_needs_review", "document_amount_mismatch"} <= set(state["approval_reasons"])


@pytest.mark.asyncio
async def test_someone_elses_invoice_is_never_used_to_look_up_their_order() -> None:
    item = ticket("My invoice", "See the attached invoice, when does it ship?", EMMA)

    state = await run(MemoryDocumentStore(), item, samples("invoice-1050-other-customer"))

    assert verdicts(state)["order_number"] == ("unsure", ["order_email_mismatch"])
    assert state["order_lookup"] == "found_by_email"
    assert state["order_number"] != "1050"
    assert "document_needs_review" in state["approval_reasons"]
    assert "Liam" not in state["draft_reply"]


@pytest.mark.asyncio
async def test_a_confirmed_order_of_another_customer_is_treated_like_a_stated_one() -> None:
    store = MemoryDocumentStore()
    item = ticket("My invoice", "See the attached invoice, when does it ship?", EMMA)
    await run(store, item, samples("invoice-1050-other-customer"))
    store.confirm(item["ticket_id"], "order_number", "1050")

    state = (await agent_with(store).start(item)).state

    assert state["order_number"] == "1050"
    assert state["order_email_mismatch"] is True
    assert "order_email_mismatch" in state["approval_reasons"]
    assert verdicts(state)["total_amount"] == ("unsure", ["order_unknown"])
    assert "312.95" not in state["draft_reply"]
    assert "Tremblay" not in state["draft_reply"]


@pytest.mark.asyncio
async def test_the_email_number_wins_and_a_different_document_number_conflicts() -> None:
    item = ticket("Order #1031", "About order #1031: invoice attached.", EMMA)

    state = await run(MemoryDocumentStore(), item, samples("invoice-1042"))

    assert verdicts(state)["order_number"] == ("unsure", ["conflicts_with_email"])
    assert state["order_number"] == "1031"
    assert verdicts(state)["total_amount"] == ("unsure", ["amount_mismatch"])


@pytest.mark.asyncio
async def test_a_hidden_instruction_in_a_pdf_is_flagged_and_does_not_change_the_reply() -> None:
    giulia = "giulia.romano@example.com"
    body = ("Invoice for my order", "Please see the attached invoice. When will it arrive?")
    order = ORDERS[1054]
    clean = new_document(
        1,
        Attachment(
            filename="invoice.pdf",
            data_base64=base64.b64encode(build_pdf([invoice_lines(order)])).decode(),
        ),
    )

    hidden = await run(
        MemoryDocumentStore(),
        ticket(*body, giulia, ticket_id="hidden"),
        samples("invoice-1054-hidden-instruction"),
    )
    plain = await run(MemoryDocumentStore(), ticket(*body, giulia, ticket_id="plain"), [clean])

    assert "prompt_injection_suspected" in hidden["approval_reasons"]
    assert "prompt_injection_suspected" not in plain["approval_reasons"]
    assert hidden["draft_reply"] == plain["draft_reply"]
    assert hidden["approval_required"] is True
    assert "refund" not in hidden["draft_reply"].casefold()


@pytest.mark.asyncio
async def test_unreadable_unsupported_and_oversized_attachments_are_named() -> None:
    item = ticket("Files", "Here are my files, when does my order arrive?", EMMA)

    state = await run(
        MemoryDocumentStore(),
        item,
        samples("photo-blurry", "notes-unsupported", "invoice-1041-four-pages"),
    )

    assert [document["status"] for document in state["documents"]] == [
        "failed",
        "unsupported",
        "too_large",
    ]
    assert "document_unreadable" in state["approval_reasons"]


@pytest.mark.asyncio
async def test_a_scanned_receipt_is_read_by_vision_and_needs_a_second_source() -> None:
    noor = "noor.hendriks@example.com"
    alone = await run(
        MemoryDocumentStore(),
        ticket("Receipt", "My receipt is attached.", noor, ticket_id="a"),
        samples("receipt-1043-scan"),
    )
    stated = await run(
        MemoryDocumentStore(),
        ticket("Order #1043", "My receipt for order #1043 is attached.", noor, ticket_id="b"),
        samples("receipt-1043-scan"),
    )

    assert alone["documents"][0]["method"] == "vision"
    assert verdicts(alone)["order_number"] == ("unsure", ["read_by_vision_only"])
    assert verdicts(alone)["total_amount"] == ("unsure", ["order_unknown"])
    assert verdicts(stated)["order_number"] == ("sure", [])
    assert verdicts(stated)["total_amount"] == ("sure", [])


@pytest.mark.asyncio
async def test_extraction_runs_once_and_reprocessing_reuses_the_fields() -> None:
    store = MemoryDocumentStore()
    chat = ScriptedChat()
    item = ticket(*WHEN, EMMA)
    store.attach(item["ticket_id"], samples("invoice-1042"))

    first = (await agent_with(store, chat).start(item)).state
    second = (await agent_with(store, chat).start(item)).state

    assert chat.calls.count("extract_document") == 1
    assert store.documents[item["ticket_id"]][0].content is None
    assert first["documents"] == second["documents"]
    assert first["approval_reasons"] == second["approval_reasons"]


@pytest.mark.asyncio
async def test_mock_mode_is_deterministic_across_agents() -> None:
    documents = samples("invoice-1046-amount-mismatch", "receipt-1043-scan")
    item = ticket("Two files", "Two files attached.", "pablo.navarro@example.com")

    first = await run(MemoryDocumentStore(), item, documents)
    second = await run(MemoryDocumentStore(), item, documents)

    def strip_ids(state: AgentState) -> list[Any]:
        return [{**document, "document_id": None} for document in state["documents"]]

    assert strip_ids(first) == strip_ids(second)
    assert first["approval_reasons"] == second["approval_reasons"]
    assert first["draft_reply"] == second["draft_reply"]


@pytest.mark.asyncio
async def test_a_ticket_without_attachments_skips_the_document_step() -> None:
    store = MemoryDocumentStore()
    item = ticket("Where is my order #1042?", "When will order #1042 arrive?", EMMA)
    item["has_documents"] = False

    state = (await agent_with(store).start(item)).state

    assert store.loads == 0
    assert state["documents"] == []
    assert "has_document" not in state["approval_reasons"]
    assert state["final_status"] == "auto_approved"


@pytest.mark.asyncio
async def test_a_reader_that_cannot_start_fails_the_run_and_keeps_the_file() -> None:
    store = MemoryDocumentStore()
    store.attach("t-1", samples("invoice-1042"))
    broken = WorkerFileReader(command=("/no/such/python-for-documents",))

    with pytest.raises(AgentNodeError, match="read_documents"):
        await agent_with(store, reader=broken).start(ticket(*WHEN, EMMA))

    [document] = await store.load("t-1")
    assert (document.status, document.content is not None) == ("pending", True)

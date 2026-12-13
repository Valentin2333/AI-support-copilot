import asyncio
import base64
from collections.abc import Iterator
from typing import Any
from uuid import UUID, uuid4

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.agent.factory import create_ticket_agent
from app.config import Settings
from app.db import create_pool
from app.documents import repository as documents_repository
from app.documents import service as documents_service
from app.documents.extraction import ExtractedField, ExtractionResult
from app.documents.intake import sample_documents
from app.documents.samples import sample_bytes
from app.llm.daily_budget import DailyBudgetReached
from app.llm.embeddings import MOCK_EMBEDDING_MODEL, embed_texts
from app.main import create_app
from app.orders.provider import SeedOrdersProvider
from app.rag.ingest import ingest_policies
from app.tickets import service
from app.tickets.models import NewTicket
from app.tickets.seed_demo import DEMO_TICKETS, seed_tickets
from tests.conftest import scratch_database
from tests.dashboard import ACTOR_HEADERS, TEST_ACTOR, TEST_DASHBOARD_SECRET, dashboard_client
from tests.signed import TEST_FORM_SECRET, TEST_OUTBOX_SECRET, TEST_WEBHOOK_SECRET, signed_post
from tests.test_documents_reading import broken_png, huge_page_count_pdf

pytestmark = pytest.mark.integration

EMMA = "emma.janssens@example.com"
PABLO = "pablo.navarro@example.com"


@pytest.fixture(scope="module")
def settings(database_url: str) -> Iterator[Settings]:
    with scratch_database(database_url) as url:
        mock_settings = Settings(
            database_url=url,
            llm_mock=True,
            app_env="test",
            webhook_secret=TEST_WEBHOOK_SECRET,
            outbox_secret=TEST_OUTBOX_SECRET,
            test_form_secret=TEST_FORM_SECRET,
            dashboard_api_token=TEST_DASHBOARD_SECRET,
        )

        async def ingest() -> None:
            async with await psycopg.AsyncConnection.connect(url) as conn:
                await ingest_policies(
                    conn, MOCK_EMBEDDING_MODEL, lambda texts: embed_texts(texts, mock_settings)
                )

        asyncio.run(ingest())
        yield mock_settings


def query(settings: Settings, statement: Any, params: Any = None) -> list[tuple[Any, ...]]:
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        cursor = conn.execute(statement, params)
        return cursor.fetchall() if cursor.description else []


def email(
    attachments: list[dict[str, Any]],
    sender: str = EMMA,
    subject: str = "Invoice attached",
    text: str = "Hi, the invoice is attached. When will my parcel arrive?",
) -> dict[str, Any]:
    return {
        "message_id": f"docs-{uuid4()}@mail.example.com",
        "from_email": sender,
        "subject": subject,
        "text": text,
        "source": "n8n",
        "attachments": attachments,
    }


def wait_idle(client: TestClient) -> None:
    app: FastAPI = client.app  # type: ignore[assignment]
    client.portal.call(app.state.intake.wait_idle)  # type: ignore[union-attr]


def submit(client: TestClient, payload: dict[str, Any]) -> dict[str, Any]:
    response = signed_post(client, "/webhooks/email", payload)
    assert response.status_code == 202, response.text
    wait_idle(client)
    detail: dict[str, Any] = client.get(f"/tickets/{response.json()['ticket_id']}").json()
    return detail


def fields_of(document: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {field["name"]: field for field in document["fields"]}


def confirm(
    client: TestClient, ticket: dict[str, Any], values: dict[str, str], position: int = 0
) -> Any:
    document_id = ticket["documents"][position]["id"]
    return client.post(
        f"/tickets/{ticket['id']}/documents/{document_id}/confirm",
        json={"fields": values},
        headers=ACTOR_HEADERS,
    )


def test_attachments_are_read_checked_and_shown_and_their_bytes_deleted(
    settings: Settings,
) -> None:
    payload = email([{"sample_id": "invoice-1042"}, {"sample_id": "notes-unsupported"}])

    with dashboard_client(create_app(settings)) as client:
        ticket = submit(client, payload)

    assert ticket["status"] == "awaiting_approval"
    assert {"has_document", "document_unreadable"} <= set(ticket["approval_reasons"])
    assert "document_needs_review" not in ticket["approval_reasons"]
    assert ticket["found_by_document"] is True
    assert ticket["order_number"] == "1042"
    assert ticket["history"] == []
    invoice, notes = ticket["documents"]
    assert (invoice["status"], invoice["method"], invoice["document_type"]) == (
        "extracted",
        "text_layer",
        "invoice",
    )
    assert (invoice["detected_type"], invoice["pages"], invoice["sample_id"]) == (
        "pdf",
        1,
        "invoice-1042",
    )
    assert invoice["filename"] == "invoice-INV-1042.pdf"
    fields = fields_of(invoice)
    assert fields["total_amount"] == {
        "name": "total_amount",
        "value": "197.00",
        "source": "text_layer",
        "page": 1,
        "verdict": "sure",
        "reasons": [],
        "used": True,
        "blocks_approval": False,
        "will_reprocess": False,
        "confirmed_value": None,
        "confirmed_by": None,
        "confirmed_at": None,
        "line_items": None,
    }
    assert fields["seller_name"]["verdict"] == "not_checked"
    assert fields["line_items"]["line_items"][0] == {
        "description": "Lambswool Throw, Fjord",
        "quantity": 1,
        "amount": "149.00",
    }
    assert (notes["status"], notes["detected_type"], notes["fields"]) == (
        "unsupported",
        "unknown",
        [],
    )
    assert query(settings, "SELECT count(*) FROM document_bytes") == [(0,)]
    calls = query(
        settings,
        "SELECT purpose, step FROM llm_calls WHERE ticket_id = %s AND purpose = "
        "'document_extraction'",
        (ticket["id"],),
    )
    assert calls == [("document_extraction", "read_documents")]
    steps = query(
        settings,
        "SELECT s.step FROM agent_steps s JOIN agent_runs r ON r.id = s.run_id "
        "WHERE r.ticket_id = %s ORDER BY s.seq",
        (ticket["id"],),
    )
    assert steps[0] == ("read_documents",)


def test_bytes_are_kept_only_until_extraction_finishes(settings: Settings) -> None:
    async def run() -> tuple[int, int, str]:
        pool = create_pool(settings.database_url)
        await pool.open(wait=True)
        try:
            new = NewTicket(
                message_id=f"bytes-{uuid4()}",
                customer_email=EMMA,
                subject="Invoice",
                body="Invoice attached.",
                source="eval",
            )
            created = await service.create_ticket(
                pool, new, sample_documents(["invoice-1042", "receipt-1043-scan"])
            )
            ticket_id = created.ticket.id
            before = count_bytes(settings, ticket_id)
            agent = create_ticket_agent(pool, settings, SeedOrdersProvider())
            ticket = await service.process_ticket(pool, agent, ticket_id, demo_mode=False)
            return before, count_bytes(settings, ticket_id), ticket.status
        finally:
            await pool.close()

    before, after, status = asyncio.run(run())

    assert (before, after, status) == (2, 0, "awaiting_approval")


def count_bytes(settings: Settings, ticket_id: UUID) -> int:
    rows = query(
        settings,
        "SELECT count(*) FROM document_bytes b JOIN ticket_documents d ON d.id = b.document_id "
        "WHERE d.ticket_id = %s",
        (ticket_id,),
    )
    return int(rows[0][0])


def test_an_uploaded_file_is_detected_by_its_bytes_not_its_name(settings: Settings) -> None:
    pdf = base64.b64encode(sample_bytes("invoice-1042")).decode()
    payload = email(
        [
            {"filename": "photo.png", "content_type": "image/png", "data_base64": pdf},
            {"filename": "invoice.pdf", "data_base64": base64.b64encode(b"MZ\x90 exe").decode()},
        ]
    )

    with dashboard_client(create_app(settings)) as client:
        ticket = submit(client, payload)

    first, second = ticket["documents"]
    assert (first["filename"], first["detected_type"], first["status"]) == (
        "photo.png",
        "pdf",
        "extracted",
    )
    assert first["sample_id"] is None
    assert (second["detected_type"], second["status"]) == ("unknown", "unsupported")


def test_demo_mode_refuses_uploads_on_both_endpoints(settings: Settings) -> None:
    demo = settings.model_copy(update={"demo_mode": True})
    pdf = base64.b64encode(sample_bytes("invoice-1042")).decode()
    upload = email([{"sample_id": "invoice-1042"}, {"filename": "a.pdf", "data_base64": pdf}])
    form_upload = without_source(upload)

    with dashboard_client(create_app(demo)) as client:
        refused = signed_post(client, "/webhooks/email", upload)
        refused_form = signed_post(client, "/webhooks/test-form", form_upload)

    assert refused.status_code == 422
    assert refused.json()["detail"] == [
        {
            "loc": ["body", "attachments", 1, "data_base64"],
            "msg": "file uploads are turned off in the public demo (DEMO_MODE): attach a "
            "built-in sample with sample_id instead",
            "type": "demo_mode_upload",
        }
    ]
    assert refused_form.status_code == 422
    assert refused_form.json()["detail"][0]["type"] == "demo_mode_upload"
    assert query(
        settings, "SELECT count(*) FROM tickets WHERE message_id = %s", (upload["message_id"],)
    ) == [(0,)]


def without_source(payload: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in payload.items() if key != "source"}


def test_demo_mode_accepts_a_sample_on_the_test_form(settings: Settings) -> None:
    demo = settings.model_copy(update={"demo_mode": True})
    payload = without_source(email([{"sample_id": "invoice-1042"}]))

    with dashboard_client(create_app(demo)) as client:
        response = signed_post(client, "/webhooks/test-form", payload)
        wait_idle(client)
        ticket = client.get(f"/tickets/{response.json()['ticket_id']}").json()

    assert response.status_code == 202
    assert ticket["documents"][0]["status"] == "extracted"


@pytest.mark.parametrize(
    ("attachments", "fragment"),
    [
        ([{"sample_id": "invoice-1042"}] * 4, "at most 3"),
        ([{"sample_id": "nope"}], "unknown sample_id"),
        ([{"filename": "a.pdf", "data_base64": "%%%"}], "not standard base64"),
        ([{"filename": "../a.pdf", "data_base64": "JVBERi0="}], "path separators"),
        ([{"data_base64": "JVBERi0="}], "filename is required"),
    ],
)
def test_attachment_limits_answer_422(
    settings: Settings, attachments: list[dict[str, Any]], fragment: str
) -> None:
    with dashboard_client(create_app(settings)) as client:
        response = signed_post(client, "/webhooks/email", email(attachments))

    assert response.status_code == 422
    assert fragment in response.text


def test_the_body_limit_fits_ten_mib_of_base64_but_the_outbox_stays_small(
    settings: Settings,
) -> None:
    four_mib = base64.b64encode(b"%PDF-" + b"0" * (4 * 1024 * 1024 - 5)).decode()
    big = {"filename": "big.pdf", "data_base64": four_mib}
    payload = email([big, big])

    with dashboard_client(create_app(settings)) as client:
        accepted = signed_post(client, "/webhooks/email", payload)
        wait_idle(client)
        outbox = signed_post(
            client, "/outbox/claim", {"claim_id": str(uuid4()), "x": "0" * 300_000}
        )

    assert accepted.status_code == 202
    assert outbox.status_code == 413


def mismatch_ticket(client: TestClient) -> dict[str, Any]:
    return submit(
        client,
        email(
            [{"sample_id": "invoice-1046-amount-mismatch"}],
            sender=PABLO,
            subject="My invoice shows a different total",
            text="Hello, the attached invoice shows a different total. Could you check it?",
        ),
    )


def test_approval_is_refused_while_a_used_field_is_unsure(settings: Settings) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        refused = client.post(
            f"/tickets/{ticket['id']}/decision", json={"action": "approve"}, headers=ACTOR_HEADERS
        )
        edit_refused = client.post(
            f"/tickets/{ticket['id']}/decision",
            json={"action": "edit", "reply_text": "Hi"},
            headers=ACTOR_HEADERS,
        )
        confirmed = confirm(client, ticket, {"total_amount": "109.00"})
        reasons_after_confirm = client.get(f"/tickets/{ticket['id']}").json()["approval_reasons"]
        approved = client.post(
            f"/tickets/{ticket['id']}/decision", json={"action": "approve"}, headers=ACTOR_HEADERS
        )
        detail = client.get(f"/tickets/{ticket['id']}").json()

    document_id = ticket["documents"][0]["id"]
    total = fields_of(ticket["documents"][0])["total_amount"]
    assert total["verdict"] == "unsure"
    assert total["reasons"] == [{"code": "amount_mismatch", "expected": "98.10"}]
    assert total["blocks_approval"] is True
    assert {"document_needs_review", "document_amount_mismatch"} <= set(ticket["approval_reasons"])
    assert refused.status_code == edit_refused.status_code == 409
    assert refused.json()["detail"] == {
        "code": "document_fields_unconfirmed",
        "message": "confirm or correct every unsure document field before approving",
        "fields": [{"document_id": document_id, "name": "total_amount"}],
    }
    assert confirmed.status_code == 200
    body = confirmed.json()
    assert body["reprocessing"] is False
    confirmed_total = fields_of(body["document"])["total_amount"]
    assert (confirmed_total["confirmed_value"], confirmed_total["confirmed_by"]) == (
        "109.00",
        TEST_ACTOR,
    )
    assert confirmed_total["blocks_approval"] is False
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert "document_needs_review" not in reasons_after_confirm
    assert "document_amount_mismatch" in reasons_after_confirm
    assert [
        (event["kind"], event["field"], event["value"], event["previous_value"], event["actor"])
        for event in detail["history"]
    ] == [("document_field_confirmed", "total_amount", "109.00", "109.00", TEST_ACTOR)]


def test_a_rejection_is_allowed_with_unsure_fields(settings: Settings) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        rejected = client.post(
            f"/tickets/{ticket['id']}/decision", json={"action": "reject"}, headers=ACTOR_HEADERS
        )

    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"


def test_a_correction_reprocesses_the_ticket_with_the_corrected_value(settings: Settings) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        corrected = confirm(client, ticket, {"total_amount": "98,1", "currency": "EUR"})
        status_right_after = corrected.json()["document"]
        wait_idle(client)
        detail = client.get(f"/tickets/{ticket['id']}").json()

    assert corrected.status_code == 200
    assert corrected.json()["reprocessing"] is True
    assert status_right_after["id"] == ticket["documents"][0]["id"]
    assert detail["status"] == "awaiting_approval"
    assert detail["reprocessed_by"] == TEST_ACTOR
    total = fields_of(detail["documents"][0])["total_amount"]
    assert (total["value"], total["confirmed_value"], total["verdict"]) == (
        "109.00",
        "98.10",
        "sure",
    )
    assert "document_amount_mismatch" not in detail["approval_reasons"]
    assert "document_needs_review" not in detail["approval_reasons"]
    assert [event["kind"] for event in detail["history"]] == [
        "document_field_corrected",
        "document_field_confirmed",
    ]
    extraction_calls = query(
        settings,
        "SELECT count(*) FROM llm_calls WHERE ticket_id = %s AND purpose = 'document_extraction'",
        (ticket["id"],),
    )
    assert extraction_calls == [(1,)]
    runs = query(
        settings,
        "SELECT kind FROM agent_runs WHERE ticket_id = %s ORDER BY started_at",
        (ticket["id"],),
    )
    assert runs == [("process",), ("reprocess",)]


def test_confirming_an_unused_order_number_reprocesses_and_keeps_the_mismatch(
    settings: Settings,
) -> None:
    payload = email(
        [{"sample_id": "invoice-1050-other-customer"}],
        text="Hi, see the attached invoice. When does it ship?",
    )

    with dashboard_client(create_app(settings)) as client:
        ticket = submit(client, payload)
        confirmed = confirm(client, ticket, {"order_number": "1050"})
        wait_idle(client)
        detail = client.get(f"/tickets/{ticket['id']}").json()

    number = fields_of(ticket["documents"][0])["order_number"]
    assert number["reasons"] == [{"code": "order_email_mismatch", "expected": None}]
    assert number["will_reprocess"] is True
    assert ticket["found_by_document"] is False
    assert confirmed.json()["reprocessing"] is True
    assert detail["found_by_document"] is True
    assert detail["order_lookup"] == "email_mismatch"
    assert "order_email_mismatch" in detail["approval_reasons"]
    assert "Tremblay" not in (detail["draft_reply"] or "")


def test_confirming_without_a_change_when_the_email_stated_the_order_does_not_reprocess(
    settings: Settings,
) -> None:
    payload = email(
        [{"sample_id": "invoice-1042"}],
        subject="Order #1031",
        text="About order #1031, invoice attached.",
    )

    with dashboard_client(create_app(settings)) as client:
        ticket = submit(client, payload)
        confirmed = confirm(client, ticket, {"order_number": "1042"})

    number = fields_of(ticket["documents"][0])["order_number"]
    assert number["reasons"] == [{"code": "conflicts_with_email", "expected": "1031"}]
    assert confirmed.json()["reprocessing"] is False


def test_confirmation_errors_have_machine_codes(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        url = f"/tickets/{ticket['id']}/documents/{ticket['documents'][0]['id']}/confirm"
        invalid = client.post(url, json={"fields": {"total_amount": "lots"}}, headers=ACTOR_HEADERS)
        unknown_field = client.post(
            url, json={"fields": {"seller_name": "x"}}, headers=ACTOR_HEADERS
        )
        empty = client.post(url, json={"fields": {}}, headers=ACTOR_HEADERS)
        no_document = client.post(
            f"/tickets/{ticket['id']}/documents/{uuid4()}/confirm",
            json={"fields": {"currency": "EUR"}},
            headers=ACTOR_HEADERS,
        )
        no_actor = client.post(url, json={"fields": {"currency": "EUR"}})

        async def budget_reached(settings: Settings) -> None:
            raise DailyBudgetReached

        monkeypatch.setattr(documents_service, "check_daily_budget", budget_reached)
        over_budget = client.post(
            url, json={"fields": {"total_amount": "98.10"}}, headers=ACTOR_HEADERS
        )
        monkeypatch.undo()
        query(settings, "UPDATE tickets SET status = 'processing' WHERE id = %s", (ticket["id"],))
        processing = client.post(url, json={"fields": {"currency": "EUR"}}, headers=ACTOR_HEADERS)
        query(
            settings,
            "UPDATE tickets SET status = 'rejected', decision_action = 'reject' WHERE id = %s",
            (ticket["id"],),
        )
        decided = client.post(url, json={"fields": {"currency": "EUR"}}, headers=ACTOR_HEADERS)
        detail = client.get(f"/tickets/{ticket['id']}").json()

    assert invalid.status_code == 422
    assert invalid.json()["detail"] == {
        "code": "invalid_value",
        "message": "an amount is a number with at most two decimals",
        "field": "total_amount",
    }
    assert unknown_field.status_code == empty.status_code == no_actor.status_code == 422
    assert no_document.status_code == 404
    assert no_document.json()["detail"]["code"] == "document_not_found"
    assert over_budget.status_code == 409
    assert over_budget.json()["detail"]["code"] == "llm_budget_reached"
    assert processing.status_code == 409
    assert processing.json()["detail"]["code"] == "ticket_processing"
    assert decided.status_code == 409
    assert decided.json()["detail"]["code"] == "ticket_not_awaiting_approval"
    assert detail["history"] == []
    assert all(field["confirmed_value"] is None for field in detail["documents"][0]["fields"])


def test_the_demo_seed_includes_tickets_with_documents(settings: Settings) -> None:
    async def run() -> list[Any]:
        pool = create_pool(settings.database_url)
        await pool.open(wait=True)
        try:
            agent = create_ticket_agent(pool, settings, SeedOrdersProvider())
            results = await seed_tickets(pool, agent, demo_mode=True)
            return [
                await service.get_ticket(pool, ticket.id, MOCK_EMBEDDING_MODEL)
                for ticket, _ in results
            ]
        finally:
            await pool.close()

    tickets = asyncio.run(run())

    with_documents = [ticket for ticket in tickets if ticket.documents]
    assert len(tickets) == len(DEMO_TICKETS)
    assert len(with_documents) == 3
    reasons = {ticket.subject: set(ticket.approval_reasons) for ticket in with_documents}
    assert "document_amount_mismatch" in reasons["My invoice shows a different total"]
    assert "prompt_injection_suspected" in reasons["Invoice for my order"]
    assert all(ticket.status == "awaiting_approval" for ticket in with_documents)


def test_bytes_are_deleted_after_failed_and_too_large_reads(settings: Settings) -> None:
    payload = email(
        [
            {"filename": "pages.pdf", "data_base64": b64(huge_page_count_pdf())},
            {"filename": "broken.png", "data_base64": b64(broken_png())},
            {"sample_id": "photo-blurry"},
        ]
    )

    with dashboard_client(create_app(settings)) as client:
        ticket = submit(client, payload)

    huge, broken, blurry = ticket["documents"]
    assert (huge["status"], huge["pages"]) == ("too_large", 9999)
    assert (broken["status"], broken["error_type"]) == ("failed", "unreadable_file")
    assert (blurry["status"], blurry["error_type"]) == ("failed", "no_fields_read")
    assert ticket["status"] == "awaiting_approval"
    assert "document_unreadable" in ticket["approval_reasons"]
    assert count_bytes(settings, UUID(ticket["id"])) == 0


def b64(content: bytes) -> str:
    return base64.b64encode(content).decode()


@pytest.mark.parametrize(
    "refused",
    [
        ExtractionResult(
            status="extracted",
            pages=1,
            method="text_layer",
            document_type="invoice",
            fields=[
                ExtractedField(
                    name="seller_name", value="Quill\x00moss", source="text_layer", page=1
                )
            ],
            injection_signals=["ignore_instructions"],
        ),
        ExtractionResult(
            status="extracted",
            pages=1,
            method=None,
            document_type="invoice",
            injection_signals=["ignore_instructions"],
        ),
    ],
    ids=["data_error", "check_violation"],
)
def test_a_value_the_database_refuses_still_ends_the_extraction(
    settings: Settings, refused: ExtractionResult
) -> None:

    async def run() -> UUID:
        pool = create_pool(settings.database_url)
        await pool.open(wait=True)
        try:
            created = await service.create_ticket(
                pool, new_ticket(), sample_documents(["invoice-1042"])
            )
            async with pool.connection() as conn:
                stored = await documents_repository.load_documents(conn, created.ticket.id)
                await documents_repository.save_extraction(conn, stored[0].id, refused)
            return created.ticket.id
        finally:
            await pool.close()

    ticket_id = asyncio.run(run())

    rows = query(
        settings,
        "SELECT status, error_type, pages, method, injection_signals FROM ticket_documents "
        "WHERE ticket_id = %s",
        (ticket_id,),
    )
    assert rows == [("failed", "invalid_output", 1, refused.method, ["ignore_instructions"])]
    assert count_bytes(settings, ticket_id) == 0


def new_ticket(source: str = "eval") -> NewTicket:
    return NewTicket(
        message_id=f"docs-{uuid4()}",
        customer_email=PABLO,
        subject="Invoice",
        body="My invoice shows a different total.",
        source=source,  # type: ignore[arg-type]
    )


def test_old_attachment_bytes_are_swept_whatever_the_status(settings: Settings) -> None:
    async def run() -> tuple[UUID, int]:
        pool = create_pool(settings.database_url)
        await pool.open(wait=True)
        try:
            created = await service.create_ticket(
                pool, new_ticket(), sample_documents(["invoice-1042"])
            )
            ticket_id = created.ticket.id
            query(
                settings,
                "UPDATE document_bytes SET created_at = now() - interval '8 days' "
                "WHERE document_id IN (SELECT id FROM ticket_documents WHERE ticket_id = %s)",
                (ticket_id,),
            )
            deleted = await service.sweep_document_bytes(pool, wait_seconds=5)
            return ticket_id, deleted
        finally:
            await pool.close()

    ticket_id, deleted = asyncio.run(run())

    assert deleted >= 1
    assert count_bytes(settings, ticket_id) == 0


def test_a_requeued_ticket_from_any_source_is_picked_up_by_recovery(settings: Settings) -> None:
    async def run() -> tuple[UUID, list[UUID]]:
        pool = create_pool(settings.database_url)
        await pool.open(wait=True)
        try:
            created = await service.create_ticket(pool, new_ticket("demo"))
            query(
                settings,
                "UPDATE tickets SET reprocessed_at = now(), reprocessed_by = 'x' WHERE id = %s",
                (created.ticket.id,),
            )
            return created.ticket.id, await service.unprocessed_webhook_tickets(pool)
        finally:
            await pool.close()

    ticket_id, waiting = asyncio.run(run())

    assert ticket_id in waiting


def form_ticket(client: TestClient) -> dict[str, Any]:
    payload = without_source(
        email(
            [{"sample_id": "invoice-1046-amount-mismatch"}],
            sender=PABLO,
            subject="My invoice shows a different total",
            text="Hello, the attached invoice shows a different total. Could you check it?",
        )
    )
    response = signed_post(client, "/webhooks/test-form", payload)
    assert response.status_code == 202, response.text
    wait_idle(client)
    detail: dict[str, Any] = client.get(f"/tickets/{response.json()['ticket_id']}").json()
    return detail


def form_runs_last_hour(settings: Settings) -> int:
    rows = query(
        settings,
        "SELECT count(*) FROM test_form_runs WHERE started_at > now() - interval '1 hour'",
    )
    return int(rows[0][0])


def test_a_correction_on_a_test_form_ticket_counts_against_the_spend_caps(
    settings: Settings,
) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = form_ticket(client)
    capped = settings.model_copy(update={"test_form_max_per_hour": form_runs_last_hour(settings)})
    turned_off = settings.model_copy(update={"test_form_max_per_hour": 0})

    with dashboard_client(create_app(capped)) as client:
        limited = confirm(client, ticket, {"total_amount": "98.10"})
        unchanged = confirm(client, ticket, {"currency": "EUR"})
    with dashboard_client(create_app(turned_off)) as client:
        off = confirm(client, ticket, {"total_amount": "98.10"})
    with dashboard_client(create_app(settings)) as client:
        allowed = confirm(client, ticket, {"total_amount": "98.10"})
        wait_idle(client)
        detail = client.get(f"/tickets/{ticket['id']}").json()

    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) >= 1
    assert limited.json()["detail"] == {
        "code": "test_form_limit_reached",
        "message": "the test form's limit is reached; try again later",
        "field": None,
    }
    assert unchanged.status_code == 200
    assert unchanged.json()["reprocessing"] is False
    assert off.status_code == 503
    assert off.json()["detail"] == {
        "code": "test_form_turned_off",
        "message": "the test form is turned off",
        "field": None,
    }
    assert allowed.json()["reprocessing"] is True
    assert [event["field"] for event in detail["history"]] == ["currency", "total_amount"]
    runs = query(
        settings, "SELECT count(*) FROM test_form_runs WHERE ticket_id = %s", (ticket["id"],)
    )
    assert runs == [(2,)]


def test_in_demo_mode_every_correction_counts_against_the_spend_caps(settings: Settings) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
    demo = settings.model_copy(update={"demo_mode": True, "test_form_max_per_day": 0})

    with dashboard_client(create_app(demo)) as client:
        refused = confirm(client, ticket, {"total_amount": "98.10"})
        detail = client.get(f"/tickets/{ticket['id']}").json()

    assert refused.status_code == 503
    assert detail["history"] == []
    assert detail["status"] == "awaiting_approval"


def test_the_history_records_the_value_a_correction_replaced(settings: Settings) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        confirm(client, ticket, {"total_amount": "98.10"})
        wait_idle(client)
        second = confirm(client, ticket, {"total_amount": "98.20"})
        wait_idle(client)
        detail = client.get(f"/tickets/{ticket['id']}").json()

    assert second.json()["reprocessing"] is True
    assert [(event["value"], event["previous_value"]) for event in detail["history"]] == [
        ("98.10", "109.00"),
        ("98.20", "98.10"),
    ]


def test_demo_mode_keeps_the_test_form_body_small(settings: Settings) -> None:
    demo = settings.model_copy(update={"demo_mode": True})
    payload = without_source(email([{"sample_id": "invoice-1042"}], text="x" * 300_000))

    with dashboard_client(create_app(demo)) as client:
        response = signed_post(client, "/webhooks/test-form", payload)

    assert response.status_code == 413


def test_a_stale_page_cannot_undo_someone_elses_correction(settings: Settings) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        url = f"/tickets/{ticket['id']}/documents/{ticket['documents'][0]['id']}/confirm"
        corrected = client.post(
            url,
            json={"fields": {"total_amount": "98.10"}, "expected": {"total_amount": "109.00"}},
            headers=ACTOR_HEADERS,
        )
        wait_idle(client)
        stale = client.post(
            url,
            json={"fields": {"total_amount": "109.00"}, "expected": {"total_amount": "109.00"}},
            headers=ACTOR_HEADERS,
        )
        stale_other_field = client.post(
            url,
            json={"fields": {"currency": "EUR"}, "expected": {"total_amount": "109.00"}},
            headers=ACTOR_HEADERS,
        )
        current = client.post(
            url,
            json={"fields": {"currency": "EUR"}, "expected": {"total_amount": "98.10"}},
            headers=ACTOR_HEADERS,
        )
        detail = client.get(f"/tickets/{ticket['id']}").json()

    assert corrected.status_code == 200
    assert stale.status_code == stale_other_field.status_code == 409
    assert stale.json()["detail"] == {
        "code": "field_changed",
        "message": "someone else changed this field since the page was loaded; reload and "
        "check it again (nothing was saved)",
        "field": "total_amount",
    }
    assert current.status_code == 200
    assert [(event["field"], event["value"]) for event in detail["history"]] == [
        ("total_amount", "98.10"),
        ("currency", "EUR"),
    ]
    total = fields_of(detail["documents"][0])["total_amount"]
    assert total["confirmed_value"] == "98.10"


def test_an_order_number_in_the_wrong_format_cannot_be_confirmed_as_is(
    settings: Settings,
) -> None:
    with dashboard_client(create_app(settings)) as client:
        ticket = mismatch_ticket(client)
        refused = confirm(client, ticket, {"order_number": "INV-2024-0042"})

    assert refused.status_code == 422
    assert refused.json()["detail"] == {
        "code": "invalid_value",
        "message": "an order number is 3 to 10 digits, '#' allowed",
        "field": "order_number",
    }

import logging
import re
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from typing import Any, Literal

from langgraph.types import interrupt

from app.agent.compose import (
    ComposedReply,
    compose_order_status_reply,
    compose_product_answer,
    delivery_overdue,
)
from app.agent.gate import GateInput, approval_reasons
from app.agent.mock_llm import date_of, extract_order_number, mock_classify, mock_draft
from app.agent.order_facts import order_facts
from app.agent.prompts import classify_messages, draft_messages
from app.agent.safety import detect_prompt_injection
from app.agent.schemas import (
    CHECK_DOCUMENT_ORDER_TOOL,
    FIND_ORDERS_TOOL,
    LOOKUP_ORDER_TOOL,
    NO_ORDERS_RESULT,
    ORDER_CATEGORIES,
    ORDER_NOT_FOUND_RESULT,
    SEARCH_POLICIES_TOOL,
    DraftReply,
    HumanDecisionRecord,
    PolicyHitRecord,
    ResumePayload,
    TicketClassification,
    TicketInput,
    ToolCallRecord,
)
from app.agent.state import AgentState
from app.documents.checks import (
    OrderNumberContext,
    check_order_facts,
    check_order_numbers,
    document_order_numbers,
    usable_document_order_number,
    usable_facts,
)
from app.documents.extraction import DocumentExtractor
from app.documents.file_reader import FileReader
from app.documents.models import DocumentRecord
from app.documents.store import DocumentStore
from app.llm.chat import MultimodalChat, StructuredChat
from app.orders.models import Order
from app.orders.provider import OrdersProvider, normalize_order_number
from app.rag.search import MAX_QUERY_CHARS, PolicyHit
from app.trace.context import tool_scope

logger = logging.getLogger(__name__)

POLICY_SEARCH_K = 4
SEARCH_BODY_CHARS = 300

PolicySearch = Callable[[str, int], Awaitable[list[PolicyHit]]]


@dataclass(frozen=True)
class AgentDeps:
    chat: StructuredChat
    orders: OrdersProvider
    search_policies: PolicySearch
    auto_approve_threshold: float
    documents: DocumentStore | None = None
    document_chat: MultimodalChat | None = None
    file_reader: FileReader | None = None


class AgentNodes:
    def __init__(self, deps: AgentDeps) -> None:
        self.deps = deps

    async def read_documents(self, state: AgentState) -> AgentState:
        store = self.deps.documents
        if store is None:
            return AgentState(documents=[], document_injection_signals=[])
        ticket_id = state["ticket"]["ticket_id"]
        extractor = DocumentExtractor(
            self.deps.chat, self.deps.document_chat, self.deps.file_reader
        )
        stored = await store.load(ticket_id)
        pending = [document for document in stored if document.status == "pending"]
        for document in pending:
            result = await extractor.extract(document.pending())
            await store.save_extraction(document.id, result)
        if pending:
            stored = await store.load(ticket_id)
        signals = sorted({signal for document in stored for signal in document.injection_signals})
        return AgentState(
            documents=[document.record() for document in stored],
            document_injection_signals=signals,
        )

    async def classify(self, state: AgentState) -> AgentState:
        ticket = state["ticket"]
        result = await self.deps.chat.complete(
            task="classify",
            messages=classify_messages(ticket, attachment_types(state.get("documents", []))),
            output_model=TicketClassification,
            mock=lambda: mock_classify(ticket["subject"], ticket["body"]),
        )
        return AgentState(
            category=result.category,
            confidence=result.confidence,
            intent=result.intent,
            order_number=stated_order_number(result.order_number, ticket),
            injection_signals=detect_prompt_injection(ticket_text(ticket)),
        )

    async def lookup_order(self, state: AgentState) -> AgentState:
        ticket = state["ticket"]
        documents = state.get("documents", [])
        calls = list(state["tool_calls"])
        stated = state.get("order_number")
        if documents:
            documents = await self.check_document_numbers(documents, ticket, stated, calls)
        number = stated or usable_document_order_number(documents)
        if number:
            result = await self.lookup_by_number(ticket, number, calls, from_document=not stated)
        else:
            result = await self.lookup_by_email(ticket, calls)
        if documents:
            documents = check_order_facts(documents, order_to_check(result))
            if self.deps.documents is not None:
                await self.deps.documents.save_verdicts(documents)
            result["documents"] = documents
        return result

    async def check_document_numbers(
        self,
        documents: list[DocumentRecord],
        ticket: TicketInput,
        stated: str | None,
        calls: list[ToolCallRecord],
    ) -> list[DocumentRecord]:
        orders: dict[str, Order | None] = {}
        for number in document_order_numbers(documents):
            with tool_scope(CHECK_DOCUMENT_ORDER_TOOL):
                order = await self.deps.orders.get_order(number)
            orders[number] = order
            outcome = document_order_check(order, ticket["customer_email"])
            calls.append(tool_call(CHECK_DOCUMENT_ORDER_TOOL, {"order_number": number}, outcome))
        context = OrderNumberContext(ticket["customer_email"], stated, orders)
        return check_order_numbers(documents, context)

    async def lookup_by_number(
        self,
        ticket: TicketInput,
        number: str,
        calls: list[ToolCallRecord],
        *,
        from_document: bool,
    ) -> AgentState:
        arguments: dict[str, str | int | None] = {"order_number": number}
        if from_document:
            arguments["source"] = "document"
        with tool_scope(LOOKUP_ORDER_TOOL):
            order = await self.deps.orders.get_order(number)
        if order is None:
            call = tool_call(LOOKUP_ORDER_TOOL, arguments, ORDER_NOT_FOUND_RESULT)
            return AgentState(
                order_lookup="not_found", order=None, order_number=number, tool_calls=[*calls, call]
            )
        mismatch = order.email.casefold() != ticket["customer_email"].casefold()
        summary = describe_order(order)
        if mismatch:
            summary += "; belongs to a different email address than the sender"
        return AgentState(
            order_lookup="found",
            order=order.model_dump(mode="json"),
            order_number=number,
            order_email_mismatch=mismatch,
            tool_calls=[*calls, tool_call(LOOKUP_ORDER_TOOL, arguments, summary)],
        )

    async def lookup_by_email(self, ticket: TicketInput, calls: list[ToolCallRecord]) -> AgentState:
        email = ticket["customer_email"]
        with tool_scope(FIND_ORDERS_TOOL):
            orders = await self.deps.orders.find_orders_by_email(email)
        if not orders:
            call = tool_call(FIND_ORDERS_TOOL, {"email": email}, NO_ORDERS_RESULT)
            return AgentState(order_lookup="none_for_email", tool_calls=[*calls, call])
        latest = orders[0]
        result = f"{len(orders)} order(s); using the most recent: {describe_order(latest)}"
        return AgentState(
            order_lookup="found_by_email",
            order=latest.model_dump(mode="json"),
            order_number=str(latest.order_number),
            tool_calls=[*calls, tool_call(FIND_ORDERS_TOOL, {"email": email}, result)],
        )

    async def search_policies(self, state: AgentState) -> AgentState:
        query = search_query(state)
        with tool_scope(SEARCH_POLICIES_TOOL):
            hits = await self.deps.search_policies(query, POLICY_SEARCH_K)
        records = [hit_record(hit) for hit in hits]
        found = ", ".join(hit.chunk_id for hit in hits) or "nothing"
        call = tool_call(
            SEARCH_POLICIES_TOOL,
            {"query": query, "k": POLICY_SEARCH_K},
            f"{len(hits)} chunk(s): {found}",
        )
        return AgentState(policy_hits=records, tool_calls=[*state["tool_calls"], call])

    async def draft_reply(self, state: AgentState) -> AgentState:
        ticket = state["ticket"]
        hits = state["policy_hits"]
        withheld = state["order_email_mismatch"]
        order = None if withheld or not state["order"] else Order.model_validate(state["order"])
        draft = await self.deps.chat.complete(
            task="draft_reply",
            messages=draft_messages(
                ticket,
                category=state["category"],
                intent=state["intent"],
                order_facts=order_facts(order) if order else no_order_note(state),
                policy_hits=hits,
                document_facts=usable_facts(state.get("documents", [])),
            ),
            output_model=DraftReply,
            mock=lambda: mock_draft(
                customer_name=ticket["customer_name"],
                received_at=ticket["received_at"],
                category=state["category"],
                order=order,
                order_number=state.get("order_number"),
                details_withheld=withheld,
                policy_hits=hits,
            ),
        )
        valid, invalid = split_citations(draft.cited_chunk_ids, hits)
        if invalid:
            logger.warning(
                "Ticket %s: dropped %d citation(s) of chunks that were not retrieved",
                ticket["ticket_id"],
                len(invalid),
            )
        return AgentState(
            draft_reply=draft.reply,
            citations=valid,
            invalid_citations=invalid,
            decision_summary=draft.decision_summary,
        )

    async def compose_reply(self, state: AgentState) -> AgentState:
        composed = composed_reply_for(state)
        if composed is None:
            return AgentState(composed_reply=None, composed_citations=[])
        return AgentState(composed_reply=composed.text, composed_citations=composed.citations)

    async def policy_gate(self, state: AgentState) -> AgentState:
        withheld = state["order_email_mismatch"]
        reasons = approval_reasons(
            GateInput(
                category=state["category"],
                confidence=state["confidence"],
                auto_approve_threshold=self.deps.auto_approve_threshold,
                ticket_text=ticket_text(state["ticket"]),
                draft_reply=state["draft_reply"],
                order_lookup=state["order_lookup"],
                order_email_mismatch=withheld,
                order=None if withheld else state["order"],
                order_number=None if withheld else state.get("order_number"),
                cited_texts=[citation["content"] for citation in state["citations"]],
                injection_signals=[
                    *state["injection_signals"],
                    *state.get("document_injection_signals", []),
                ],
                invalid_citations=state["invalid_citations"],
                composed_reply=state["composed_reply"],
                sender_names=sender_names(state["ticket"]),
                delivery_overdue=order_overdue(state),
                has_documents=bool(state["ticket"].get("has_documents")),
                documents=state.get("documents", []),
            )
        )
        return AgentState(approval_required=bool(reasons), approval_reasons=reasons)

    async def human_approval(self, state: AgentState) -> AgentState:
        answer = interrupt(
            {
                "ticket_id": state["ticket"]["ticket_id"],
                "approval_reasons": state["approval_reasons"],
                "draft_reply": state["draft_reply"],
            }
        )
        payload = ResumePayload.model_validate(answer)
        decision = payload.decision
        return AgentState(
            human_decision=HumanDecisionRecord(
                action=decision.action,
                reply_text=decision.reply_text,
                note=decision.note,
                decided_by=payload.decided_by,
                decided_at=payload.decided_at.isoformat(),
            )
        )

    async def finalize(self, state: AgentState) -> AgentState:
        if not state["approval_required"]:
            composed = state["composed_reply"]
            if composed is None:
                raise RuntimeError("auto-approval without a composed reply")
            return AgentState(
                final_status="auto_approved",
                final_reply=composed,
                citations=state["composed_citations"],
            )
        decision = state.get("human_decision")
        if decision is None:
            raise RuntimeError("approval is required but no human decision was recorded")
        if decision["action"] == "approve":
            return AgentState(final_status="approved", final_reply=state["draft_reply"])
        if decision["action"] == "edit":
            return AgentState(final_status="approved", final_reply=decision["reply_text"])
        return AgentState(final_status="rejected", final_reply=None)


def composed_reply_for(state: AgentState) -> ComposedReply | None:
    category = state["category"]
    if category == "product_question":
        cited = [citation["chunk_id"] for citation in state["citations"]]
        return compose_product_answer(state["policy_hits"], cited)
    if category != "order_status":
        return None
    if state["order_lookup"] != "found" or state["order_email_mismatch"] or not state["order"]:
        return None
    order = Order.model_validate(state["order"])
    today = date_of(state["ticket"]["received_at"])
    return compose_order_status_reply(order, state["policy_hits"], today)


def order_overdue(state: AgentState) -> bool:
    if state["order_email_mismatch"] or not state["order"]:
        return False
    order = Order.model_validate(state["order"])
    return delivery_overdue(order, date_of(state["ticket"]["received_at"]))


def sender_names(ticket: TicketInput) -> list[str]:
    return [name for name in (ticket["customer_name"], ticket["customer_email"]) if name]


def route_at_start(state: AgentState) -> Literal["read_documents", "classify"]:
    return "read_documents" if state["ticket"].get("has_documents") else "classify"


def route_after_classify(state: AgentState) -> Literal["lookup_order", "search_policies"]:
    if state.get("order_number") or state["category"] in ORDER_CATEGORIES:
        return "lookup_order"
    if state.get("documents"):
        return "lookup_order"
    return "search_policies"


def attachment_types(documents: Sequence[DocumentRecord]) -> list[str]:
    return [document["document_type"] or "unreadable file" for document in documents]


def document_order_check(order: Order | None, sender_email: str) -> str:
    if order is None:
        return ORDER_NOT_FOUND_RESULT
    if order.email.casefold() != sender_email.casefold():
        return "exists; belongs to a different email address than the sender"
    return "exists; belongs to the sender"


def order_to_check(result: AgentState) -> Order | None:
    if result.get("order_lookup") != "found" or result.get("order_email_mismatch"):
        return None
    raw = result.get("order")
    return Order.model_validate(raw) if raw else None


def route_after_gate(state: AgentState) -> Literal["human_approval", "finalize"]:
    return "human_approval" if state["approval_required"] else "finalize"


def ticket_text(ticket: TicketInput) -> str:
    return f"{ticket['subject']}\n{ticket['body']}"


def stated_order_number(model_answer: str | None, ticket: TicketInput) -> str | None:
    number = normalize_order_number(model_answer) if model_answer else None
    if number and re.search(rf"(?<!\d){number}(?!\d)", ticket_text(ticket)):
        return number
    return extract_order_number(ticket_text(ticket))


def describe_order(order: Order) -> str:
    fulfillment = order.fulfillment_status or "unfulfilled"
    cancelled = ", cancelled" if order.cancelled_at else ""
    return f"{order.name} ({order.financial_status}, {fulfillment}{cancelled})"


def search_query(state: AgentState) -> str:
    ticket = state["ticket"]
    query = f"{state['intent']} {ticket['subject']}. {ticket['body'][:SEARCH_BODY_CHARS]}"
    return " ".join(query.split())[:MAX_QUERY_CHARS]


def hit_record(hit: PolicyHit) -> PolicyHitRecord:
    return PolicyHitRecord(
        chunk_id=hit.chunk_id,
        doc_slug=hit.doc_slug,
        doc_title=hit.doc_title,
        heading=hit.heading,
        content=hit.content,
        content_hash=hit.content_hash,
        score=round(hit.score, 4),
    )


def no_order_note(state: AgentState) -> str:
    if state["order_email_mismatch"]:
        return (
            "Order details cannot be shared with this sender. Do not say whether the order "
            "exists. Ask them to write from the email address used at checkout."
        )
    if state["order_lookup"] == "not_found":
        return f"No order with the number {state.get('order_number')} exists."
    return "No order was identified for this ticket."


def split_citations(
    cited_ids: Sequence[str], hits: Sequence[PolicyHitRecord]
) -> tuple[list[PolicyHitRecord], list[str]]:
    retrieved = {hit["chunk_id"]: hit for hit in hits}
    valid: list[PolicyHitRecord] = []
    invalid: list[str] = []
    for chunk_id in dict.fromkeys(cited_ids):
        if chunk_id in retrieved:
            valid.append(retrieved[chunk_id])
        else:
            invalid.append(chunk_id)
    return valid, invalid


def tool_call(tool: str, tool_input: dict[str, Any], result: str) -> ToolCallRecord:
    return ToolCallRecord(tool=tool, input=tool_input, result=result)

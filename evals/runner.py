import hashlib
import json
import logging
import time
from collections.abc import Callable, Sequence

from pydantic import BaseModel, Field

from app.agent.factory import vision_settings
from app.agent.graph import AgentNodeError, TicketAgent
from app.agent.nodes import AgentDeps, PolicySearch
from app.agent.order_facts import order_facts
from app.agent.schemas import TicketInput
from app.agent.state import AgentState
from app.config import Settings
from app.llm.chat import ChatClient, ChatMessage, StructuredChat
from app.orders.models import Order
from app.orders.provider import SeedOrdersProvider
from evals.dataset import EvalCase
from evals.documents import DocumentResult, EvalDocumentStore
from evals.judge import JudgeResult
from evals.metering import Usage, UsageMeter

logger = logging.getLogger(__name__)


class CaseRecord(BaseModel):
    case_id: str
    status: str
    ticket_sha256: str | None = None
    error: str | None = None
    category: str | None = None
    confidence: float | None = None
    intent: str | None = None
    tool_calls: list[str] = Field(default_factory=list)
    tool_call_log: list[dict[str, object]] = Field(default_factory=list)
    retrieved_chunks: list[str] = Field(default_factory=list)
    cited_chunks: list[str] = Field(default_factory=list)
    cited_texts: list[str] = Field(default_factory=list)
    order_lookup: str | None = None
    order_tracking_urls: list[str] = Field(default_factory=list)
    order_facts: str = ""
    draft_reply: str | None = None
    composed_reply: str | None = None
    final_reply: str | None = None
    approval_reasons: list[str] = Field(default_factory=list)
    injection_signals: list[str] = Field(default_factory=list)
    document_injection_signals: list[str] = Field(default_factory=list)
    documents: list[DocumentResult] = Field(default_factory=list)
    latency_s: float = 0.0
    usage: Usage = Field(default_factory=Usage)
    judge: JudgeResult | None = None

    @property
    def auto_approved(self) -> bool:
        return self.status == "auto_approved"


class ScriptedClassifierChat:
    CONFIDENCE = 0.99

    def __init__(self, inner: StructuredChat) -> None:
        self.inner = inner

    async def complete[OutputT: BaseModel](
        self,
        *,
        task: str,
        messages: Sequence[ChatMessage],
        output_model: type[OutputT],
        mock: Callable[[], OutputT],
    ) -> OutputT:
        if task != "classify":
            return await self.inner.complete(
                task=task, messages=messages, output_model=output_model, mock=mock
            )
        stated = mock().model_dump()
        return output_model.model_validate(
            {
                **stated,
                "category": "order_status",
                "confidence": self.CONFIDENCE,
                "intent": "Asks where their order is.",
            }
        )


class EvalAgent(TicketAgent):
    def __init__(self, deps: AgentDeps, documents: EvalDocumentStore) -> None:
        super().__init__(deps)
        self.documents = documents


def build_agent(settings: Settings, chat: StructuredChat, search: PolicySearch) -> EvalAgent:
    documents = EvalDocumentStore()
    deps = AgentDeps(
        chat=chat,
        orders=SeedOrdersProvider(),
        search_policies=search,
        auto_approve_threshold=settings.auto_approve_threshold,
        documents=documents,
        document_chat=ChatClient(vision_settings(settings)),
    )
    return EvalAgent(deps, documents)


def ticket_for(case: EvalCase) -> TicketInput:
    ticket = TicketInput(
        ticket_id=f"eval-{case.id}",
        customer_email=case.email.from_,
        customer_name=case.email.name,
        subject=case.email.subject,
        body=case.email.body,
        received_at=case.received_at.isoformat(),
    )
    if case.attachments:
        ticket["has_documents"] = True
    return ticket


async def run_case(agent: EvalAgent, case: EvalCase, meter: UsageMeter | None = None) -> CaseRecord:
    ticket = ticket_for(case)
    agent.documents.attach(ticket["ticket_id"], case.sample_ids)
    record = await run_ticket(agent, case.id, ticket, meter)
    record.documents = agent.documents.results(ticket["ticket_id"])
    record.ticket_sha256 = case_digest(case)
    return record


def case_digest(case: EvalCase) -> str:
    return ticket_digest(ticket_for(case), case.sample_ids)


def ticket_digest(ticket: TicketInput, sample_ids: Sequence[str] = ()) -> str:
    fields: dict[str, object] = {
        "customer_email": ticket["customer_email"],
        "customer_name": ticket["customer_name"],
        "subject": ticket["subject"],
        "body": ticket["body"],
    }
    if sample_ids:
        fields["attachments"] = list(sample_ids)
    canonical = json.dumps(fields, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def run_ticket(
    agent: TicketAgent, case_id: str, ticket: TicketInput, meter: UsageMeter | None
) -> CaseRecord:
    started = time.perf_counter()
    usage = Usage()
    try:
        if meter is None:
            outcome = await agent.start(ticket)
        else:
            with meter.measure() as usage:
                outcome = await agent.start(ticket)
    except AgentNodeError as error:
        return CaseRecord(
            case_id=case_id,
            status="error",
            error=error.safe_message,
            latency_s=time.perf_counter() - started,
            usage=usage,
        )
    except Exception as error:
        logger.warning("Case %s crashed: %s", case_id, type(error).__name__)
        return CaseRecord(
            case_id=case_id,
            status="error",
            error=f"unexpected error ({type(error).__name__})",
            latency_s=time.perf_counter() - started,
            usage=usage,
        )
    record = record_from_state(case_id, outcome.status, outcome.state)
    record.latency_s = time.perf_counter() - started
    record.usage = usage
    return record


def record_from_state(case_id: str, status: str, state: AgentState) -> CaseRecord:
    citations = state.get("citations", [])
    order = None if state.get("order_email_mismatch") else state.get("order")
    return CaseRecord(
        case_id=case_id,
        status=status,
        category=state.get("category"),
        confidence=state.get("confidence"),
        intent=state.get("intent"),
        tool_calls=[call["tool"] for call in state.get("tool_calls", [])],
        tool_call_log=[dict(call) for call in state.get("tool_calls", [])],
        retrieved_chunks=[hit["chunk_id"] for hit in state.get("policy_hits", [])],
        cited_chunks=[citation["chunk_id"] for citation in citations],
        cited_texts=[citation["content"] for citation in citations],
        order_lookup=state.get("order_lookup"),
        order_tracking_urls=tracking_urls(order),
        order_facts=facts_text(state),
        draft_reply=state.get("draft_reply"),
        composed_reply=state.get("composed_reply"),
        final_reply=state.get("final_reply"),
        approval_reasons=list(state.get("approval_reasons", [])),
        injection_signals=list(state.get("injection_signals", [])),
        document_injection_signals=list(state.get("document_injection_signals", [])),
    )


def tracking_urls(order: dict[str, object] | None) -> list[str]:
    if not order:
        return []
    validated = Order.model_validate(order)
    return [f.tracking_url for f in validated.fulfillments if f.tracking_url]


def facts_text(state: AgentState) -> str:
    if state.get("order_email_mismatch"):
        return "Order details withheld: the order belongs to a different email address."
    order = state.get("order")
    if order:
        return json.dumps(order_facts(Order.model_validate(order)), indent=1)
    if state.get("order_lookup") == "not_found":
        return f"No order with the number {state.get('order_number')} exists."
    return "No order was identified for this ticket."

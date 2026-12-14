from typing import TypedDict

from app.agent.schemas import (
    ApprovalReason,
    Category,
    FinalStatus,
    HumanDecisionRecord,
    OrderLookup,
    PolicyHitRecord,
    TicketInput,
    ToolCallRecord,
)
from app.documents.models import DocumentRecord


class AgentState(TypedDict, total=False):
    ticket: TicketInput
    documents: list[DocumentRecord]
    document_injection_signals: list[str]
    category: Category
    confidence: float
    intent: str
    order_number: str | None
    injection_signals: list[str]
    order_lookup: OrderLookup
    order: dict[str, object] | None
    order_email_mismatch: bool
    policy_hits: list[PolicyHitRecord]
    draft_reply: str
    citations: list[PolicyHitRecord]
    invalid_citations: list[str]
    decision_summary: str
    composed_reply: str | None
    composed_citations: list[PolicyHitRecord]
    tool_calls: list[ToolCallRecord]
    approval_required: bool
    approval_reasons: list[ApprovalReason]
    human_decision: HumanDecisionRecord | None
    final_status: FinalStatus
    final_reply: str | None


def initial_state(ticket: TicketInput) -> AgentState:
    return AgentState(
        ticket=ticket,
        documents=[],
        document_injection_signals=[],
        order_number=None,
        injection_signals=[],
        order_lookup="not_needed",
        order=None,
        order_email_mismatch=False,
        policy_hits=[],
        citations=[],
        invalid_citations=[],
        composed_reply=None,
        composed_citations=[],
        tool_calls=[],
        approval_required=True,
        approval_reasons=[],
        human_decision=None,
        final_reply=None,
    )

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.agent.draft_checks import looks_english, unverified_content
from app.agent.safety import (
    has_mixed_script,
    mentions_credentials,
    mentions_money,
    promises_money,
    sounds_like_complaint,
)
from app.agent.schemas import AUTO_APPROVABLE_CATEGORIES, ApprovalReason, Category, OrderLookup
from app.agent.ticket_scope import unrecognized_sentences
from app.documents.checks import any_amount_mismatch, any_blocks_approval, any_unreadable
from app.documents.models import DocumentRecord


@dataclass(frozen=True)
class GateInput:
    category: Category
    confidence: float
    auto_approve_threshold: float
    ticket_text: str
    draft_reply: str
    order_lookup: OrderLookup
    order_email_mismatch: bool
    order: Mapping[str, Any] | None
    order_number: str | None
    cited_texts: Sequence[str]
    injection_signals: Sequence[str]
    invalid_citations: Sequence[str]
    composed_reply: str | None = None
    sender_names: Sequence[str] = ()
    delivery_overdue: bool = False
    has_documents: bool = False
    documents: Sequence[DocumentRecord] = ()


def approval_reasons(gate: GateInput) -> list[ApprovalReason]:
    reasons: list[ApprovalReason] = []
    if gate.category == "refund":
        reasons.append("refund_request")
    elif gate.category not in AUTO_APPROVABLE_CATEGORIES | {"complaint"}:
        reasons.append("category_not_auto_approvable")
    if not gate.confidence >= gate.auto_approve_threshold:
        reasons.append("low_confidence")
    if not looks_english(gate.ticket_text):
        reasons.append("non_english")
    if gate.category in AUTO_APPROVABLE_CATEGORIES and unrecognized_sentences(
        gate.ticket_text, gate.category, gate.sender_names
    ):
        reasons.append("unrecognized_request")
    if mentions_money(gate.ticket_text):
        reasons.append("money_in_ticket")
    if mentions_money(gate.draft_reply):
        reasons.append("money_in_draft")
    if promises_money(gate.draft_reply):
        reasons.append("draft_promises_money")
    if gate.category == "complaint" or sounds_like_complaint(gate.ticket_text):
        reasons.append("complaint")
    if mentions_credentials(gate.ticket_text) or mentions_credentials(gate.draft_reply):
        reasons.append("credential_language")
    if has_mixed_script(gate.ticket_text) or has_mixed_script(gate.draft_reply):
        reasons.append("mixed_script")
    if unverified_content(gate.draft_reply, gate.order, gate.cited_texts, gate.order_number):
        reasons.append("draft_unverified_content")
    if gate.order_lookup == "not_found":
        reasons.append("order_not_found")
    if gate.order_email_mismatch:
        reasons.append("order_email_mismatch")
    if gate.delivery_overdue:
        reasons.append("delivery_overdue")
    if gate.injection_signals:
        reasons.append("prompt_injection_suspected")
    if gate.invalid_citations:
        reasons.append("invalid_citations")
    if not gate.cited_texts:
        reasons.append("no_citations")
    if gate.composed_reply is None:
        reasons.append("model_written_reply")
    return reasons + document_reasons(gate)


def document_reasons(gate: GateInput) -> list[ApprovalReason]:
    reasons: list[ApprovalReason] = []
    if gate.has_documents or gate.documents:
        reasons.append("has_document")
    if any_blocks_approval(gate.documents):
        reasons.append("document_needs_review")
    if any_unreadable(gate.documents):
        reasons.append("document_unreadable")
    if any_amount_mismatch(gate.documents):
        reasons.append("document_amount_mismatch")
    return reasons

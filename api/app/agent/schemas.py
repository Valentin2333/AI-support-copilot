from datetime import datetime
from typing import Literal, NotRequired, TypedDict

from pydantic import BaseModel, ConfigDict, Field, model_validator

Category = Literal["order_status", "refund", "return", "product_question", "complaint", "other"]
FailureReason = Literal["llm_budget"]
CATEGORIES: tuple[Category, ...] = (
    "order_status",
    "refund",
    "return",
    "product_question",
    "complaint",
    "other",
)
AUTO_APPROVABLE_CATEGORIES: frozenset[Category] = frozenset({"order_status", "product_question"})
ORDER_CATEGORIES: frozenset[Category] = frozenset({"order_status", "refund", "return", "complaint"})

LOOKUP_ORDER_TOOL = "lookup_order"
FIND_ORDERS_TOOL = "find_orders_by_email"
SEARCH_POLICIES_TOOL = "search_policies"
CHECK_DOCUMENT_ORDER_TOOL = "check_document_order"
ORDER_NOT_FOUND_RESULT = "not found"
NO_ORDERS_RESULT = "no orders"

ApprovalReason = Literal[
    "refund_request",
    "money_in_ticket",
    "money_in_draft",
    "draft_promises_money",
    "complaint",
    "low_confidence",
    "order_not_found",
    "order_email_mismatch",
    "prompt_injection_suspected",
    "invalid_citations",
    "no_citations",
    "category_not_auto_approvable",
    "non_english",
    "draft_unverified_content",
    "mixed_script",
    "credential_language",
    "model_written_reply",
    "unrecognized_request",
    "delivery_overdue",
    "has_document",
    "document_needs_review",
    "document_unreadable",
    "document_amount_mismatch",
]

OrderLookup = Literal["not_needed", "found", "not_found", "found_by_email", "none_for_email"]
FinalStatus = Literal["auto_approved", "approved", "rejected"]
DecisionAction = Literal["approve", "edit", "reject"]


class TicketClassification(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"description": "What the classify step returns."},
    )

    category: Category
    confidence: float = Field(ge=0.0, le=1.0, description="How sure the category is, 0 to 1.")
    order_number: str | None = Field(
        description="The order number the customer states, digits only, or null."
    )
    intent: str = Field(
        min_length=1, max_length=200, description="One short sentence: what the customer wants."
    )


class DraftReply(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"description": "What the draft step returns."},
    )

    reply: str = Field(min_length=1, max_length=4000, description="The email to the customer.")
    cited_chunk_ids: list[str] = Field(
        max_length=8, description="IDs of the policy chunks the reply relies on."
    )
    decision_summary: str = Field(
        min_length=1,
        max_length=300,
        description="One or two sentences for staff: what was decided and why. No step-by-step.",
    )


class HumanDecision(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "description": "A staff member's decision on a ticket that waits for approval."
        },
    )

    action: DecisionAction
    reply_text: str | None = Field(default=None, max_length=10_000)
    note: str | None = Field(default=None, max_length=2_000)

    @model_validator(mode="after")
    def reply_text_only_for_edit(self) -> "HumanDecision":
        has_text = self.reply_text is not None and bool(self.reply_text.strip())
        if self.action == "edit" and not has_text:
            raise ValueError("reply_text is required when action is 'edit'")
        if self.action != "edit" and self.reply_text is not None:
            raise ValueError("reply_text is only allowed when action is 'edit'")
        return self


class ResumePayload(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "description": (
                "What `TicketAgent.resume` hands to the paused graph: "
                "the decision and who made it.\n"
                "\n"
                "Kept in the checkpoint, so the ticket row can be rebuilt "
                "from the graph if saving\n"
                "the row ever fails after the graph finished."
            )
        },
    )

    decision: HumanDecision
    decided_by: str = Field(min_length=1, max_length=200)
    decided_at: datetime


class TicketInput(TypedDict):
    ticket_id: str
    customer_email: str
    customer_name: str | None
    subject: str
    body: str
    received_at: str
    has_documents: NotRequired[bool]


class PolicyHitRecord(TypedDict):
    chunk_id: str
    doc_slug: str
    doc_title: str
    heading: str
    content: str
    content_hash: str
    score: float


class ToolCallRecord(TypedDict):
    tool: str
    input: dict[str, str | int | None]
    result: str


class HumanDecisionRecord(TypedDict):
    action: DecisionAction
    reply_text: str | None
    note: str | None
    decided_by: str
    decided_at: str

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.agent.schemas import (
    FIND_ORDERS_TOOL,
    LOOKUP_ORDER_TOOL,
    NO_ORDERS_RESULT,
    ORDER_NOT_FOUND_RESULT,
    ApprovalReason,
    Category,
    FailureReason,
)
from app.documents.models import TicketDocument, TicketEvent

TicketStatus = Literal[
    "received",
    "processing",
    "awaiting_approval",
    "auto_approved",
    "approved",
    "rejected",
    "failed",
]
TicketSource = Literal["demo", "n8n", "test_form", "eval"]
DecisionActionColumn = Literal["auto", "approve", "edit", "reject"]
ReplyStatus = Literal["none", "pending", "sending", "sent", "failed"]
TicketOrder = Literal["newest", "oldest"]
OrderLookupResult = Literal[
    "found",
    "email_mismatch",
    "not_found",
    "found_by_email",
    "none_for_email",
    "not_looked_up",
]

MAX_BODY_CHARS = 20_000
EMAIL_SHAPE = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
MAX_EMAIL_CHARS = 254
MAX_NAME_CHARS = 200
MAX_SUBJECT_CHARS = 500


class NewTicket(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        json_schema_extra={
            "description": (
                "A customer email to turn into a ticket. `message_id` is the idempotency key."
            )
        },
    )

    message_id: str = Field(min_length=1, max_length=255)
    customer_email: str = Field(max_length=MAX_EMAIL_CHARS, pattern=EMAIL_SHAPE)
    customer_name: str | None = Field(default=None, max_length=MAX_NAME_CHARS)
    subject: str = Field(max_length=MAX_SUBJECT_CHARS)
    body: str = Field(min_length=1, max_length=MAX_BODY_CHARS)
    source: TicketSource
    received_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    @field_validator("received_at")
    @classmethod
    def must_have_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("received_at needs a timezone")
        return value


class Citation(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"description": "A policy chunk the reply cites, as the agent saw it."},
    )

    chunk_id: str
    doc_slug: str
    doc_title: str
    heading: str
    content: str
    content_hash: str
    score: float
    is_current: bool | None = Field(
        default=None,
        description="False if the policy text changed since the reply was drafted; "
        "null if the chunk is no longer indexed.",
    )


class ToolCall(BaseModel):
    tool: str
    input: dict[str, Any]
    result: str


class LLMUsage(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "What the LLM calls for one ticket cost and took: every attempt, retries included."
            )
        },
    )

    calls: int = Field(description="Chat and embedding attempts logged for this ticket.")
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    tokens_estimated: bool = Field(description="True if any count is a mock-mode estimate.")
    cost_usd: float = Field(
        description="Sum of the known costs. A lower bound when calls_without_cost > 0."
    )
    calls_without_cost: int = Field(
        description="Calls with tokens but no known price (failed calls have neither)."
    )
    total_latency_ms: int = Field(description="Sum of all attempts' latencies.")
    errors: int
    timeouts: int
    fallback_used: bool
    is_mock: bool = Field(description="True if any call was answered by mock mode.")
    models: list[str] = Field(description="Models requested, in alphabetical order.")


class TicketSummary(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"description": "One row of the ticket list."},
    )

    id: UUID
    message_id: str
    customer_email: str
    customer_name: str | None
    subject: str
    source: TicketSource
    received_at: datetime
    status: TicketStatus
    category: Category | None
    confidence: float | None
    order_number: str | None
    approval_required: bool | None
    approval_reasons: list[ApprovalReason]
    decision_action: DecisionActionColumn | None
    reply_status: ReplyStatus = Field(
        description="Delivery of final_reply: none (nothing to send), pending, sending, "
        "sent or failed. Only email tickets (source n8n) are ever sent."
    )
    failure_reason: FailureReason | None = Field(
        default=None,
        description="Why a failed ticket failed, machine-readable: 'llm_budget' (the daily "
        "LLM budget was reached; reprocess it after it resets), or null (any other failure, "
        "or not failed). Cleared when a new run starts. More values may be added.",
    )
    created_at: datetime
    updated_at: datetime
    llm_cost_usd: float | None = Field(
        default=None,
        description="Known LLM cost of this ticket so far; null if no call had a known cost.",
    )


class Ticket(TicketSummary):
    model_config = ConfigDict(
        json_schema_extra={"description": "Everything about one ticket, for the detail view."},
    )

    body: str
    intent: str | None
    order_snapshot: dict[str, Any] | None
    citations: list[Citation]
    tool_calls: list[ToolCall]
    decision_summary: str | None
    draft_reply: str | None
    final_reply: str | None
    decided_by: str | None
    decided_at: datetime | None
    decision_note: str | None
    error: str | None
    reprocessed_by: str | None = Field(
        default=None, description="The operator who last sent the failed ticket back to the agent."
    )
    reprocessed_at: datetime | None = None
    reply_claimed_at: datetime | None = Field(
        description="When the sender claimed the reply; a retry of a reply stuck in "
        "'sending' is allowed 15 minutes after this."
    )
    reply_sent_at: datetime | None
    reply_error: str | None = Field(
        description="Why the reply was not sent: the sender's short error when 'failed', or, "
        "with reply_status 'none' on an approved email ticket, the API's reason (today only "
        "demo mode: 'not emailed: ...')."
    )
    reply_retried_by: str | None = Field(
        default=None, description="The operator who last put the reply back in the queue."
    )
    reply_retried_at: datetime | None = None
    llm_usage: LLMUsage | None = Field(
        default=None, description="Filled in by the detail endpoint."
    )
    documents: list[TicketDocument] | None = Field(
        default=None,
        description="The email's attachments with their fields and verdicts, in order. "
        "Filled in by the detail endpoint (an empty list when there are none).",
    )
    history: list[TicketEvent] | None = Field(
        default=None,
        description="Confirmations and corrections of document fields, oldest first. "
        "Filled in by the detail endpoint.",
    )

    @computed_field(  # type: ignore[prop-decorator]
        description="What the order lookup found; null until the agent has run. Read from "
        "the lookup's tool call and the policy gate's reasons, so it needs no column."
    )
    @property
    def order_lookup(self) -> OrderLookupResult | None:
        return order_lookup_result(self.status, self.tool_calls, self.approval_reasons)

    @computed_field(  # type: ignore[prop-decorator]
        description="True when the order was looked up by an order number read from an "
        "attachment (sure or confirmed) because the email stated none."
    )
    @property
    def found_by_document(self) -> bool:
        return any(
            call.tool == LOOKUP_ORDER_TOOL and call.input.get("source") == "document"
            for call in self.tool_calls
        )


class TicketPage(BaseModel):
    items: list[TicketSummary]
    next_cursor: str | None = Field(
        description="Pass as `cursor` to get the next page; null on the last page."
    )


class TicketCounts(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "Live counts for the dashboard's navigation badges (all tickets, any age)."
            )
        },
    )

    total: int
    by_status: dict[TicketStatus, int] = Field(description="Every status, zeros included.")
    replies_failed: int = Field(description="Replies the sender reported as failed.")
    replies_stuck: int = Field(
        description="Replies in 'sending' for 15 minutes or more (retry is allowed)."
    )


@dataclass(frozen=True)
class StatusCount:
    status: TicketStatus
    tickets: int
    replies_failed: int
    replies_stuck: int


@dataclass(frozen=True)
class FormUsage:
    last_hour: int
    oldest_last_hour: datetime | None
    last_day: int
    oldest_last_day: datetime | None
    now: datetime


def order_lookup_result(
    status: TicketStatus, tool_calls: list[ToolCall], reasons: list[ApprovalReason]
) -> OrderLookupResult | None:
    if status in ("received", "processing"):
        return None
    tools = {call.tool: call for call in tool_calls}
    if LOOKUP_ORDER_TOOL in tools:
        if tools[LOOKUP_ORDER_TOOL].result == ORDER_NOT_FOUND_RESULT:
            return "not_found"
        return "email_mismatch" if "order_email_mismatch" in reasons else "found"
    if FIND_ORDERS_TOOL in tools:
        no_orders = tools[FIND_ORDERS_TOOL].result == NO_ORDERS_RESULT
        return "none_for_email" if no_orders else "found_by_email"
    return None if status == "failed" else "not_looked_up"


@dataclass(frozen=True)
class TicketFilters:
    statuses: tuple[TicketStatus, ...] = ()
    category: Category | None = None
    approval_required: bool | None = None
    text: str | None = None


@dataclass(frozen=True)
class CreateTicketResult:
    ticket: Ticket
    created: bool

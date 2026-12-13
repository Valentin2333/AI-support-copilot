from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal, TypedDict
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

MEBIBYTE = 1024 * 1024
MAX_ATTACHMENTS = 3
MAX_ATTACHMENT_BYTES = 5 * MEBIBYTE
MAX_TOTAL_ATTACHMENT_BYTES = 10 * MEBIBYTE
MAX_PDF_PAGES = 3
MAX_IMAGE_PIXELS = 40_000_000
TEXT_LAYER_MIN_CHARS = 40
VISION_MAX_EDGE_PX = 1568
MAX_LINE_ITEMS = 20
MAX_PAGE_TEXT_CHARS = 6000
MAX_READ_PAGE_TEXT_CHARS = 50_000
DATE_WINDOW_DAYS = 120
AMOUNT_TOLERANCE = Decimal("0.01")
MAX_STORED_PAGES = 9999
MAX_FIELD_VALUE_CHARS = 8000
BYTES_RETENTION = timedelta(days=7)

DetectedType = Literal["pdf", "png", "jpeg", "unknown"]
DocumentStatus = Literal["pending", "extracted", "failed", "unsupported", "too_large"]
ExtractionMethod = Literal["text_layer", "vision", "mixed"]
DocumentType = Literal["invoice", "receipt", "return_label", "photo", "other"]
FieldName = Literal[
    "order_number", "document_date", "total_amount", "currency", "seller_name", "line_items"
]
UsedField = Literal["order_number", "total_amount", "currency", "document_date"]
FieldSource = Literal["text_layer", "vision", "model"]
Verdict = Literal["sure", "unsure", "not_checked"]
ReasonCode = Literal[
    "invalid_format",
    "order_not_found",
    "order_email_mismatch",
    "conflicts_with_email",
    "read_by_vision_only",
    "not_in_document_text",
    "order_unknown",
    "amount_mismatch",
    "currency_mismatch",
    "currency_missing",
    "date_out_of_range",
]
ErrorType = Literal[
    "unreadable_file",
    "invalid_output",
    "model_error",
    "no_fields_read",
    "vision_unavailable",
    "file_missing",
]
EventKind = Literal["document_field_confirmed", "document_field_corrected"]

USED_FIELDS: tuple[UsedField, ...] = ("order_number", "total_amount", "currency", "document_date")
UNREADABLE_STATUSES: frozenset[DocumentStatus] = frozenset({"failed", "unsupported", "too_large"})
MISMATCH_REASONS: frozenset[ReasonCode] = frozenset({"amount_mismatch", "currency_mismatch"})
TRANSACTION_TYPES: frozenset[DocumentType] = frozenset({"invoice", "receipt", "return_label"})


class ReasonRecord(TypedDict):
    code: ReasonCode
    expected: str | None


class FieldRecord(TypedDict):
    name: FieldName
    value: str
    source: FieldSource
    page: int | None
    verdict: Verdict
    reasons: list[ReasonRecord]
    confirmed_value: str | None


class DocumentRecord(TypedDict):
    document_id: str
    position: int
    status: DocumentStatus
    method: ExtractionMethod | None
    document_type: DocumentType | None
    fields: list[FieldRecord]


ShortText = Annotated[str, Field(min_length=1, max_length=200)]


class ExtractedLineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: ShortText
    quantity: int | None = Field(default=None, ge=0, le=10_000)
    amount: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class DocumentExtraction(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"description": "What the document extraction step returns."},
    )

    document_type: DocumentType = Field(
        description="invoice, receipt, return_label, photo (a picture of a product or parcel) "
        "or other."
    )
    order_number: str | None = Field(
        default=None,
        max_length=40,
        description="The store's order number printed on the document, digits only, or null.",
    )
    document_date: date | None = Field(
        default=None, description="The document's date as YYYY-MM-DD, or null."
    )
    total_amount: Decimal | None = Field(
        default=None,
        ge=0,
        max_digits=12,
        decimal_places=2,
        description="The total paid or due, with two decimals, or null.",
    )
    currency: str | None = Field(
        default=None, pattern=r"^[A-Z]{3}$", description="ISO 4217 code such as EUR, or null."
    )
    seller_name: str | None = Field(default=None, max_length=120)
    line_items: list[ExtractedLineItem] = Field(default_factory=list, max_length=MAX_LINE_ITEMS)


class DocumentLineItem(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"description": "One line of an invoice or receipt, as read."}
    )

    description: str
    quantity: int | None
    amount: str | None = Field(description="Two decimals as text, or null.")


class FieldReason(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "Why a field is unsure: a code and, where useful, "
            "the value the check expected."
        }
    )

    code: ReasonCode = Field(
        description="invalid_format, order_not_found, order_email_mismatch, "
        "conflicts_with_email, read_by_vision_only, not_in_document_text (the model gave a "
        "number that is not in the document's text), order_unknown (no order known to check "
        "against), amount_mismatch, currency_mismatch, currency_missing or date_out_of_range."
    )
    expected: str | None = Field(
        default=None,
        description="amount_mismatch: the order total; currency_mismatch: the order "
        "currency; date_out_of_range: 'YYYY-MM-DD/YYYY-MM-DD' (the allowed window); "
        "conflicts_with_email: the number in the email. Null otherwise.",
    )


class DocumentField(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "One field read from an attachment, with the code's verdict on it."
        }
    )

    name: FieldName
    value: str = Field(
        description="As read and normalised: digits for order_number, YYYY-MM-DD for "
        "document_date, two decimals for total_amount, ISO 4217 for currency, a JSON array "
        "for line_items."
    )
    source: FieldSource = Field(
        description="How the value was read: text_layer (found in the PDF's text), vision "
        "(read from an image) or model (given by the model but not found in the text)."
    )
    page: int | None = Field(description="1-based page the value was found on, if known.")
    verdict: Verdict = Field(
        description="sure: every deterministic check passed. unsure: a check failed (see "
        "reasons). not_checked: informational only (seller_name, line_items), never used."
    )
    reasons: list[FieldReason] = Field(description="Why the field is unsure; empty otherwise.")
    used: bool = Field(
        description="True for the fields the agent may use: order_number, total_amount, "
        "currency and document_date."
    )
    blocks_approval: bool = Field(
        description="True for a used field that is unsure and not confirmed. While any "
        "exists, approving the ticket answers 409 document_fields_unconfirmed."
    )
    will_reprocess: bool = Field(
        description="True when confirming this field unchanged would send the ticket back "
        "to the agent (an unsure order number while the email states none). Correcting a "
        "used field always does."
    )
    confirmed_value: str | None = Field(
        description="The value a person confirmed or corrected it to; null if unconfirmed."
    )
    confirmed_by: str | None
    confirmed_at: datetime | None
    line_items: list[DocumentLineItem] | None = Field(
        default=None, description="For the line_items field: the parsed items."
    )


class TicketDocument(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "One attachment of a ticket: what it is, how it was read and its "
            "fields. The file itself is not kept."
        }
    )

    id: UUID
    position: int = Field(description="1-based order of the attachment in the email.")
    filename: str = Field(description="As sent; for display only.")
    sample_id: str | None = Field(description="The built-in sample it came from, if any.")
    detected_type: DetectedType = Field(description="From the file's magic bytes.")
    size_bytes: int
    sha256: str
    pages: int | None = Field(
        description="PDF pages (stored up to 9999), 1 for an image; null if not opened."
    )
    status: DocumentStatus
    method: ExtractionMethod | None = Field(
        description="text_layer (PDF text), vision (image model) or mixed; null if not read."
    )
    document_type: DocumentType | None
    error_type: ErrorType | None = Field(
        description="Why extraction failed: unreadable_file (cannot be opened), "
        "invalid_output (the model's answer did not fit the schema), model_error (the model "
        "could not be reached), no_fields_read (an invoice, receipt or label with none of "
        "order number, date, total or currency readable), vision_unavailable or file_missing."
    )
    created_at: datetime
    extracted_at: datetime | None
    fields: list[DocumentField]


class TicketEvent(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "One entry of a ticket's history: a person confirmed or corrected "
            "a document field."
        }
    )

    id: UUID
    kind: EventKind
    actor: str
    created_at: datetime
    document_id: UUID | None
    field: FieldName
    value: str = Field(description="The value confirmed, or the corrected value.")
    previous_value: str = Field(description="The value read from the document.")


ConfirmValue = Annotated[str, Field(min_length=1, max_length=40)]
SeenValue = Annotated[str, Field(min_length=1, max_length=200)]


class FieldConfirmation(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "description": "Confirm document fields (send the value as read) or correct them "
            "(send another value, in the field's format). One or more fields of one "
            "attachment; at most one reprocess."
        },
    )

    fields: dict[UsedField, ConfirmValue] = Field(
        min_length=1,
        description="Field name to value. order_number: digits, '#' allowed; total_amount: "
        "e.g. 197.00; currency: ISO 4217 such as EUR; document_date: YYYY-MM-DD.",
    )
    expected: dict[UsedField, SeenValue] | None = Field(
        default=None,
        description="Optional precondition: field name to the value the client showed (the "
        "confirmed value if there is one, else the value read). If any differs from the "
        "current value, the answer is 409 field_changed and nothing is saved, so a stale "
        "page cannot undo someone else's correction.",
    )


class ConfirmResult(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "The attachment after the confirmation, and whether the ticket "
            "went back to the agent."
        }
    )

    document: TicketDocument
    reprocessing: bool = Field(
        description="True if a correction (or confirming an order number the draft did not "
        "use) sent the ticket back to the agent; it is 'received' until the run starts."
    )


class SampleDocument(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"description": "A built-in sample attachment for demos and tests."},
    )

    id: str
    file: str
    filename: str
    content_type: str
    title: str
    description: str


class SampleManifest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    samples: list[SampleDocument]

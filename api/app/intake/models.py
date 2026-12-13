import re
from datetime import UTC, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.documents.intake import Attachment, NewDocument, new_documents
from app.documents.models import MAX_ATTACHMENTS, MAX_TOTAL_ATTACHMENT_BYTES
from app.tickets.models import (
    EMAIL_SHAPE,
    MAX_BODY_CHARS,
    MAX_EMAIL_CHARS,
    MAX_NAME_CHARS,
    MAX_SUBJECT_CHARS,
    NewTicket,
    TicketSource,
    TicketStatus,
)

_RECIPIENT_TRICKS = re.compile(r"[,;<>()\[\]\"\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]")
_MESSAGE_ID_SHAPE = re.compile(r"[\x21-\x3b\x3d\x3f-\x7e]+")
_CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _normalise_message_id(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip().strip("<>").strip()
    return value


MessageId = Annotated[
    str, BeforeValidator(_normalise_message_id), Field(min_length=1, max_length=255)
]


class IncomingEmail(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        json_schema_extra={
            "description": "A customer email: the fields both intake endpoints accept."
        },
    )

    message_id: MessageId = Field(description="The email's Message-ID; the idempotency key.")
    from_email: str = Field(max_length=MAX_EMAIL_CHARS, pattern=EMAIL_SHAPE)
    from_name: str | None = Field(default=None, max_length=MAX_NAME_CHARS)
    subject: str = Field(max_length=MAX_SUBJECT_CHARS, description="May be empty.")
    text: str = Field(min_length=1, max_length=MAX_BODY_CHARS, description="Plain-text body.")
    received_at: datetime | None = Field(
        default=None, description="ISO 8601 with a timezone; defaults to now."
    )
    attachments: list[Attachment] = Field(
        default_factory=list,
        max_length=MAX_ATTACHMENTS,
        description="At most 3 files, 10 MiB decoded in total. PDF, PNG and JPEG are read "
        "(PDF up to 3 pages, images up to 40 megapixels); anything else is kept as an "
        "unsupported document and never opened.",
    )

    @field_validator("message_id")
    @classmethod
    def plain_message_id(cls, value: str) -> str:
        if not _MESSAGE_ID_SHAPE.fullmatch(value):
            raise ValueError("message_id may only contain printable ASCII without <, > or spaces")
        return value

    @field_validator("from_name", "subject", "text")
    @classmethod
    def no_control_characters(cls, value: str | None) -> str | None:
        if value is not None and _CONTROL_CHARACTERS.search(value):
            raise ValueError("control characters are not allowed (except tab and newlines)")
        return value

    @field_validator("from_email")
    @classmethod
    def single_plain_address(cls, value: str) -> str:
        if _RECIPIENT_TRICKS.search(value):
            raise ValueError("from_email must be a single plain address")
        return value

    @field_validator("received_at")
    @classmethod
    def must_have_timezone(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            raise ValueError("received_at needs a timezone")
        return value

    @model_validator(mode="after")
    def attachments_fit(self) -> "IncomingEmail":
        total = sum(len(attachment.content) for attachment in self.attachments)
        if total > MAX_TOTAL_ATTACHMENT_BYTES:
            raise ValueError("attachments may be at most 10 MiB in total")
        return self

    @property
    def uploads_files(self) -> bool:
        return any(attachment.data_base64 is not None for attachment in self.attachments)

    def new_documents(self) -> list[NewDocument]:
        return new_documents(self.attachments)

    def to_new_ticket(self, source: TicketSource) -> NewTicket:
        return NewTicket(
            message_id=self.message_id,
            customer_email=self.from_email,
            customer_name=self.from_name or None,
            subject=self.subject,
            body=self.text,
            source=source,
            received_at=self.received_at or datetime.now(UTC),
        )


class EmailWebhook(IncomingEmail):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "A customer email as n8n sends it to `POST /webhooks/email`. `source` must be\n"
                '"n8n": the test form has its own endpoint and secret.'
            )
        },
    )

    source: Literal["n8n"]


class FormEmail(IncomingEmail):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "An email from the dashboard's test form (`POST /webhooks/test-form`). "
                "There is no\n"
                "source field: the endpoint sets 'test_form' itself."
            )
        },
    )

    pass


class IntakeResult(BaseModel):
    ticket_id: UUID
    created: bool = Field(description="False if a ticket with this message_id existed.")
    status: TicketStatus

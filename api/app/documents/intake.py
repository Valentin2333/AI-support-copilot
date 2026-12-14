import base64
import binascii
import hashlib
import math
from collections.abc import Sequence
from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, field_validator, model_validator

from app.documents.detect import detect_type
from app.documents.models import MAX_ATTACHMENT_BYTES, DetectedType, DocumentStatus
from app.documents.samples import UnknownSample, sample, sample_bytes

MAX_BASE64_CHARS = 4 * math.ceil(MAX_ATTACHMENT_BYTES / 3)
_PATH_SEPARATORS = ("/", "\\")


@dataclass(frozen=True)
class NewDocument:
    position: int
    filename: str
    sample_id: str | None
    detected_type: DetectedType
    size_bytes: int
    sha256: str
    status: DocumentStatus
    content: bytes | None


class Attachment(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "description": "One file attached to the email: exactly one of data_base64 "
            "(the file, standard base64, at most 5 MiB decoded) and sample_id (a built-in "
            "sample). In demo mode only sample_id is accepted."
        },
    )

    filename: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
        description="Display only. Required with data_base64; defaults to the sample's name.",
    )
    content_type: str | None = Field(
        default=None,
        max_length=100,
        description="Informational; the type is decided by the file's magic bytes.",
    )
    data_base64: str | None = Field(default=None, max_length=MAX_BASE64_CHARS)
    sample_id: str | None = Field(default=None, min_length=1, max_length=80)

    _content: bytes = PrivateAttr(default=b"")

    @field_validator("filename", "content_type")
    @classmethod
    def printable(cls, value: str | None) -> str | None:
        if value is not None and not value.isprintable():
            raise ValueError("only printable characters are allowed")
        return value

    @field_validator("filename")
    @classmethod
    def no_path(cls, value: str | None) -> str | None:
        if value is not None and any(separator in value for separator in _PATH_SEPARATORS):
            raise ValueError("filename may not contain path separators")
        if value is not None and not value.strip():
            raise ValueError("filename may not be blank")
        return value

    @field_validator("sample_id")
    @classmethod
    def known_sample(cls, value: str | None) -> str | None:
        if value is None:
            return value
        try:
            sample(value)
        except UnknownSample:
            raise ValueError("unknown sample_id") from None
        return value

    @model_validator(mode="after")
    def one_source(self) -> "Attachment":
        if (self.data_base64 is None) == (self.sample_id is None):
            raise ValueError("give exactly one of data_base64 and sample_id")
        if self.data_base64 is not None:
            if self.filename is None:
                raise ValueError("filename is required with data_base64")
            self._content = decode_base64(self.data_base64)
        else:
            self._content = sample_bytes(str(self.sample_id))
        return self

    @property
    def content(self) -> bytes:
        return self._content

    @property
    def display_name(self) -> str:
        if self.filename is not None:
            return self.filename
        return sample(str(self.sample_id)).filename


def decode_base64(value: str) -> bytes:
    try:
        content = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("data_base64 is not standard base64") from None
    if not content:
        raise ValueError("data_base64 is empty")
    if len(content) > MAX_ATTACHMENT_BYTES:
        raise ValueError("an attachment may be at most 5 MiB")
    return content


def new_document(position: int, attachment: Attachment) -> NewDocument:
    content = attachment.content
    detected = detect_type(content)
    supported = detected != "unknown"
    return NewDocument(
        position=position,
        filename=attachment.display_name,
        sample_id=attachment.sample_id,
        detected_type=detected,
        size_bytes=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        status="pending" if supported else "unsupported",
        content=content if supported else None,
    )


def new_documents(attachments: Sequence[Attachment]) -> list[NewDocument]:
    return [new_document(index, attachment) for index, attachment in enumerate(attachments, 1)]


def sample_documents(sample_ids: Sequence[str]) -> list[NewDocument]:
    return new_documents([Attachment(sample_id=sample_id) for sample_id in sample_ids])

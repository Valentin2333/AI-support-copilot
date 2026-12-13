import asyncio
import logging
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from app.agent.safety import detect_prompt_injection
from app.documents.fields import extracted_values
from app.documents.mock_extract import mock_extraction
from app.documents.models import (
    TRANSACTION_TYPES,
    USED_FIELDS,
    DetectedType,
    DocumentExtraction,
    DocumentType,
    ErrorType,
    ExtractionMethod,
    FieldName,
    FieldSource,
)
from app.documents.prompts import text_messages, vision_messages
from app.documents.reading import (
    PageImage,
    PdfReading,
    TooLarge,
    UnreadableFile,
    prepare_image,
    read_pdf,
)
from app.llm.chat import LLMError, MultimodalChat, StructuredChat

logger = logging.getLogger(__name__)

EXTRACT_TASK = "extract_document"
ResultStatus = Literal["extracted", "failed", "too_large"]


@dataclass(frozen=True)
class PendingDocument:
    id: str
    detected_type: DetectedType
    sha256: str
    content: bytes | None


@dataclass(frozen=True)
class ExtractedField:
    name: FieldName
    value: str
    source: FieldSource
    page: int | None


@dataclass(frozen=True)
class ExtractionResult:
    status: ResultStatus
    pages: int | None = None
    method: ExtractionMethod | None = None
    document_type: DocumentType | None = None
    fields: list[ExtractedField] = field(default_factory=list)
    error_type: ErrorType | None = None
    injection_signals: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class ReadableContent:
    pages: int
    text_pages: dict[int, str]
    images: list[PageImage]

    @property
    def method(self) -> ExtractionMethod:
        if not self.images:
            return "text_layer"
        return "mixed" if self.text_pages else "vision"


class DocumentExtractor:
    def __init__(self, text_chat: StructuredChat, vision_chat: MultimodalChat | None) -> None:
        self.text_chat = text_chat
        self.vision_chat = vision_chat

    async def extract(self, document: PendingDocument) -> ExtractionResult:
        if document.content is None:
            return ExtractionResult(status="failed", error_type="file_missing")
        try:
            readable = await asyncio.to_thread(read_content, document)
        except TooLarge as error:
            return ExtractionResult(status="too_large", pages=error.pages)
        except UnreadableFile:
            return ExtractionResult(status="failed", error_type="unreadable_file")
        signals = detect_prompt_injection("\n".join(readable.text_pages.values()))
        try:
            extraction = await self.ask_model(document, readable)
        except LLMError as error:
            logger.warning("Document %s: extraction failed: %s", document.id, error)
            return failed(readable, model_error_type(error), signals)
        except VisionUnavailable:
            return failed(readable, "vision_unavailable", signals)
        return result_from(extraction, readable, signals)

    async def ask_model(
        self, document: PendingDocument, readable: ReadableContent
    ) -> DocumentExtraction:
        texts = [text for _, text in sorted(readable.text_pages.items())]

        def mock() -> DocumentExtraction:
            return mock_extraction(texts, document.sha256)

        if not readable.images:
            return await self.text_chat.complete(
                task=EXTRACT_TASK,
                messages=text_messages(readable.text_pages),
                output_model=DocumentExtraction,
                mock=mock,
            )
        if self.vision_chat is None:
            raise VisionUnavailable
        return await self.vision_chat.complete(
            task=EXTRACT_TASK,
            messages=vision_messages(readable.text_pages, readable.images),
            output_model=DocumentExtraction,
            mock=mock,
        )


class VisionUnavailable(RuntimeError):
    pass


def read_content(document: PendingDocument) -> ReadableContent:
    content = document.content or b""
    if document.detected_type == "pdf":
        reading: PdfReading = read_pdf(content)
        return ReadableContent(reading.page_count, reading.text_pages, reading.images)
    if document.detected_type in ("png", "jpeg"):
        return ReadableContent(1, {}, [PageImage(page=1, jpeg=prepare_image(content))])
    raise UnreadableFile("unsupported type")


def failed(
    readable: ReadableContent, error_type: ErrorType, signals: list[str]
) -> ExtractionResult:
    return ExtractionResult(
        status="failed",
        pages=readable.pages,
        method=readable.method,
        error_type=error_type,
        injection_signals=signals,
    )


def model_error_type(error: LLMError) -> ErrorType:
    return "invalid_output" if "did not match" in str(error) else "model_error"


def result_from(
    extraction: DocumentExtraction, readable: ReadableContent, signals: list[str]
) -> ExtractionResult:
    values = extracted_values(extraction)
    fields = [field_from(name, value, readable) for name, value in values.items()]
    value_signals = detect_prompt_injection("\n".join(values.values()))
    all_signals = sorted({*signals, *value_signals})
    if extraction.document_type in TRANSACTION_TYPES and not read_any_used_field(values):
        return failed(readable, "no_fields_read", all_signals)
    return ExtractionResult(
        status="extracted",
        pages=readable.pages,
        method=readable.method,
        document_type=extraction.document_type,
        fields=fields,
        injection_signals=all_signals,
    )


def read_any_used_field(values: Mapping[FieldName, str]) -> bool:
    return any(name in values for name in USED_FIELDS)


def field_from(name: FieldName, value: str, readable: ReadableContent) -> ExtractedField:
    page = page_with(name, value, readable.text_pages)
    if page is not None:
        return ExtractedField(name=name, value=value, source="text_layer", page=page)
    if readable.method == "text_layer":
        only = next(iter(readable.text_pages)) if len(readable.text_pages) == 1 else None
        return ExtractedField(name=name, value=value, source="text_layer", page=only)
    only_image = readable.images[0].page if len(readable.images) == 1 else None
    return ExtractedField(name=name, value=value, source="vision", page=only_image)


def page_with(name: FieldName, value: str, text_pages: Mapping[int, str]) -> int | None:
    needles = search_forms(name, value)
    if not needles:
        return None
    for page, text in sorted(text_pages.items()):
        folded = " ".join(text.split()).casefold()
        if any(needle.casefold() in folded for needle in needles):
            return page
    return None


def search_forms(name: FieldName, value: str) -> list[str]:
    if name == "order_number":
        return [value]
    if name == "total_amount":
        return [value, value.replace(".", ",")]
    if name == "document_date":
        try:
            day = date.fromisoformat(value)
        except ValueError:
            return [value]
        return [value, f"{day.day} {day:%B %Y}", f"{day:%d/%m/%Y}", f"{day:%d.%m.%Y}"]
    if name in ("currency", "seller_name"):
        return [value] if re.search(r"\w", value) else []
    return []

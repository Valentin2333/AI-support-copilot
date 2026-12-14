import logging
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from app.agent.safety import detect_prompt_injection
from app.documents.fields import extracted_values, parse_line_items
from app.documents.file_reader import (
    FileReader,
    ReadableContent,
    ReaderUnavailable,
    WorkerFileReader,
)
from app.documents.mock_extract import mock_extraction
from app.documents.models import (
    MAX_STORED_PAGES,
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
from app.documents.reading import TooLarge
from app.llm.chat import LLMError, MultimodalChat, StructuredChat
from app.llm.daily_budget import DailyBudgetError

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


class DocumentExtractor:
    def __init__(
        self,
        text_chat: StructuredChat,
        vision_chat: MultimodalChat | None,
        reader: FileReader | None = None,
    ) -> None:
        self.text_chat = text_chat
        self.vision_chat = vision_chat
        self.reader = reader or WorkerFileReader()

    async def extract(self, document: PendingDocument) -> ExtractionResult:
        if document.content is None:
            return ExtractionResult(status="failed", error_type="file_missing")
        try:
            readable = await self.reader.read(document.detected_type, document.content)
        except ReaderUnavailable:
            raise
        except TooLarge as error:
            return ExtractionResult(status="too_large", pages=stored_pages(error.pages))
        except Exception as error:
            logger.warning("Document %s: unreadable (%s)", document.id, type(error).__name__)
            return ExtractionResult(status="failed", error_type="unreadable_file")
        signals = detect_prompt_injection(readable.all_text)
        try:
            extraction = await self.ask_model(document, readable)
            return result_from(extraction, readable, signals)
        except DailyBudgetError:
            raise
        except LLMError as error:
            logger.warning("Document %s: extraction failed: %s", document.id, error)
            return failed(readable, model_error_type(error), signals)
        except VisionUnavailable:
            return failed(readable, "vision_unavailable", signals)
        except Exception as error:
            logger.warning(
                "Document %s: extraction answer unusable (%s)", document.id, type(error).__name__
            )
            return failed(readable, "invalid_output", signals)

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


def stored_pages(pages: int | None) -> int | None:
    return None if pages is None else max(0, min(pages, MAX_STORED_PAGES))


def failed(
    readable: ReadableContent, error_type: ErrorType, signals: list[str]
) -> ExtractionResult:
    return ExtractionResult(
        status="failed",
        pages=stored_pages(readable.pages),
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
        pages=stored_pages(readable.pages),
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
    if not readable.images:
        return ExtractedField(name=name, value=value, source="model", page=None)
    only_image = readable.images[0].page if len(readable.images) == 1 else None
    return ExtractedField(name=name, value=value, source="vision", page=only_image)


def page_with(name: FieldName, value: str, text_pages: Mapping[int, str]) -> int | None:
    needles = search_forms(name, value)
    if not needles:
        return None
    pattern = re.compile("|".join(bounded(needle.casefold()) for needle in needles))
    for page, text in sorted(text_pages.items()):
        if pattern.search(" ".join(text.split()).casefold()):
            return page
    return None


def bounded(needle: str) -> str:
    escaped = re.escape(needle)
    if needle[:1].isdigit():
        return rf"(?<![\d.,]){escaped}(?![\d]|[.,]\d)"
    return rf"(?<!\w){escaped}(?!\w)"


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
    return [
        item.description for item in parse_line_items(value) if re.search(r"\w", item.description)
    ]

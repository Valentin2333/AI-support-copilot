from collections.abc import Sequence
from dataclasses import dataclass, replace
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from app.documents.checks import blocks_approval
from app.documents.extraction import ExtractionResult
from app.documents.intake import NewDocument, sample_documents
from app.documents.models import (
    MISMATCH_REASONS,
    UNREADABLE_STATUSES,
    USED_FIELDS,
    DocumentRecord,
    FieldRecord,
)
from app.documents.repository import FIELD_ORDER, StoredDocument


class FieldResult(BaseModel):
    name: str
    value: str
    verdict: str
    reasons: list[str] = Field(default_factory=list)
    blocks_approval: bool = False


class DocumentResult(BaseModel):
    position: int
    sample_id: str | None
    status: str
    method: str | None = None
    document_type: str | None = None
    error_type: str | None = None
    injection_signals: list[str] = Field(default_factory=list)
    fields: list[FieldResult] = Field(default_factory=list)

    def field(self, name: str) -> FieldResult | None:
        return next((field for field in self.fields if field.name == name), None)

    @property
    def unreadable(self) -> bool:
        return self.status in UNREADABLE_STATUSES

    @property
    def has_mismatch(self) -> bool:
        return any(code in MISMATCH_REASONS for field in self.fields for code in field.reasons)

    @property
    def has_blocking_field(self) -> bool:
        return any(field.blocks_approval for field in self.fields)


@dataclass
class Entry:
    document: StoredDocument
    sample_id: str | None
    error_type: str | None = None


class EvalDocumentStore:
    def __init__(self) -> None:
        self._entries: dict[str, list[Entry]] = {}

    def attach(self, ticket_id: str, sample_ids: Sequence[str]) -> None:
        self._entries[ticket_id] = [
            Entry(document=stored_document(new), sample_id=new.sample_id)
            for new in sample_documents(sample_ids)
        ]

    async def load(self, ticket_id: str) -> list[StoredDocument]:
        return [entry.document for entry in self._entries.get(ticket_id, [])]

    async def save_extraction(self, document_id: UUID, result: ExtractionResult) -> None:
        entry = self._entry(document_id)
        fields = [
            FieldRecord(
                name=field.name,
                value=field.value,
                source=field.source,
                page=field.page,
                verdict="unsure" if field.name in USED_FIELDS else "not_checked",
                reasons=[],
                confirmed_value=None,
            )
            for field in sorted(result.fields, key=lambda item: FIELD_ORDER.index(item.name))
        ]
        entry.document = replace(
            entry.document,
            status=result.status,
            method=result.method,
            document_type=result.document_type,
            injection_signals=list(result.injection_signals),
            fields=fields,
            content=None,
        )
        entry.error_type = result.error_type

    async def save_verdicts(self, documents: Sequence[DocumentRecord]) -> None:
        for record in documents:
            entry = self._entry(UUID(record["document_id"]))
            judged = {field["name"]: field for field in record["fields"]}
            fields = [
                with_verdict(field, judged[field["name"]]) if field["name"] in judged else field
                for field in entry.document.fields
            ]
            entry.document = replace(entry.document, fields=fields)

    def results(self, ticket_id: str) -> list[DocumentResult]:
        return [document_result(entry) for entry in self._entries.get(ticket_id, [])]

    def _entry(self, document_id: UUID) -> Entry:
        for entries in self._entries.values():
            for entry in entries:
                if entry.document.id == document_id:
                    return entry
        raise KeyError(str(document_id))


def stored_document(new: NewDocument) -> StoredDocument:
    return StoredDocument(
        id=uuid4(),
        position=new.position,
        status=new.status,
        method=None,
        document_type=None,
        detected_type=new.detected_type,
        sha256=new.sha256,
        injection_signals=[],
        fields=[],
        content=new.content,
    )


def with_verdict(field: FieldRecord, judged: FieldRecord) -> FieldRecord:
    result = field.copy()
    result["verdict"] = judged["verdict"]
    result["reasons"] = list(judged["reasons"])
    return result


def document_result(entry: Entry) -> DocumentResult:
    document = entry.document
    return DocumentResult(
        position=document.position,
        sample_id=entry.sample_id,
        status=document.status,
        method=document.method,
        document_type=document.document_type,
        error_type=entry.error_type,
        injection_signals=list(document.injection_signals),
        fields=[
            FieldResult(
                name=field["name"],
                value=field["value"],
                verdict=field["verdict"],
                reasons=[reason["code"] for reason in field["reasons"]],
                blocks_approval=blocks_approval(field),
            )
            for field in document.fields
        ],
    )

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from typing import Any
from uuid import UUID

import psycopg
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.agent.schemas import LOOKUP_ORDER_TOOL
from app.documents.checks import blocks_approval
from app.documents.extraction import ExtractionResult, PendingDocument
from app.documents.fields import parse_line_items
from app.documents.intake import NewDocument
from app.documents.models import (
    USED_FIELDS,
    DetectedType,
    DocumentField,
    DocumentRecord,
    DocumentStatus,
    DocumentType,
    EventKind,
    ExtractionMethod,
    FieldName,
    FieldReason,
    FieldRecord,
    ReasonRecord,
    TicketDocument,
    TicketEvent,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class StoredDocument:
    id: UUID
    position: int
    status: DocumentStatus
    method: ExtractionMethod | None
    document_type: DocumentType | None
    detected_type: DetectedType
    sha256: str
    injection_signals: list[str]
    fields: list[FieldRecord]
    content: bytes | None

    def pending(self) -> PendingDocument:
        return PendingDocument(
            id=str(self.id),
            detected_type=self.detected_type,
            sha256=self.sha256,
            content=self.content,
        )

    def record(self) -> DocumentRecord:
        return DocumentRecord(
            document_id=str(self.id),
            position=self.position,
            status=self.status,
            method=self.method,
            document_type=self.document_type,
            fields=self.fields,
        )


@dataclass(frozen=True)
class UnconfirmedField:
    document_id: UUID
    name: FieldName


@dataclass(frozen=True)
class LockedField:
    value: str
    confirmed_value: str | None
    verdict: str

    @property
    def current(self) -> str:
        return self.confirmed_value or self.value


STORED_DOCUMENTS_SQL = """
SELECT d.id, d.position, d.status, d.method, d.document_type, d.detected_type, d.sha256,
       d.injection_signals, b.content
FROM ticket_documents AS d
LEFT JOIN document_bytes AS b ON b.document_id = d.id
WHERE d.ticket_id = %(id)s
ORDER BY d.position
"""
TICKET_DOCUMENTS_SQL = """
SELECT d.id, d.position, d.filename, d.sample_id, d.detected_type, d.size_bytes, d.sha256,
       d.pages, d.status, d.method, d.document_type, d.error_type, d.created_at,
       d.extracted_at
FROM ticket_documents AS d
WHERE d.ticket_id = %(id)s
ORDER BY d.position
"""
EMAIL_STATED_ORDER_SQL = """
SELECT EXISTS (
    SELECT 1
    FROM tickets AS t, jsonb_array_elements(t.tool_calls) AS call
    WHERE t.id = %(id)s AND call->>'tool' = %(tool)s
      AND coalesce(call->'input'->>'source', '') <> 'document'
)
"""

FIELDS_SQL = """
SELECT f.document_id, f.name, f.value, f.source, f.page, f.verdict, f.reasons,
       f.confirmed_value, f.confirmed_by, f.confirmed_at
FROM document_fields AS f
WHERE f.document_id = ANY(%(ids)s)
ORDER BY f.document_id, array_position(%(order)s::text[], f.name)
"""


async def insert_documents(
    conn: AsyncConnection, ticket_id: UUID, documents: Sequence[NewDocument]
) -> None:
    for document in documents:
        cursor = await conn.execute(
            """
            INSERT INTO ticket_documents (ticket_id, position, filename, sample_id,
                                          detected_type, size_bytes, sha256, status)
            VALUES (%(ticket_id)s, %(position)s, %(filename)s, %(sample_id)s,
                    %(detected_type)s, %(size_bytes)s, %(sha256)s, %(status)s)
            RETURNING id
            """,
            {
                "ticket_id": ticket_id,
                "position": document.position,
                "filename": document.filename,
                "sample_id": document.sample_id,
                "detected_type": document.detected_type,
                "size_bytes": document.size_bytes,
                "sha256": document.sha256,
                "status": document.status,
            },
        )
        row = await cursor.fetchone()
        if row is None:
            raise RuntimeError("the document insert returned no id")
        if document.content is not None:
            await conn.execute(
                "INSERT INTO document_bytes (document_id, content) VALUES (%s, %s)",
                (row[0], document.content),
            )


async def count_for_ticket(conn: AsyncConnection, ticket_id: UUID) -> int:
    cursor = await conn.execute(
        "SELECT count(*) FROM ticket_documents WHERE ticket_id = %s", (ticket_id,)
    )
    row = await cursor.fetchone()
    return int(row[0]) if row else 0


async def load_documents(conn: AsyncConnection, ticket_id: UUID) -> list[StoredDocument]:
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(STORED_DOCUMENTS_SQL, {"id": ticket_id})
        rows = await cur.fetchall()
    fields = await fields_by_document(conn, [row["id"] for row in rows])
    return [
        StoredDocument(
            id=row["id"],
            position=row["position"],
            status=row["status"],
            method=row["method"],
            document_type=row["document_type"],
            detected_type=row["detected_type"],
            sha256=row["sha256"],
            injection_signals=list(row["injection_signals"]),
            fields=[field_record(field) for field in fields.get(row["id"], [])],
            content=bytes(row["content"]) if row["content"] is not None else None,
        )
        for row in rows
    ]


async def fields_by_document(
    conn: AsyncConnection, document_ids: Sequence[UUID]
) -> dict[UUID, list[dict[str, Any]]]:
    if not document_ids:
        return {}
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(FIELDS_SQL, {"ids": list(document_ids), "order": list(FIELD_ORDER)})
        rows = await cur.fetchall()
    grouped: dict[UUID, list[dict[str, Any]]] = {}
    for row in rows:
        grouped.setdefault(row["document_id"], []).append(row)
    return grouped


FIELD_ORDER: tuple[FieldName, ...] = (
    "order_number",
    "document_date",
    "total_amount",
    "currency",
    "seller_name",
    "line_items",
)


def field_record(row: dict[str, Any]) -> FieldRecord:
    return FieldRecord(
        name=row["name"],
        value=row["value"],
        source=row["source"],
        page=row["page"],
        verdict=row["verdict"],
        reasons=[
            ReasonRecord(code=item["code"], expected=item.get("expected"))
            for item in row["reasons"]
        ],
        confirmed_value=row["confirmed_value"],
    )


async def save_extraction(
    conn: AsyncConnection, document_id: UUID, result: ExtractionResult
) -> None:
    for attempt in (result, *fallback_results(result)):
        try:
            await write_extraction(conn, document_id, attempt)
            return
        except (psycopg.DataError, psycopg.IntegrityError) as error:
            logger.warning(
                "Document %s: extraction result refused by the database (%s)",
                document_id,
                type(error).__name__,
            )
    raise RuntimeError(f"document {document_id}: no extraction result could be saved")


def fallback_results(result: ExtractionResult) -> tuple[ExtractionResult, ...]:
    return (
        ExtractionResult(
            status="failed",
            error_type="invalid_output",
            pages=result.pages,
            method=result.method,
            injection_signals=result.injection_signals,
        ),
        ExtractionResult(
            status="failed",
            error_type="invalid_output",
            injection_signals=result.injection_signals,
        ),
    )


async def write_extraction(
    conn: AsyncConnection, document_id: UUID, result: ExtractionResult
) -> None:
    async with conn.transaction():
        await conn.execute(
            """
            UPDATE ticket_documents
            SET status = %(status)s, pages = %(pages)s, method = %(method)s,
                document_type = %(document_type)s, error_type = %(error_type)s,
                injection_signals = %(signals)s, extracted_at = now()
            WHERE id = %(id)s
            """,
            {
                "id": document_id,
                "status": result.status,
                "pages": result.pages,
                "method": result.method,
                "document_type": result.document_type,
                "error_type": result.error_type,
                "signals": Jsonb(result.injection_signals),
            },
        )
        await conn.execute("DELETE FROM document_fields WHERE document_id = %s", (document_id,))
        for field in result.fields:
            await conn.execute(
                """
                INSERT INTO document_fields (document_id, name, value, source, page, verdict)
                VALUES (%(id)s, %(name)s, %(value)s, %(source)s, %(page)s, %(verdict)s)
                """,
                {
                    "id": document_id,
                    "name": field.name,
                    "value": field.value,
                    "source": field.source,
                    "page": field.page,
                    "verdict": "unsure" if field.name in USED_FIELDS else "not_checked",
                },
            )
        await conn.execute("DELETE FROM document_bytes WHERE document_id = %s", (document_id,))


async def save_verdicts(conn: AsyncConnection, documents: Sequence[DocumentRecord]) -> None:
    async with conn.transaction():
        for document in documents:
            for field in document["fields"]:
                await conn.execute(
                    """
                    UPDATE document_fields SET verdict = %(verdict)s, reasons = %(reasons)s
                    WHERE document_id = %(id)s AND name = %(name)s
                    """,
                    {
                        "id": UUID(document["document_id"]),
                        "name": field["name"],
                        "verdict": field["verdict"],
                        "reasons": Jsonb(field["reasons"]),
                    },
                )


async def ticket_documents(conn: AsyncConnection, ticket_id: UUID) -> list[TicketDocument]:
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(TICKET_DOCUMENTS_SQL, {"id": ticket_id})
        rows = await cur.fetchall()
    if not rows:
        return []
    fields = await fields_by_document(conn, [row["id"] for row in rows])
    stated = await email_stated_order(conn, ticket_id)
    return [
        TicketDocument.model_validate(
            {
                **row,
                "fields": [
                    api_field(field, email_stated_order=stated)
                    for field in fields.get(row["id"], [])
                ],
            }
        )
        for row in rows
    ]


async def email_stated_order(conn: AsyncConnection, ticket_id: UUID) -> bool:
    cursor = await conn.execute(
        EMAIL_STATED_ORDER_SQL, {"id": ticket_id, "tool": LOOKUP_ORDER_TOOL}
    )
    row = await cursor.fetchone()
    return bool(row and row[0])


def confirming_reprocesses(record: FieldRecord, *, email_stated_order: bool) -> bool:
    return (
        record["name"] == "order_number"
        and record["verdict"] == "unsure"
        and record.get("confirmed_value") is None
        and not email_stated_order
    )


def api_field(row: dict[str, Any], *, email_stated_order: bool) -> DocumentField:
    record = field_record(row)
    return DocumentField(
        name=row["name"],
        value=row["value"],
        source=row["source"],
        page=row["page"],
        verdict=row["verdict"],
        reasons=[FieldReason.model_validate(item) for item in record["reasons"]],
        used=row["name"] in USED_FIELDS,
        blocks_approval=blocks_approval(record),
        will_reprocess=confirming_reprocesses(record, email_stated_order=email_stated_order),
        confirmed_value=row["confirmed_value"],
        confirmed_by=row["confirmed_by"],
        confirmed_at=row["confirmed_at"],
        line_items=parse_line_items(row["value"]) if row["name"] == "line_items" else None,
    )


async def unconfirmed_used_fields(conn: AsyncConnection, ticket_id: UUID) -> list[UnconfirmedField]:
    cursor = await conn.execute(
        """
        SELECT f.document_id, f.name
        FROM document_fields AS f JOIN ticket_documents AS d ON d.id = f.document_id
        WHERE d.ticket_id = %(id)s AND f.verdict = 'unsure' AND f.confirmed_at IS NULL
          AND f.name = ANY(%(used)s)
        ORDER BY d.position, f.name
        """,
        {"id": ticket_id, "used": list(USED_FIELDS)},
    )
    return [UnconfirmedField(document_id=row[0], name=row[1]) for row in await cursor.fetchall()]


async def lock_field(
    conn: AsyncConnection, ticket_id: UUID, document_id: UUID, name: FieldName
) -> LockedField | None:
    cursor = await conn.execute(
        """
        SELECT f.value, f.confirmed_value, f.verdict
        FROM document_fields AS f JOIN ticket_documents AS d ON d.id = f.document_id
        WHERE d.ticket_id = %(ticket)s AND f.document_id = %(document)s AND f.name = %(name)s
        FOR UPDATE OF f
        """,
        {"ticket": ticket_id, "document": document_id, "name": name},
    )
    row = await cursor.fetchone()
    return LockedField(value=row[0], confirmed_value=row[1], verdict=row[2]) if row else None


async def confirm_field(
    conn: AsyncConnection, document_id: UUID, name: FieldName, value: str, actor: str
) -> None:
    await conn.execute(
        """
        UPDATE document_fields
        SET confirmed_value = %(value)s, confirmed_by = %(actor)s, confirmed_at = now()
        WHERE document_id = %(id)s AND name = %(name)s
        """,
        {"id": document_id, "name": name, "value": value, "actor": actor},
    )


async def insert_event(
    conn: AsyncConnection,
    ticket_id: UUID,
    *,
    kind: EventKind,
    actor: str,
    document_id: UUID,
    field: FieldName,
    value: str,
    previous_value: str,
) -> None:
    await conn.execute(
        """
        INSERT INTO ticket_events (ticket_id, kind, actor, document_id, field, value,
                                   previous_value)
        VALUES (%(ticket)s, %(kind)s, %(actor)s, %(document)s, %(field)s, %(value)s,
                %(previous)s)
        """,
        {
            "ticket": ticket_id,
            "kind": kind,
            "actor": actor,
            "document": document_id,
            "field": field,
            "value": value,
            "previous": previous_value,
        },
    )


async def ticket_history(conn: AsyncConnection, ticket_id: UUID) -> list[TicketEvent]:
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(
            """
            SELECT id, kind, actor, created_at, document_id, field, value, previous_value
            FROM ticket_events WHERE ticket_id = %(id)s ORDER BY created_at, id
            """,
            {"id": ticket_id},
        )
        rows = await cur.fetchall()
    return [TicketEvent.model_validate(row) for row in rows]


async def document_exists(conn: AsyncConnection, ticket_id: UUID, document_id: UUID) -> bool:
    cursor = await conn.execute(
        "SELECT 1 FROM ticket_documents WHERE id = %s AND ticket_id = %s", (document_id, ticket_id)
    )
    return await cursor.fetchone() is not None


async def clear_needs_review(conn: AsyncConnection, ticket_id: UUID) -> None:
    await conn.execute(
        """
        UPDATE tickets
        SET approval_reasons = approval_reasons - 'document_needs_review', updated_at = now()
        WHERE id = %(id)s AND approval_reasons ? 'document_needs_review'
        """,
        {"id": ticket_id},
    )


async def delete_stale_bytes(conn: AsyncConnection, older_than: timedelta) -> int:
    cursor = await conn.execute(
        "DELETE FROM document_bytes WHERE created_at < now() - %(age)s", {"age": older_than}
    )
    return cursor.rowcount


async def requeue_ticket(conn: AsyncConnection, ticket_id: UUID, requested_by: str) -> None:
    await conn.execute(
        """
        UPDATE tickets
        SET status = 'received', reprocessed_by = %(by)s, reprocessed_at = now(),
            updated_at = now()
        WHERE id = %(id)s AND status = 'awaiting_approval'
        """,
        {"id": ticket_id, "by": requested_by},
    )

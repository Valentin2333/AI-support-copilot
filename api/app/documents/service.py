from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from app.config import Settings
from app.documents import repository
from app.documents.fields import InvalidFieldValue, normalize_confirmed_value
from app.documents.models import TicketDocument, UsedField
from app.documents.repository import LockedField
from app.llm.daily_budget import DailyBudgetReached, check_daily_budget
from app.tickets import repository as ticket_repository
from app.tickets.models import TicketSource
from app.tickets.service import FormSpendCaps, start_capped_run

POOL_TIMEOUT_SECONDS = 5.0
CAPPED_SOURCES: frozenset[TicketSource] = frozenset({"test_form", "demo"})

RefusalCode = Literal[
    "ticket_not_found",
    "document_not_found",
    "field_not_found",
    "invalid_value",
    "field_changed",
    "ticket_not_awaiting_approval",
    "ticket_processing",
    "llm_budget_reached",
]


class ConfirmRefused(Exception):
    def __init__(self, code: RefusalCode, message: str, field: str | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.field = field


@dataclass(frozen=True)
class ConfirmOutcome:
    document: TicketDocument
    reprocessing: bool


@dataclass(frozen=True)
class Change:
    name: UsedField
    value: str
    field: LockedField

    @property
    def corrected(self) -> bool:
        return self.value != self.field.value

    @property
    def changes_value(self) -> bool:
        return self.value != self.field.current


async def confirm_fields(
    pool: AsyncConnectionPool,
    settings: Settings,
    ticket_id: UUID,
    document_id: UUID,
    values: Mapping[UsedField, str],
    *,
    actor: str,
    expected: Mapping[UsedField, str] | None = None,
) -> ConfirmOutcome:
    normalized = normalized_values(values)
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
        async with conn.transaction():
            source = await require_awaiting_approval(conn, ticket_id)
            changes, reprocess = await locked_changes(conn, ticket_id, document_id, normalized)
            await require_expected(conn, ticket_id, document_id, changes, expected or {})
            if reprocess:
                await refuse_without_budget(settings)
                if is_capped(source, settings):
                    await start_capped_run(conn, ticket_id, FormSpendCaps.from_settings(settings))
            await save_changes(conn, ticket_id, document_id, changes, actor)
            if reprocess:
                await repository.requeue_ticket(conn, ticket_id, actor)
            elif not await repository.unconfirmed_used_fields(conn, ticket_id):
                await repository.clear_needs_review(conn, ticket_id)
        documents = await repository.ticket_documents(conn, ticket_id)
    document = next((document for document in documents if document.id == document_id), None)
    if document is None:
        raise ConfirmRefused("document_not_found", "the attachment was deleted meanwhile")
    return ConfirmOutcome(document=document, reprocessing=reprocess)


def is_capped(source: TicketSource, settings: Settings) -> bool:
    return settings.demo_mode or source in CAPPED_SOURCES


def normalized_values(values: Mapping[UsedField, str]) -> dict[UsedField, str]:
    normalized: dict[UsedField, str] = {}
    for name, raw in values.items():
        try:
            normalized[name] = normalize_confirmed_value(name, raw)
        except InvalidFieldValue as error:
            raise ConfirmRefused("invalid_value", str(error), field=name) from error
    return normalized


async def locked_changes(
    conn: AsyncConnection,
    ticket_id: UUID,
    document_id: UUID,
    values: Mapping[UsedField, str],
) -> tuple[list[Change], bool]:
    if not await repository.document_exists(conn, ticket_id, document_id):
        raise ConfirmRefused("document_not_found", "no such attachment on this ticket")
    changes = []
    for name, value in values.items():
        field = await repository.lock_field(conn, ticket_id, document_id, name)
        if field is None:
            raise ConfirmRefused("field_not_found", "the attachment has no such field", name)
        changes.append(Change(name=name, value=value, field=field))
    stated = await repository.email_stated_order(conn, ticket_id)
    return changes, needs_reprocess(changes, email_stated_order=stated)


async def require_expected(
    conn: AsyncConnection,
    ticket_id: UUID,
    document_id: UUID,
    changes: Sequence[Change],
    expected: Mapping[UsedField, str],
) -> None:
    locked = {change.name: change.field for change in changes}
    for name, seen in expected.items():
        field = locked.get(name) or await repository.lock_field(conn, ticket_id, document_id, name)
        if field is None:
            raise ConfirmRefused("field_not_found", "the attachment has no such field", name)
        if field.current != seen:
            raise ConfirmRefused(
                "field_changed",
                "someone else changed this field since the page was loaded; reload and "
                "check it again (nothing was saved)",
                name,
            )


async def require_awaiting_approval(conn: AsyncConnection, ticket_id: UUID) -> TicketSource:
    locked = await ticket_repository.lock_status(conn, ticket_id)
    if locked is None:
        raise ConfirmRefused("ticket_not_found", "ticket not found")
    status, source = locked
    if status in ("received", "processing"):
        raise ConfirmRefused(
            "ticket_processing", "the agent is working on this ticket; try again when it is done"
        )
    if status != "awaiting_approval":
        raise ConfirmRefused(
            "ticket_not_awaiting_approval",
            f"ticket is {status}; fields can only be confirmed while it awaits approval",
        )
    return source


def needs_reprocess(changes: Sequence[Change], *, email_stated_order: bool) -> bool:
    if any(change.changes_value for change in changes):
        return True
    return not email_stated_order and any(
        change.name == "order_number"
        and change.field.verdict == "unsure"
        and change.field.confirmed_value is None
        for change in changes
    )


async def refuse_without_budget(settings: Settings) -> None:
    try:
        await check_daily_budget(settings)
    except DailyBudgetReached as error:
        raise ConfirmRefused(
            "llm_budget_reached",
            "the daily LLM budget is used up, so the ticket cannot be reprocessed; nothing "
            "was saved (resets at 00:00 UTC)",
        ) from error


async def save_changes(
    conn: AsyncConnection,
    ticket_id: UUID,
    document_id: UUID,
    changes: Sequence[Change],
    actor: str,
) -> None:
    for change in changes:
        await repository.confirm_field(conn, document_id, change.name, change.value, actor)
        await repository.insert_event(
            conn,
            ticket_id,
            kind="document_field_corrected" if change.corrected else "document_field_confirmed",
            actor=actor,
            document_id=document_id,
            field=change.name,
            value=change.value,
            previous_value=change.field.current,
        )

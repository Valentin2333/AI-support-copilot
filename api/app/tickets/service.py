import asyncio
import logging
import math
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, get_args
from uuid import UUID

from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from app.agent.graph import AgentNodeError, AgentOutcome, NotAwaitingApproval, TicketAgent
from app.agent.schemas import FailureReason, HumanDecision, TicketInput
from app.config import Settings
from app.documents import repository as document_repository
from app.documents.intake import NewDocument
from app.documents.models import BYTES_RETENTION
from app.llm.call_log import ticket_scope
from app.tickets import repository
from app.tickets.models import (
    CreateTicketResult,
    FormUsage,
    NewTicket,
    Ticket,
    TicketCounts,
    TicketFilters,
    TicketOrder,
    TicketPage,
    TicketSource,
    TicketStatus,
)
from app.trace import recording
from app.trace.context import RunTrace, run_scope

logger = logging.getLogger(__name__)

POOL_TIMEOUT_SECONDS = 5.0
AUTO_DECIDER = "policy_gate"
WEBHOOK_SOURCES: frozenset[TicketSource] = frozenset({"n8n", "test_form"})
SENDABLE_SOURCES: frozenset[TicketSource] = frozenset({"n8n"})
DEMO_REPLY_NOT_SENT = "not emailed: the API runs in demo mode (DEMO_MODE), which sends no replies"
ONE_HOUR = timedelta(hours=1)
ONE_DAY = timedelta(days=1)


class TicketNotFound(LookupError):
    pass


class TicketNotAwaitingApproval(RuntimeError):
    def __init__(self, status: str, message: str | None = None) -> None:
        super().__init__(message or f"ticket is {status}, not awaiting approval")
        self.status = status


class TicketStateError(RuntimeError):
    pass


class ReprocessNotAllowed(RuntimeError):
    pass


class DocumentFieldsUnconfirmed(RuntimeError):
    def __init__(self, fields: list[document_repository.UnconfirmedField]) -> None:
        super().__init__("confirm or correct every unsure document field before approving")
        self.fields = fields


class FormTurnedOff(RuntimeError):
    pass


class FormSpendCapReached(RuntimeError):
    def __init__(self, retry_after_s: int) -> None:
        super().__init__(f"the test form's limit is reached; retry in {retry_after_s} s")
        self.retry_after_s = retry_after_s


@dataclass(frozen=True)
class FormSpendCaps:
    per_hour: int
    per_day: int

    @classmethod
    def from_settings(cls, settings: Settings) -> "FormSpendCaps":
        return cls(per_hour=settings.test_form_max_per_hour, per_day=settings.test_form_max_per_day)

    @property
    def turned_off(self) -> bool:
        return self.per_hour == 0 or self.per_day == 0


async def create_ticket(
    pool: AsyncConnectionPool, new: NewTicket, documents: Sequence[NewDocument] = ()
) -> CreateTicketResult:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
        inserted = await repository.insert_ticket(conn, new)
        if inserted is not None:
            await store_documents(conn, inserted.id, documents)
            return CreateTicketResult(ticket=inserted, created=True)
        existing = await repository.get_ticket_by_message_id(conn, new.message_id)
    if existing is None:
        raise RuntimeError("a ticket with this message_id vanished between two statements")
    return CreateTicketResult(ticket=existing, created=False)


async def create_capped_ticket(
    pool: AsyncConnectionPool,
    new: NewTicket,
    caps: FormSpendCaps,
    documents: Sequence[NewDocument] = (),
) -> CreateTicketResult:
    if caps.turned_off:
        raise FormTurnedOff
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
        await repository.lock_capped_intake(conn)
        existing = await repository.get_ticket_by_message_id(conn, new.message_id)
        if existing is not None:
            return CreateTicketResult(ticket=existing, created=False)
        check_spend_caps(await repository.form_usage(conn), caps)
        inserted = await repository.insert_ticket(conn, new)
        if inserted is not None:
            await store_documents(conn, inserted.id, documents)
            await repository.record_form_run(conn, inserted.id)
            return CreateTicketResult(ticket=inserted, created=True)
        existing = await repository.get_ticket_by_message_id(conn, new.message_id)
    if existing is None:
        raise RuntimeError("a ticket with this message_id vanished between two statements")
    return CreateTicketResult(ticket=existing, created=False)


async def store_documents(
    conn: AsyncConnection, ticket_id: UUID, documents: Sequence[NewDocument]
) -> None:
    if not documents:
        return
    await document_repository.insert_documents(conn, ticket_id, documents)
    await document_repository.delete_stale_bytes(conn, BYTES_RETENTION)


async def sweep_document_bytes(pool: AsyncConnectionPool, wait_seconds: float) -> int:
    async with pool.connection(timeout=wait_seconds) as conn:
        return await document_repository.delete_stale_bytes(conn, BYTES_RETENTION)


def check_spend_caps(usage: FormUsage, caps: FormSpendCaps) -> None:
    waits: list[int] = []
    if usage.last_hour >= caps.per_hour:
        waits.append(seconds_until_free(usage.oldest_last_hour, ONE_HOUR, usage.now))
    if usage.last_day >= caps.per_day:
        waits.append(seconds_until_free(usage.oldest_last_day, ONE_DAY, usage.now))
    if waits:
        raise FormSpendCapReached(max(waits))


def seconds_until_free(oldest: datetime | None, window: timedelta, now: datetime) -> int:
    if oldest is None:
        return int(window.total_seconds())
    return max(1, math.ceil((oldest + window - now).total_seconds()))


async def process_ticket(
    pool: AsyncConnectionPool, agent: TicketAgent, ticket_id: UUID, *, demo_mode: bool
) -> Ticket:
    claimed: Ticket | None = None
    try:
        async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            claimed = await repository.claim_for_processing(conn, ticket_id)
            if claimed is None:
                return await _require_ticket(conn, ticket_id)
            attachments = await document_repository.count_for_ticket(conn, ticket_id)
        ticket = ticket_input(claimed, has_documents=attachments > 0)
        return await _run_agent(pool, agent, claimed, ticket, demo_mode=demo_mode)
    except asyncio.CancelledError:
        if claimed is not None:
            await asyncio.shield(_release(pool, ticket_id))
        raise


async def _run_agent(
    pool: AsyncConnectionPool,
    agent: TicketAgent,
    claimed: Ticket,
    ticket: TicketInput,
    *,
    demo_mode: bool,
) -> Ticket:
    run = await recording.start_processing_run(pool, claimed.id)
    try:
        return await _run_traced_agent(pool, agent, claimed, ticket, run, demo_mode=demo_mode)
    finally:
        if not run.persisted:
            await asyncio.shield(recording.save_run(pool, run))


async def _run_traced_agent(
    pool: AsyncConnectionPool,
    agent: TicketAgent,
    claimed: Ticket,
    ticket: TicketInput,
    run: RunTrace,
    *,
    demo_mode: bool,
) -> Ticket:
    ticket_id = claimed.id
    try:
        with ticket_scope(str(ticket_id)), run_scope(run):
            outcome = await agent.start(ticket)
            run.stop_clock()
    except AgentNodeError as error:
        return await _commit_with_run(
            pool, ticket_id, run, _marks_failed(ticket_id, error.safe_message, error.failure_reason)
        )
    except Exception as error:
        logger.error(
            "Agent run for ticket %s failed outside a node: %s", ticket_id, type(error).__name__
        )
        message = f"agent run failed ({type(error).__name__})"
        return await _commit_with_run(pool, ticket_id, run, _marks_failed(ticket_id, message))

    columns = outcome_columns(outcome, claimed.source, demo_mode=demo_mode)
    run.finish(outcome.status)
    return await _commit_with_run(pool, ticket_id, run, _updates(ticket_id, columns))


TicketChange = Callable[[AsyncConnection], Awaitable[None]]


def _updates(ticket_id: UUID, columns: dict[str, Any]) -> TicketChange:
    async def change(conn: AsyncConnection) -> None:
        await repository.update_ticket(conn, ticket_id, columns)

    return change


def _marks_failed(
    ticket_id: UUID, message: str, failure_reason: FailureReason | None = None
) -> TicketChange:
    async def change(conn: AsyncConnection) -> None:
        await repository.mark_failed(conn, ticket_id, message, failure_reason)

    return change


async def _commit_with_run(
    pool: AsyncConnectionPool, ticket_id: UUID, run: RunTrace, change: TicketChange
) -> Ticket:
    try:
        return await asyncio.shield(_commit(pool, ticket_id, run, change))
    except asyncio.CancelledError:
        raise
    except BaseException as error:
        run.persisted = False
        if run.status != "failed":
            run.fail(error)
        raise


async def _commit(
    pool: AsyncConnectionPool, ticket_id: UUID, run: RunTrace, change: TicketChange
) -> Ticket:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
        await change(conn)
        await recording.save_run_within(conn, run)
        return await _require_ticket(conn, ticket_id)


async def unprocessed_webhook_tickets(
    pool: AsyncConnectionPool,
    *,
    include_failed: bool = False,
    wait_seconds: float = POOL_TIMEOUT_SECONDS,
) -> list[UUID]:
    statuses = ["received", "failed"] if include_failed else ["received"]
    async with pool.connection(timeout=wait_seconds) as conn:
        return await repository.ticket_ids_to_process(conn, sorted(WEBHOOK_SOURCES), statuses)


async def decide_ticket(
    pool: AsyncConnectionPool,
    agent: TicketAgent,
    ticket_id: UUID,
    decision: HumanDecision,
    *,
    decided_by: str,
    demo_mode: bool,
) -> Ticket:
    runs: list[RunTrace] = []
    try:
        return await _decide(
            pool, agent, ticket_id, decision, runs, decided_by=decided_by, demo_mode=demo_mode
        )
    except (TicketNotAwaitingApproval, DocumentFieldsUnconfirmed):
        raise
    except BaseException as error:
        for run in runs:
            run.persisted = False
            if run.status not in ("failed", "cancelled"):
                run.fail(error)
        raise
    finally:
        for run in runs:
            if run.steps and not run.persisted:
                await asyncio.shield(recording.save_run(pool, run))


async def _decide(
    pool: AsyncConnectionPool,
    agent: TicketAgent,
    ticket_id: UUID,
    decision: HumanDecision,
    runs: list[RunTrace],
    *,
    decided_by: str,
    demo_mode: bool,
) -> Ticket:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
        locked = await repository.lock_status(conn, ticket_id)
        if locked is None:
            raise TicketNotFound(str(ticket_id))
        status, source = locked
        if status != "awaiting_approval":
            raise TicketNotAwaitingApproval(status)
        if decision.action != "reject":
            unconfirmed = await document_repository.unconfirmed_used_fields(conn, ticket_id)
            if unconfirmed:
                raise DocumentFieldsUnconfirmed(unconfirmed)
        try:
            with run_scope(_new_run(runs, ticket_id)) as run:
                outcome = await agent.resume(str(ticket_id), decision, decided_by)
                run.stop_clock()
            repaired = False
        except NotAwaitingApproval:
            with run_scope(_new_run(runs, ticket_id)) as run:
                outcome = await _finished_outcome(agent, ticket_id)
                run.stop_clock()
            repaired = True
        await repository.update_ticket(
            conn, ticket_id, decision_columns(outcome, source, demo_mode=demo_mode)
        )
        if repaired:
            logger.warning("Ticket %s: row repaired from its finished agent run", ticket_id)
        run.finish(outcome.status)
        if run.steps:
            await recording.save_run_within(conn, run)
        ticket = await _require_ticket(conn, ticket_id)
    if repaired:
        raise TicketNotAwaitingApproval(
            outcome.status, f"ticket was already decided ({outcome.status})"
        )
    return ticket


def _new_run(runs: list[RunTrace], ticket_id: UUID) -> RunTrace:
    run = RunTrace(ticket_id=ticket_id, kind="resume")
    runs.append(run)
    return run


async def mark_for_reprocessing(
    pool: AsyncConnectionPool, ticket_id: UUID, *, requested_by: str, caps: FormSpendCaps
) -> Ticket:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
        locked = await repository.lock_status(conn, ticket_id)
        if locked is None:
            raise TicketNotFound(str(ticket_id))
        status, source = locked
        if status != "failed":
            raise ReprocessNotAllowed(
                f"only a failed ticket can be reprocessed (ticket is {status})"
            )
        if source not in WEBHOOK_SOURCES:
            raise ReprocessNotAllowed(
                f"only tickets from the webhook can be reprocessed (source is {source})"
            )
        if source == "test_form":
            await start_capped_run(conn, ticket_id, caps)
        await repository.mark_for_reprocessing(conn, ticket_id, requested_by)
        return await _require_ticket(conn, ticket_id)


async def start_capped_run(conn: AsyncConnection, ticket_id: UUID, caps: FormSpendCaps) -> None:
    if caps.turned_off:
        raise FormTurnedOff
    await repository.lock_capped_intake(conn)
    check_spend_caps(await repository.form_usage(conn), caps)
    await repository.record_form_run(conn, ticket_id)


async def _finished_outcome(agent: TicketAgent, ticket_id: UUID) -> AgentOutcome:
    try:
        outcome = await agent.finish(str(ticket_id))
    except RuntimeError as error:
        raise TicketStateError(f"ticket {ticket_id} has no paused or finished run") from error
    if outcome.status == "awaiting_approval" or outcome.state.get("human_decision") is None:
        raise TicketStateError(f"ticket {ticket_id} has no recorded decision")
    return outcome


def decision_columns(
    outcome: AgentOutcome, source: TicketSource, *, demo_mode: bool
) -> dict[str, Any]:
    decision = outcome.state.get("human_decision")
    if decision is None:
        raise TicketStateError("the finished run has no human decision")
    final_reply = outcome.state.get("final_reply")
    return {
        "status": outcome.status,
        "final_reply": final_reply,
        **delivery_columns(outcome.status, source, final_reply, demo_mode=demo_mode),
        "decision_action": decision["action"],
        "decided_by": decision["decided_by"],
        "decided_at": datetime.fromisoformat(decision["decided_at"]),
        "decision_note": decision["note"],
    }


async def get_ticket(pool: AsyncConnectionPool, ticket_id: UUID, embedding_model: str) -> Ticket:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
        ticket = await _require_ticket(conn, ticket_id)
        usage = await repository.llm_usage(conn, ticket_id)
        documents = await document_repository.ticket_documents(conn, ticket_id)
        history = await document_repository.ticket_history(conn, ticket_id)
        ticket = ticket.model_copy(
            update={"llm_usage": usage, "documents": documents, "history": history}
        )
        if not ticket.citations:
            return ticket
        current = await repository.current_chunk_hashes(
            conn, [citation.chunk_id for citation in ticket.citations], embedding_model
        )
    citations = [
        citation.model_copy(
            update={
                "is_current": current[citation.chunk_id] == citation.content_hash
                if citation.chunk_id in current
                else None
            }
        )
        for citation in ticket.citations
    ]
    return ticket.model_copy(update={"citations": citations})


async def ticket_counts(pool: AsyncConnectionPool, stuck_after_minutes: int) -> TicketCounts:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
        rows = await repository.count_by_status(conn, stuck_after_minutes)
    by_status: dict[TicketStatus, int] = dict.fromkeys(get_args(TicketStatus), 0)
    for row in rows:
        by_status[row.status] = row.tickets
    return TicketCounts(
        total=sum(by_status.values()),
        by_status=by_status,
        replies_failed=sum(row.replies_failed for row in rows),
        replies_stuck=sum(row.replies_stuck for row in rows),
    )


async def list_tickets(
    pool: AsyncConnectionPool,
    filters: TicketFilters,
    limit: int,
    cursor: str | None,
    order: TicketOrder = "newest",
) -> TicketPage:
    after = repository.decode_cursor(cursor, order) if cursor else None
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
        items, next_cursor = await repository.list_tickets(conn, filters, limit, after, order)
    return TicketPage(items=items, next_cursor=next_cursor)


def ticket_input(ticket: Ticket, *, has_documents: bool = False) -> TicketInput:
    return TicketInput(
        ticket_id=str(ticket.id),
        customer_email=ticket.customer_email,
        customer_name=ticket.customer_name,
        subject=ticket.subject,
        body=ticket.body,
        received_at=ticket.received_at.isoformat(),
        has_documents=has_documents,
    )


def delivery_columns(
    status: str, source: TicketSource, final_reply: str | None, *, demo_mode: bool
) -> dict[str, Any]:
    approved = status in ("auto_approved", "approved") and bool(final_reply)
    if not approved or source not in SENDABLE_SOURCES:
        return {"reply_status": "none", "reply_error": None}
    if demo_mode:
        return {"reply_status": "none", "reply_error": DEMO_REPLY_NOT_SENT}
    return {"reply_status": "pending", "reply_error": None}


def outcome_columns(
    outcome: AgentOutcome, source: TicketSource, *, demo_mode: bool
) -> dict[str, Any]:
    state = outcome.state
    columns: dict[str, Any] = {
        "status": outcome.status,
        "category": state.get("category"),
        "confidence": state.get("confidence"),
        "intent": state.get("intent"),
        "order_number": state.get("order_number"),
        "order_snapshot": state.get("order"),
        "citations": state.get("citations", []),
        "tool_calls": state.get("tool_calls", []),
        "decision_summary": state.get("decision_summary"),
        "draft_reply": state.get("draft_reply"),
        "approval_required": state.get("approval_required"),
        "approval_reasons": state.get("approval_reasons", []),
        "final_reply": None,
        "reply_status": "none",
        "reply_error": None,
    }
    if outcome.status == "auto_approved":
        final_reply = state.get("final_reply")
        columns |= {
            "final_reply": final_reply,
            **delivery_columns(outcome.status, source, final_reply, demo_mode=demo_mode),
            "decision_action": "auto",
            "decided_by": AUTO_DECIDER,
            "decided_at": datetime.now(UTC),
        }
    return columns


async def _require_ticket(conn: AsyncConnection, ticket_id: UUID) -> Ticket:
    ticket = await repository.get_ticket(conn, ticket_id)
    if ticket is None:
        raise TicketNotFound(str(ticket_id))
    return ticket


async def _release(pool: AsyncConnectionPool, ticket_id: UUID) -> None:
    try:
        async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            await repository.release_claim(conn, ticket_id)
    except Exception as error:
        logger.error("Could not release interrupted ticket %s: %s", ticket_id, type(error).__name__)

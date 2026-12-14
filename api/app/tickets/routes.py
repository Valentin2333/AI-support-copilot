import logging
from typing import Annotated, Any
from uuid import UUID

import psycopg
from fastapi import APIRouter, HTTPException, Query, Request, status
from psycopg_pool import AsyncConnectionPool, PoolTimeout

from app.agent.graph import AgentNodeError, TicketAgent
from app.agent.schemas import Category, HumanDecision
from app.auth.dashboard import DASHBOARD_ACCESS, DASHBOARD_RESPONSES, Actor
from app.config import Settings
from app.documents import service as documents
from app.documents.models import ConfirmResult, FieldConfirmation
from app.intake.routes import FORM_LIMIT_REACHED, FORM_TURNED_OFF, spend_cap_refusal
from app.intake.runner import IntakeRunner
from app.llm.daily_budget import DailyBudgetError
from app.llm.embeddings import active_embedding_model
from app.outbox import service as outbox
from app.tickets import service
from app.tickets.models import (
    Ticket,
    TicketCounts,
    TicketFilters,
    TicketOrder,
    TicketPage,
    TicketStatus,
)
from app.tickets.repository import InvalidCursor
from app.trace import service as trace
from app.trace.models import TicketTrace

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/tickets",
    tags=["tickets"],
    dependencies=[DASHBOARD_ACCESS],
    responses=DASHBOARD_RESPONSES,
)

DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 100

Responses = dict[int | str, dict[str, Any]]
_UNAVAILABLE: Responses = {
    status.HTTP_503_SERVICE_UNAVAILABLE: {"description": "Database unavailable"}
}
_NOT_FOUND: Responses = {status.HTTP_404_NOT_FOUND: {"description": "No ticket with this id"}}
_CONFLICT: Responses = {
    status.HTTP_409_CONFLICT: {
        "description": "Not awaiting approval (detail is a string), or, for approve and edit, "
        "a used document field is unsure and unconfirmed: detail is "
        '`{"code": "document_fields_unconfirmed", "message": ..., "fields": '
        '[{"document_id": ..., "name": ...}]}`'
    }
}
_CONFIRM_ERRORS: Responses = {
    status.HTTP_404_NOT_FOUND: {
        "description": "detail.code ticket_not_found, document_not_found or field_not_found"
    },
    status.HTTP_409_CONFLICT: {
        "description": "detail.code ticket_not_awaiting_approval, ticket_processing, "
        "field_changed (a value in `expected` is no longer current; nothing was saved) or "
        "llm_budget_reached (a reprocess is needed and the daily budget is used up; nothing "
        "was saved)"
    },
    status.HTTP_422_UNPROCESSABLE_CONTENT: {
        "description": "detail.code invalid_value with detail.field, or a malformed body"
    },
    status.HTTP_429_TOO_MANY_REQUESTS: {
        "description": "detail.code test_form_limit_reached: the reprocess would pass the "
        "test form's spend caps (Retry-After says when); nothing was saved"
    },
    status.HTTP_503_SERVICE_UNAVAILABLE: {
        "description": "detail.code test_form_turned_off (nothing was saved), or the "
        "database is unavailable, the API is shutting down, or the daily budget could not "
        "be checked"
    },
}
_CONFIRM_STATUS: dict[documents.RefusalCode, int] = {
    "ticket_not_found": status.HTTP_404_NOT_FOUND,
    "document_not_found": status.HTTP_404_NOT_FOUND,
    "field_not_found": status.HTTP_404_NOT_FOUND,
    "invalid_value": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "field_changed": status.HTTP_409_CONFLICT,
    "ticket_not_awaiting_approval": status.HTTP_409_CONFLICT,
    "ticket_processing": status.HTTP_409_CONFLICT,
    "llm_budget_reached": status.HTTP_409_CONFLICT,
}
_REPROCESS_ERRORS: Responses = {
    status.HTTP_409_CONFLICT: {"description": "Not failed, or not from the webhook"},
    status.HTTP_429_TOO_MANY_REQUESTS: {"description": "Test form: a spend cap is reached"},
    status.HTTP_503_SERVICE_UNAVAILABLE: {
        "description": "Database unavailable, the API is shutting down, or the test form is "
        "turned off"
    },
}
_RETRY_CONFLICT: Responses = {
    status.HTTP_409_CONFLICT: {"description": "The reply is not failed or stuck, or demo mode"}
}


@router.get(
    "",
    description=(
        "Tickets, newest (or oldest) first. Follow `next_cursor` for the next page, with\n"
        "the same filters and order."
    ),
    responses=_UNAVAILABLE,
)
async def list_tickets(
    request: Request,
    statuses: Annotated[
        list[TicketStatus] | None,
        Query(alias="status", description="Repeat for several: status=received&status=failed"),
    ] = None,
    category: Category | None = None,
    approval_required: bool | None = None,
    q: Annotated[
        str | None, Query(max_length=200, description="Text in the subject or customer email")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
    order: Annotated[TicketOrder, Query(description="By received_at")] = "newest",
) -> TicketPage:
    filters = TicketFilters(
        statuses=tuple(dict.fromkeys(statuses or [])),
        category=category,
        approval_required=approval_required,
        text=q.strip() if q and q.strip() else None,
    )
    try:
        return await service.list_tickets(pool_of(request), filters, limit, cursor, order)
    except InvalidCursor as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="invalid cursor"
        ) from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error


@router.get(
    "/summary",
    description=("Tickets per status and replies that need a person, for the navigation badges."),
    responses=_UNAVAILABLE,
)
async def ticket_counts(request: Request) -> TicketCounts:
    try:
        return await service.ticket_counts(pool_of(request), outbox.STUCK_AFTER_MINUTES)
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error


@router.get(
    "/{ticket_id}",
    description=("One ticket with its order snapshot, cited policy text, tool calls and decision."),
    responses=_NOT_FOUND | _UNAVAILABLE,
)
async def get_ticket(request: Request, ticket_id: UUID) -> Ticket:
    settings: Settings = request.app.state.settings
    try:
        return await service.get_ticket(
            pool_of(request), ticket_id, active_embedding_model(settings)
        )
    except service.TicketNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="ticket not found") from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error


@router.get(
    "/{ticket_id}/trace",
    description=(
        "How the agent worked on one ticket: its runs (processing, reprocessing and the run\n"
        "after a human decision), each run's steps with start time, duration and outcome, and\n"
        "under each step its LLM attempts and tool calls, plus totals. Holds no prompt, reply\n"
        "or customer text. Tickets processed before step timings existed have\n"
        "`timings_available` false and only their untraced calls, grouped by purpose."
    ),
    responses=_NOT_FOUND | _UNAVAILABLE,
)
async def get_trace(request: Request, ticket_id: UUID) -> TicketTrace:
    try:
        return await trace.get_trace(pool_of(request), ticket_id)
    except trace.TraceTicketNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="ticket not found") from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error


@router.post(
    "/{ticket_id}/decision",
    description=(
        "Approve, edit or reject the draft of a ticket that waits for approval. The\n"
        "operator in X-Copilot-Actor is stored as `decided_by`."
    ),
    responses=_NOT_FOUND | _CONFLICT | _UNAVAILABLE,
)
async def decide(
    request: Request, ticket_id: UUID, decision: HumanDecision, actor: Actor
) -> Ticket:
    agent: TicketAgent = request.app.state.agent
    settings: Settings = request.app.state.settings
    try:
        return await service.decide_ticket(
            pool_of(request),
            agent,
            ticket_id,
            decision,
            decided_by=actor,
            demo_mode=settings.demo_mode,
        )
    except service.TicketNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="ticket not found") from error
    except service.TicketNotAwaitingApproval as error:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(error)) from error
    except service.DocumentFieldsUnconfirmed as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={
                "code": "document_fields_unconfirmed",
                "message": str(error),
                "fields": [
                    {"document_id": str(field.document_id), "name": field.name}
                    for field in error.fields
                ],
            },
        ) from error
    except (AgentNodeError, service.TicketStateError) as error:
        logger.warning("Decision on ticket %s failed: %s", ticket_id, type(error).__name__)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="the decision could not be applied"
        ) from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error


@router.post(
    "/{ticket_id}/reply/retry",
    description=(
        "Queue a failed reply, or one stuck in 'sending' for 15 minutes, for sending again.\n"
        "The operator in X-Copilot-Actor is stored as `reply_retried_by`.\n"
        "\n"
        "A reply stuck in 'sending' may already have reached the customer (the sender can\n"
        "crash after sending and before reporting), so a retry can deliver it twice.\n"
        "With DEMO_MODE on, always 409: the demo never emails anyone."
    ),
    responses=_NOT_FOUND | _RETRY_CONFLICT | _UNAVAILABLE,
)
async def retry_reply(request: Request, ticket_id: UUID, actor: Actor) -> Ticket:
    settings: Settings = request.app.state.settings
    pool = pool_of(request)
    try:
        await outbox.retry_reply(pool, ticket_id, retried_by=actor, demo_mode=settings.demo_mode)
        return await service.get_ticket(pool, ticket_id, active_embedding_model(settings))
    except (outbox.ReplyNotFound, service.TicketNotFound) as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="ticket not found") from error
    except outbox.RetryNotAllowed as error:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(error)) from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error


@router.post(
    "/{ticket_id}/reprocess",
    description=(
        "Run the agent again on a failed ticket that came in through the webhook (n8n or\n"
        "the test form), for example after a model provider outage. It runs in the background,\n"
        "like a new email, with the API's model (a real one costs money); the ticket returned\n"
        "is still 'failed'. The operator in X-Copilot-Actor is stored as `reprocessed_by`.\n"
        "\n"
        "A test-form ticket's run counts against the test form's caps (429 or 503 like the\n"
        "test form). While the API shuts down, the answer is 503 and nothing is recorded."
    ),
    status_code=status.HTTP_202_ACCEPTED,
    responses=_NOT_FOUND | _REPROCESS_ERRORS,
)
async def reprocess(request: Request, ticket_id: UUID, actor: Actor) -> Ticket:
    runner: IntakeRunner = request.app.state.intake
    if runner.is_closing:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="the API is shutting down; try again"
        )
    caps = service.FormSpendCaps.from_settings(request.app.state.settings)
    try:
        ticket = await service.mark_for_reprocessing(
            pool_of(request), ticket_id, requested_by=actor, caps=caps
        )
    except service.TicketNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="ticket not found") from error
    except service.ReprocessNotAllowed as error:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(error)) from error
    except (service.FormTurnedOff, service.FormSpendCapReached) as error:
        raise spend_cap_refusal(error) from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error
    runner.schedule(ticket.id)
    return ticket


@router.post(
    "/{ticket_id}/documents/{document_id}/confirm",
    description=(
        "Confirm or correct fields of one attachment of a ticket that awaits approval.\n"
        "Sending the value as read confirms it; another value corrects it (checked against\n"
        "the field's format). The operator in X-Copilot-Actor is recorded with each field\n"
        "and in the ticket's history.\n"
        "\n"
        "A correction, or confirming an unsure order number when the email stated none,\n"
        "sends the ticket back to the agent once (`reprocessing` true; the ticket is\n"
        "'received' until the run starts, and `reprocessed_by` is set). That run uses the\n"
        "API's model (a real one costs money); if the daily LLM budget is used up, the\n"
        "answer is 409 llm_budget_reached and nothing is saved. For test-form and demo\n"
        "tickets, and for every ticket in DEMO_MODE, that run also counts against the test\n"
        "form's spend caps (429 test_form_limit_reached or 503 test_form_turned_off; nothing\n"
        "is saved). Send `expected` (the values the page showed) to get 409 field_changed,\n"
        "with nothing saved, if someone changed a field meanwhile. Errors carry\n"
        "`detail.code`."
    ),
    responses=_CONFIRM_ERRORS,
)
async def confirm_document_fields(
    request: Request,
    ticket_id: UUID,
    document_id: UUID,
    confirmation: FieldConfirmation,
    actor: Actor,
) -> ConfirmResult:
    runner: IntakeRunner = request.app.state.intake
    if runner.is_closing:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="the API is shutting down; try again"
        )
    settings: Settings = request.app.state.settings
    try:
        outcome = await documents.confirm_fields(
            pool_of(request),
            settings,
            ticket_id,
            document_id,
            confirmation.fields,
            actor=actor,
            expected=confirmation.expected,
        )
    except documents.ConfirmRefused as error:
        raise HTTPException(
            _CONFIRM_STATUS[error.code],
            detail={"code": error.code, "message": error.message, "field": error.field},
        ) from error
    except (service.FormTurnedOff, service.FormSpendCapReached) as error:
        raise confirm_cap_refusal(error) from error
    except DailyBudgetError as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="the daily LLM budget could not be checked"
        ) from error
    except (PoolTimeout, psycopg.Error) as error:
        raise database_unavailable(error) from error
    if outcome.reprocessing:
        runner.schedule(ticket_id)
    return ConfirmResult(document=outcome.document, reprocessing=outcome.reprocessing)


def confirm_cap_refusal(
    error: service.FormTurnedOff | service.FormSpendCapReached,
) -> HTTPException:
    if isinstance(error, service.FormTurnedOff):
        return HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "test_form_turned_off", "message": FORM_TURNED_OFF, "field": None},
        )
    logger.warning("Document confirmation refused: the test form's spend cap is reached")
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        detail={"code": "test_form_limit_reached", "message": FORM_LIMIT_REACHED, "field": None},
        headers={"Retry-After": str(error.retry_after_s)},
    )


def pool_of(request: Request) -> AsyncConnectionPool:
    pool: AsyncConnectionPool = request.app.state.pool
    return pool


def database_unavailable(error: Exception) -> HTTPException:
    logger.warning("Ticket request failed on the database: %s", type(error).__name__)
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="tickets are unavailable: database error",
    )

import logging
from collections.abc import Awaitable
from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from psycopg_pool import AsyncConnectionPool, PoolTimeout

from app.config import Settings
from app.intake.models import EmailWebhook, FormEmail, IncomingEmail, IntakeResult
from app.intake.runner import IntakeRunner
from app.intake.signing import SIGNED_RESPONSES, signed_endpoint_docs, signed_json
from app.tickets import service
from app.tickets.models import CreateTicketResult

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/webhooks", tags=["intake"])

FORM_TURNED_OFF = "the test form is turned off"
FORM_LIMIT_REACHED = "the test form's limit is reached; try again later"
DEMO_UPLOAD_REFUSED = (
    "file uploads are turned off in the public demo (DEMO_MODE): attach a built-in sample "
    "with sample_id instead"
)

_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_200_OK: {"description": "Duplicate message_id", "model": IntakeResult},
    **SIGNED_RESPONSES,
}
_FORM_RESPONSES: dict[int | str, dict[str, Any]] = {
    **_RESPONSES,
    status.HTTP_429_TOO_MANY_REQUESTS: {
        "description": "The hourly or daily cap is reached (see Retry-After)"
    },
    status.HTTP_503_SERVICE_UNAVAILABLE: {
        "description": "Signing not configured, the test form is turned off (a cap of 0), "
        "or the database is unavailable"
    },
}


@router.post(
    "/email",
    description=(
        "Store a customer email from n8n as a ticket (202) and process it in the background.\n"
        "A duplicate message_id returns the existing ticket (200, created=false).\n"
        "Attachments (`attachments`) are stored with the ticket and read by the agent; with\n"
        "DEMO_MODE on, only built-in samples (`sample_id`) are accepted (422 otherwise)."
    ),
    status_code=status.HTTP_202_ACCEPTED,
    responses=_RESPONSES,
    openapi_extra=signed_endpoint_docs(EmailWebhook),
)
async def receive_email(
    request: Request,
    response: Response,
    email: Annotated[EmailWebhook, Depends(signed_json(EmailWebhook, "webhook"))],
) -> IntakeResult:
    refuse_uploads_in_demo(request.app.state.settings, email)
    pool: AsyncConnectionPool = request.app.state.pool
    documents = email.new_documents()
    result = await store(service.create_ticket(pool, email.to_new_ticket("n8n"), documents))
    return accept(request, response, result)


@router.post(
    "/test-form",
    description=(
        "Store an email from the dashboard's test form, within its spend caps. Its reply\n"
        "is shown in the dashboard only, never emailed. With DEMO_MODE on, attachments must\n"
        "be built-in samples (`sample_id`); a `data_base64` upload gets 422."
    ),
    status_code=status.HTTP_202_ACCEPTED,
    responses=_FORM_RESPONSES,
    openapi_extra=signed_endpoint_docs(FormEmail),
)
async def receive_test_form(
    request: Request,
    response: Response,
    email: Annotated[FormEmail, Depends(signed_json(FormEmail, "test_form"))],
) -> IntakeResult:
    refuse_uploads_in_demo(request.app.state.settings, email)
    pool: AsyncConnectionPool = request.app.state.pool
    caps = service.FormSpendCaps.from_settings(request.app.state.settings)
    documents = email.new_documents()
    try:
        created = service.create_capped_ticket(
            pool, email.to_new_ticket("test_form"), caps, documents
        )
        result = await store(created)
    except (service.FormTurnedOff, service.FormSpendCapReached) as error:
        raise spend_cap_refusal(error) from error
    return accept(request, response, result)


def refuse_uploads_in_demo(settings: Settings, email: IncomingEmail) -> None:
    if not settings.demo_mode or not email.uploads_files:
        return
    raise RequestValidationError(
        [
            {
                "loc": ("body", "attachments", index, "data_base64"),
                "msg": DEMO_UPLOAD_REFUSED,
                "type": "demo_mode_upload",
            }
            for index, attachment in enumerate(email.attachments)
            if attachment.data_base64 is not None
        ]
    )


async def store(creating: Awaitable[CreateTicketResult]) -> CreateTicketResult:
    try:
        return await creating
    except psycopg.DataError as error:
        logger.warning("Email intake refused by the database: %s", type(error).__name__)
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="the email cannot be stored"
        ) from error
    except (PoolTimeout, psycopg.Error) as error:
        logger.warning("Email intake failed on the database: %s", type(error).__name__)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="intake is unavailable: database error"
        ) from error


def accept(request: Request, response: Response, result: CreateTicketResult) -> IntakeResult:
    ticket = result.ticket
    if result.created or ticket.status == "received":
        runner: IntakeRunner = request.app.state.intake
        runner.schedule(ticket.id)
    if not result.created:
        response.status_code = status.HTTP_200_OK
    return IntakeResult(ticket_id=ticket.id, created=result.created, status=ticket.status)


def spend_cap_refusal(error: service.FormTurnedOff | service.FormSpendCapReached) -> HTTPException:
    if isinstance(error, service.FormTurnedOff):
        return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=FORM_TURNED_OFF)
    logger.warning("Test form refused: its spend cap is reached")
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        detail=FORM_LIMIT_REACHED,
        headers={"Retry-After": str(error.retry_after_s)},
    )

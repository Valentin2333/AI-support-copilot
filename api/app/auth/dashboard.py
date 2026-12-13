import hashlib
import hmac
import logging
import re
import unicodedata
from typing import Annotated, Any
from urllib.parse import unquote

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.agent.safety import normalize_for_matching
from app.config import Settings
from app.intake.signing import (
    MIN_SECRET_CHARS,
    SECRET_VARIABLES,
    RejectionLog,
    configured_secret,
    route_template,
)
from app.tickets.service import AUTO_DECIDER

logger = logging.getLogger(__name__)

TOKEN_VARIABLE = "DASHBOARD_API_TOKEN"  # noqa: S105
NOT_CONFIGURED = "dashboard access is not configured"
UNAUTHORIZED = "invalid or missing dashboard token"

ACTOR_HEADER = "X-Copilot-Actor"
MAX_ACTOR_CHARS = 80
MAX_RAW_ACTOR_CHARS = MAX_ACTOR_CHARS * 12
RESERVED_ACTORS = frozenset({AUTO_DECIDER, "policy gate", "staff", "auto", "system"})

rejections = RejectionLog(reason="invalid dashboard token", log=logger)

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="DashboardToken",
    description=f"The {TOKEN_VARIABLE}, sent by the dashboard's server only.",
)


def dashboard_token(settings: Settings) -> bytes | None:
    configured = settings.dashboard_api_token
    if configured is None:
        return None
    token = configured.get_secret_value()
    if len(token) < MIN_SECRET_CHARS:
        return None
    if token in (configured_secret(settings, key) for key in SECRET_VARIABLES):
        return None
    return token.encode()


def token_matches(expected: bytes, presented: str) -> bool:
    expected_digest = hashlib.sha256(expected).digest()
    presented_digest = hashlib.sha256(presented.encode()).digest()
    return hmac.compare_digest(expected_digest, presented_digest)


async def require_dashboard_token(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> None:
    settings: Settings = request.app.state.settings
    expected = dashboard_token(settings)
    if expected is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    if credentials is None or not token_matches(expected, credentials.credentials):
        rejections.record(route_template(request))
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail=UNAUTHORIZED,
            headers={"WWW-Authenticate": "Bearer"},
        )


DASHBOARD_ACCESS = Depends(require_dashboard_token)

DASHBOARD_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Missing or wrong dashboard token"},
    status.HTTP_503_SERVICE_UNAVAILABLE: {
        "description": "Dashboard access not configured, or the database is unavailable"
    },
}


class InvalidActor(ValueError):
    pass


def parse_actor(raw: str) -> str:
    if not raw.isascii() or len(raw) > MAX_RAW_ACTOR_CHARS:
        raise InvalidActor(f"must be percent-encoded and at most {MAX_ACTOR_CHARS} characters")
    try:
        decoded = unquote(raw, errors="strict")
    except UnicodeDecodeError as error:
        raise InvalidActor("must be percent-encoded UTF-8") from error
    name = unicodedata.normalize("NFKC", decoded).strip()
    if not 1 <= len(name) <= MAX_ACTOR_CHARS:
        raise InvalidActor(f"must be 1 to {MAX_ACTOR_CHARS} characters")
    if not name.isprintable():
        raise InvalidActor("must not contain control or formatting characters")
    if actor_skeleton(name) in RESERVED_SKELETONS:
        raise InvalidActor("is reserved")
    return name


def actor_skeleton(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", normalize_for_matching(name))


RESERVED_SKELETONS = frozenset(actor_skeleton(name) for name in RESERVED_ACTORS)


async def require_actor(
    raw: Annotated[
        str,
        Header(
            alias=ACTOR_HEADER,
            description="The signed-in operator's display name, percent-encoded UTF-8 "
            "(encodeURIComponent), at most 80 characters once decoded.",
        ),
    ],
) -> str:
    try:
        return parse_actor(raw)
    except InvalidActor as error:
        raise RequestValidationError(
            [
                {
                    "type": "value_error",
                    "loc": ("header", ACTOR_HEADER),
                    "msg": f"{ACTOR_HEADER} {error}",
                }
            ]
        ) from None


Actor = Annotated[str, Depends(require_actor)]

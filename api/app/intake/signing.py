import hashlib
import hmac
import logging
import re
import time
from typing import Any, Literal

from fastapi import HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ValidationError

from app.config import Settings

logger = logging.getLogger(__name__)

TIMESTAMP_HEADER = "X-Copilot-Timestamp"
SIGNATURE_HEADER = "X-Copilot-Signature"
SIGNATURE_VERSION = "v1"
MIN_SECRET_CHARS = 32
SMALL_MAX_BODY_BYTES = 256 * 1024

_TIMESTAMP_SHAPE = re.compile(r"[0-9]{1,12}")
_SIGNATURE_SHAPE = re.compile(r"v1=([0-9a-f]{64})")

SigningKey = Literal["webhook", "outbox", "test_form"]
SECRET_VARIABLES: dict[SigningKey, str] = {
    "webhook": "WEBHOOK_SECRET",
    "outbox": "OUTBOX_SECRET",
    "test_form": "TEST_FORM_SECRET",
}

INVALID_SIGNATURE = "invalid signature"
TOO_LARGE = "request body is too large"


class InvalidSignature(Exception):
    pass


def configured_secret(settings: Settings, key: SigningKey) -> str | None:
    secrets = {
        "webhook": settings.webhook_secret,
        "outbox": settings.outbox_secret,
        "test_form": settings.test_form_secret,
    }
    value = secrets[key]
    return value.get_secret_value() if value is not None else None


def signing_secret(settings: Settings, key: SigningKey) -> bytes | None:
    secret = configured_secret(settings, key)
    if secret is None or len(secret) < MIN_SECRET_CHARS:
        return None
    if key == "test_form" and secret in other_credentials(settings):
        return None
    return secret.encode()


def other_credentials(settings: Settings) -> set[str]:
    token = settings.dashboard_api_token
    values = [
        configured_secret(settings, "webhook"),
        configured_secret(settings, "outbox"),
        token.get_secret_value() if token is not None else None,
    ]
    return {value for value in values if value}


def not_configured_message(key: SigningKey) -> str:
    return f"{key} signing is not configured"


class RejectionLog:
    def __init__(
        self,
        interval_seconds: float = 60.0,
        reason: str = INVALID_SIGNATURE,
        log: logging.Logger = logger,
    ) -> None:
        self.interval_seconds = interval_seconds
        self.reason = reason
        self.log = log
        self._last_logged: float | None = None
        self._not_logged = 0

    def record(self, route: str) -> None:
        now = time.monotonic()
        if self._last_logged is not None and now - self._last_logged < self.interval_seconds:
            self._not_logged += 1
            return
        self.log.warning(
            "Rejected a request to %s: %s (%d more rejected since the last warning)",
            route,
            self.reason,
            self._not_logged,
        )
        self._last_logged = now
        self._not_logged = 0


rejections = RejectionLog()


def signing_string(timestamp: int, method: str, path: str, body: bytes) -> bytes:
    return f"{SIGNATURE_VERSION}:{timestamp}:{method.upper()}:{path}:".encode() + body


def sign(secret: bytes, timestamp: int, method: str, path: str, body: bytes) -> str:
    digest = hmac.new(secret, signing_string(timestamp, method, path, body), hashlib.sha256)
    return f"{SIGNATURE_VERSION}={digest.hexdigest()}"


def signed_headers(
    secret: bytes, method: str, path: str, body: bytes, timestamp: int | None = None
) -> dict[str, str]:
    timestamp = int(time.time()) if timestamp is None else timestamp
    return {
        TIMESTAMP_HEADER: str(timestamp),
        SIGNATURE_HEADER: sign(secret, timestamp, method, path, body),
    }


def verify_signature(
    secret: bytes,
    *,
    timestamp_header: str | None,
    signature_header: str | None,
    method: str,
    path: str,
    body: bytes,
    now: float,
    tolerance_s: int,
) -> None:
    if timestamp_header is None or signature_header is None:
        raise InvalidSignature
    if not _TIMESTAMP_SHAPE.fullmatch(timestamp_header):
        raise InvalidSignature
    match = _SIGNATURE_SHAPE.fullmatch(signature_header)
    if match is None:
        raise InvalidSignature

    timestamp = int(timestamp_header)
    expected = sign(secret, timestamp, method, path, body).removeprefix("v1=")
    signature_ok = hmac.compare_digest(expected.encode(), match.group(1).encode())
    fresh = abs(now - timestamp) <= tolerance_s
    if not (signature_ok and fresh):
        raise InvalidSignature


async def read_capped_body(request: Request, max_bytes: int) -> bytes:
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > max_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail=TOO_LARGE)
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > max_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail=TOO_LARGE)
        chunks.append(chunk)
    return b"".join(chunks)


async def verified_body(request: Request, key: SigningKey) -> bytes:
    settings: Settings = request.app.state.settings
    secret = signing_secret(settings, key)
    if secret is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=not_configured_message(key))

    body = await read_capped_body(request, max_body_bytes(settings, key))
    try:
        verify_signature(
            secret,
            timestamp_header=request.headers.get(TIMESTAMP_HEADER),
            signature_header=request.headers.get(SIGNATURE_HEADER),
            method=request.method,
            path=request.url.path,
            body=body,
            now=time.time(),
            tolerance_s=settings.webhook_tolerance_s,
        )
    except InvalidSignature:
        rejections.record(route_template(request))
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail=INVALID_SIGNATURE) from None
    return body


def max_body_bytes(settings: Settings, key: SigningKey) -> int:
    if key == "outbox" or settings.demo_mode:
        return min(settings.webhook_max_body_bytes, SMALL_MAX_BODY_BYTES)
    return settings.webhook_max_body_bytes


def route_template(request: Request) -> str:
    return str(getattr(request.scope.get("route"), "path_format", "unknown route"))


class SignedJson[ModelT: BaseModel]:
    def __init__(self, model: type[ModelT], key: SigningKey) -> None:
        self.model = model
        self.key = key

    async def __call__(self, request: Request) -> ModelT:
        body = await verified_body(request, self.key)
        try:
            return self.model.model_validate_json(body)
        except ValidationError as error:
            errors = error.errors(include_url=False, include_input=False, include_context=False)
            raise RequestValidationError(
                [{**item, "loc": ("body", *item["loc"])} for item in errors]
            ) from None


def signed_json[ModelT: BaseModel](model: type[ModelT], key: SigningKey) -> SignedJson[ModelT]:
    return SignedJson(model, key)


def signed_endpoint_docs(model: type[BaseModel] | None = None) -> dict[str, Any]:
    header = {"in": "header", "required": True, "schema": {"type": "string"}}
    extra: dict[str, Any] = {
        "parameters": [
            {**header, "name": TIMESTAMP_HEADER, "description": "Unix time in seconds."},
            {**header, "name": SIGNATURE_HEADER, "description": "v1=<hex HMAC-SHA256>."},
        ]
    }
    if model is not None:
        extra["requestBody"] = {
            "required": True,
            "content": {"application/json": {"schema": model.model_json_schema()}},
        }
    return extra


SIGNED_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Missing, invalid or expired signature"},
    status.HTTP_413_CONTENT_TOO_LARGE: {"description": "Body larger than the limit"},
    status.HTTP_503_SERVICE_UNAVAILABLE: {
        "description": "Signing not configured, or the database is unavailable"
    },
}

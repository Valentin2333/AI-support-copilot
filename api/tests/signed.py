import json
from typing import Any

from fastapi.testclient import TestClient
from httpx2 import Response
from pydantic import SecretStr

from app.intake.signing import signed_headers

TEST_KEY = "test-only-webhook-key-0123456789abcdef"
TEST_KEY_BYTES = TEST_KEY.encode()
TEST_WEBHOOK_SECRET = SecretStr(TEST_KEY)
TEST_OUTBOX_KEY = "test-only-outbox-key-0123456789abcdefg"
TEST_OUTBOX_KEY_BYTES = TEST_OUTBOX_KEY.encode()
TEST_OUTBOX_SECRET = SecretStr(TEST_OUTBOX_KEY)
TEST_FORM_KEY = "test-only-test-form-key-0123456789abcdef"
TEST_FORM_KEY_BYTES = TEST_FORM_KEY.encode()
TEST_FORM_SECRET = SecretStr(TEST_FORM_KEY)


def key_for(path: str) -> bytes:
    if path.startswith("/outbox"):
        return TEST_OUTBOX_KEY_BYTES
    if path.startswith("/webhooks/test-form"):
        return TEST_FORM_KEY_BYTES
    return TEST_KEY_BYTES


def signed_post(
    client: TestClient,
    path: str,
    payload: Any,
    *,
    key: bytes | None = None,
    timestamp: int | None = None,
) -> Response:
    body = json.dumps(payload).encode()
    headers = {
        "Content-Type": "application/json",
        **signed_headers(key or key_for(path), "POST", path, body, timestamp),
    }
    return client.post(path, content=body, headers=headers)

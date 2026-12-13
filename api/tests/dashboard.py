from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.auth.dashboard import ACTOR_HEADER

TEST_DASHBOARD_TOKEN = "test-only-dashboard-token-0123456789abcdefg"  # noqa: S105
TEST_DASHBOARD_SECRET = SecretStr(TEST_DASHBOARD_TOKEN)
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_DASHBOARD_TOKEN}"}

TEST_ACTOR = "Test Operator"
ACTOR_HEADERS = {ACTOR_HEADER: TEST_ACTOR}


def dashboard_client(app: FastAPI) -> TestClient:
    return TestClient(app, headers=AUTH_HEADERS)

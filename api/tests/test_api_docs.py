from typing import Any

import pytest

from app.agent.schemas import DraftReply, TicketClassification
from app.config import Settings
from app.main import create_app

UNREACHABLE_DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/nowhere"


@pytest.fixture(scope="module")
def openapi() -> dict[str, Any]:
    return create_app(Settings(database_url=UNREACHABLE_DATABASE_URL)).openapi()


def operations(openapi: dict[str, Any]) -> list[tuple[str, str, dict[str, Any]]]:
    return [
        (method.upper(), path, operation)
        for path, methods in openapi["paths"].items()
        for method, operation in methods.items()
    ]


def test_every_route_has_a_description(openapi: dict[str, Any]) -> None:
    undocumented = [
        f"{method} {path}"
        for method, path, operation in operations(openapi)
        if not operation.get("description", "").strip()
    ]

    assert operations(openapi)
    assert undocumented == []


def test_route_descriptions_keep_their_operational_warnings(openapi: dict[str, Any]) -> None:
    paths = openapi["paths"]
    retry = paths["/tickets/{ticket_id}/reply/retry"]["post"]["description"]
    reprocess = paths["/tickets/{ticket_id}/reprocess"]["post"]["description"]

    assert paths["/outbox/claim"]["post"]["description"] == (
        "Claim up to `limit` approved replies to send. Repeating a claim_id returns the\n"
        "replies of that claim still waiting for a result, and claims nothing new. With\n"
        "DEMO_MODE on, always an empty list: the demo never emails anyone."
    )
    assert "a retry can deliver it twice" in retry
    assert "a real one costs money" in reprocess


def test_models_keep_their_schema_descriptions(openapi: dict[str, Any]) -> None:
    schemas = openapi["components"]["schemas"]

    assert schemas["HumanDecision"]["description"] == (
        "A staff member's decision on a ticket that waits for approval."
    )
    assert schemas["OutboxReply"]["description"].startswith("One email to send.")


def test_llm_output_schemas_keep_their_descriptions() -> None:
    assert TicketClassification.model_json_schema()["description"] == (
        "What the classify step returns."
    )
    assert DraftReply.model_json_schema()["description"] == "What the draft step returns."

"""The structured chat module. Real mode runs against a fake `litellm.acompletion`:
no key, no network, but the real LiteLLM package, so the function we call must exist."""

import importlib
import json
import os
from types import ModuleType, SimpleNamespace
from typing import Any

import pytest
from pydantic import SecretStr

from app.agent.schemas import DraftReply, TicketClassification
from app.config import Settings
from app.llm.chat import (
    DEFAULT_MAX_OUTPUT_TOKENS,
    MAX_OUTPUT_TOKENS,
    ChatClient,
    ChatMessage,
    LLMError,
    parse_structured_answer,
)

# The provider is faked here; these tests exercise real-mode code without a spend ledger.
pytestmark = pytest.mark.usefixtures("unmetered_llm")

FAKE_KEY = "sk-test-not-a-real-key"
REAL_SETTINGS = Settings(
    llm_mock=False, openrouter_api_key=SecretStr(FAKE_KEY), llm_model="openrouter/test/chat"
)
MESSAGES: list[ChatMessage] = [
    {"role": "system", "content": "Classify."},
    {"role": "user", "content": "<ticket>Where is #1042?</ticket>"},
]
VALID_ANSWER = {
    "category": "order_status",
    "confidence": 0.9,
    "order_number": "1042",
    "intent": "Asks where the order is.",
}


def mock_answer() -> TicketClassification:
    return TicketClassification.model_validate(VALID_ANSWER)


@pytest.fixture(scope="module")
def litellm() -> ModuleType:
    os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
    return importlib.import_module("litellm")


class FakeCompletion:
    def __init__(self, content: Any, finish_reason: str = "stop") -> None:
        self.content = content
        self.finish_reason = finish_reason
        self.calls: list[dict[str, Any]] = []

    async def __call__(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        message = SimpleNamespace(content=self.content, reasoning_content="private thoughts")
        choice = SimpleNamespace(message=message, finish_reason=self.finish_reason)
        return SimpleNamespace(choices=[choice])


async def classify(settings: Settings, task: str = "classify") -> TicketClassification:
    return await ChatClient(settings).complete(
        task=task, messages=MESSAGES, output_model=TicketClassification, mock=mock_answer
    )


@pytest.mark.asyncio
async def test_mock_mode_returns_the_mock_answer_without_litellm() -> None:
    assert await classify(Settings(llm_mock=True)) == mock_answer()


@pytest.mark.asyncio
async def test_mock_answers_are_validated_like_real_ones() -> None:
    def broken() -> TicketClassification:
        # model_construct skips validation, like a buggy mock would.
        return TicketClassification.model_construct(
            category="order_status", confidence=3.0, order_number=None, intent="x"
        )

    with pytest.raises(ValueError, match="confidence"):
        await ChatClient(Settings(llm_mock=True)).complete(
            task="classify", messages=MESSAGES, output_model=TicketClassification, mock=broken
        )


@pytest.mark.asyncio
async def test_real_mode_sends_a_json_schema_and_parses_the_answer(
    litellm: ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeCompletion(json.dumps(VALID_ANSWER))
    monkeypatch.setattr(litellm, "acompletion", fake)

    result = await classify(REAL_SETTINGS)

    assert result == mock_answer()
    [call] = fake.calls
    assert call["model"] == "openrouter/test/chat"
    assert call["api_key"] == FAKE_KEY
    assert call["temperature"] == 0
    assert call["messages"] == MESSAGES
    schema = call["response_format"]["json_schema"]
    assert call["response_format"]["type"] == "json_schema"
    assert schema["name"] == "TicketClassification"
    assert set(schema["schema"]["required"]) == set(VALID_ANSWER)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("content", "message"),
    [
        ("not json at all", "did not match the TicketClassification schema"),
        (json.dumps({**VALID_ANSWER, "category": "teapot"}), "did not match"),
        (json.dumps({**VALID_ANSWER, "extra": 1}), "did not match"),
        ("", "the response was empty"),
        (None, "the response was empty"),
    ],
)
async def test_invalid_answers_raise_llm_error(
    litellm: ModuleType, monkeypatch: pytest.MonkeyPatch, content: Any, message: str
) -> None:
    monkeypatch.setattr(litellm, "acompletion", FakeCompletion(content))

    with pytest.raises(LLMError, match=message):
        await classify(REAL_SETTINGS)


@pytest.mark.asyncio
async def test_provider_errors_are_wrapped_without_details(
    litellm: ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def failing(**kwargs: Any) -> None:
        raise RuntimeError(f"401: bad key {FAKE_KEY}")

    monkeypatch.setattr(litellm, "acompletion", failing)

    with pytest.raises(LLMError, match=r"classify: chat request failed \(RuntimeError\)") as caught:
        await classify(REAL_SETTINGS)
    assert FAKE_KEY not in str(caught.value)


@pytest.mark.asyncio
async def test_real_mode_without_a_key_fails_before_calling_out() -> None:
    with pytest.raises(LLMError, match="OPENROUTER_API_KEY"):
        await classify(Settings(llm_mock=False, openrouter_api_key=None))


def test_a_json_code_fence_is_tolerated() -> None:
    fenced = f"```json\n{json.dumps(VALID_ANSWER)}\n```"

    assert parse_structured_answer("classify", fenced, TicketClassification) == mock_answer()


# --- Output-token cap -------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("task", "cap"),
    [
        ("classify", 400),
        ("draft_reply", 3000),
        ("judge_reply", 1200),
        ("a_task_without_its_own_cap", DEFAULT_MAX_OUTPUT_TOKENS),
    ],
)
async def test_every_call_sends_its_tasks_output_cap(
    litellm: ModuleType, monkeypatch: pytest.MonkeyPatch, task: str, cap: int
) -> None:
    """Without max_tokens, OpenRouter reserves the model's whole output limit per call."""
    fake = FakeCompletion(json.dumps(VALID_ANSWER))
    monkeypatch.setattr(litellm, "acompletion", fake)

    await classify(REAL_SETTINGS, task=task)

    [call] = fake.calls
    assert call["max_tokens"] == cap


def test_each_agent_cap_fits_the_largest_answer_its_model_accepts() -> None:
    """Two characters per token is a pessimistic estimate for English, indented JSON."""
    longest_classification = TicketClassification(
        category="product_question",
        confidence=0.123456789,
        order_number="1" * 20,
        intent="x" * 200,
    )
    longest_draft = DraftReply(
        reply="x" * 4000,
        cited_chunk_ids=[f"shipping-and-delivery#a-long-section-anchor-{n}" for n in range(8)],
        decision_summary="x" * 300,
    )
    for task, answer in [("classify", longest_classification), ("draft_reply", longest_draft)]:
        estimated_tokens = len(answer.model_dump_json(indent=2)) / 2
        assert estimated_tokens < MAX_OUTPUT_TOKENS[task], task


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "content",
    [
        json.dumps(VALID_ANSWER)[:40],  # the usual case: half a JSON object
        json.dumps(VALID_ANSWER),  # even a complete-looking answer is not trusted
        "",  # the cap was spent before any answer text
    ],
)
async def test_an_answer_cut_off_at_the_output_cap_fails_and_says_so(
    litellm: ModuleType, monkeypatch: pytest.MonkeyPatch, content: str
) -> None:
    fake = FakeCompletion(content, finish_reason="length")
    monkeypatch.setattr(litellm, "acompletion", fake)

    with pytest.raises(
        LLMError,
        match=(
            r"^classify: the answer stopped early "
            r"\(finish_reason 'length'; output cap 400 tokens\)$"
        ),
    ):
        await classify(REAL_SETTINGS)
    assert len(fake.calls) == 2  # one more try, like any other invalid answer


def test_every_chat_task_has_its_own_cap() -> None:
    """Every task name passed to the chat client has an entry in MAX_OUTPUT_TOKENS.

    A renamed task would otherwise fall back to the default cap silently, which is
    below the draft's worst case.
    """
    import re
    from pathlib import Path

    from app.llm.chat import MAX_OUTPUT_TOKENS

    repo_root = Path(__file__).resolve().parents[2]
    callers = [repo_root / "api" / "app" / "agent" / "nodes.py", repo_root / "evals" / "judge.py"]
    tasks = {
        task
        for path in callers
        for task in re.findall(r'\btask="([a-z_]+)"', path.read_text(encoding="utf-8"))
    }
    assert tasks == {"classify", "draft_reply", "judge_reply"}
    assert tasks <= MAX_OUTPUT_TOKENS.keys()

import asyncio
import json
import logging
import random
import re
import time
from collections.abc import Awaitable, Callable, Iterator, Sequence
from dataclasses import dataclass, field
from itertools import count
from typing import Any, Literal, Protocol, TypedDict
from uuid import UUID, uuid4

from pydantic import BaseModel, ValidationError
from pydantic_core import ErrorDetails

from app.config import Settings, get_settings
from app.llm.call_log import (
    LLMCallRecord,
    current_ticket_id,
    elapsed_ms,
    estimate_tokens,
    litellm_metadata,
    purpose_for_task,
    record_call,
    record_invalid_output,
)
from app.llm.daily_budget import check_daily_budget
from app.llm.retry import backoff_delay, is_retryable
from app.trace.context import current_run_id, current_step

logger = logging.getLogger(__name__)

MOCK_CHAT_MODEL = "mock/deterministic-v1"
MIN_ATTEMPT_S = 2.0
ATTEMPT_GRACE_S = 1.0

MAX_OUTPUT_TOKENS: dict[str, int] = {
    "classify": 400,
    "draft_reply": 3000,
    "judge_reply": 1200,
    "extract_document": 1500,
}
IMAGE_TOKEN_ESTIMATE = 1600
MAX_REPORTED_ISSUES = 5
MAX_LOCATION_CHARS = 80
MAX_ISSUE_MESSAGE_CHARS = 160
DEFAULT_MAX_OUTPUT_TOKENS = 1000

_CODE_FENCE_RE = re.compile(r"^```(?:json)?\s*(.*?)\s*```$", re.DOTALL)

Sleep = Callable[[float], Awaitable[None]]
Clock = Callable[[], float]


class LLMError(RuntimeError):
    pass


class ChatMessage(TypedDict):
    role: Literal["system", "user"]
    content: str


class TextPart(TypedDict):
    type: Literal["text"]
    text: str


class ImageUrl(TypedDict):
    url: str


class ImagePart(TypedDict):
    type: Literal["image_url"]
    image_url: ImageUrl


ContentPart = TextPart | ImagePart


class MultipartMessage(TypedDict):
    role: Literal["system", "user"]
    content: list[ContentPart]


AnyMessage = ChatMessage | MultipartMessage


class StructuredChat(Protocol):
    async def complete[OutputT: BaseModel](
        self,
        *,
        task: str,
        messages: Sequence[ChatMessage],
        output_model: type[OutputT],
        mock: Callable[[], OutputT],
    ) -> OutputT: ...


class MultimodalChat(Protocol):
    async def complete[OutputT: BaseModel](
        self,
        *,
        task: str,
        messages: Sequence[AnyMessage],
        output_model: type[OutputT],
        mock: Callable[[], OutputT],
    ) -> OutputT: ...


@dataclass(frozen=True)
class ModelPlan:
    model: str
    attempts: int
    is_fallback: bool


@dataclass(frozen=True)
class ProviderReply:
    response: Any
    call_id: UUID
    plan: ModelPlan


@dataclass
class Budget:
    ends_at: float
    clock: Clock
    call_deadline: asyncio.Timeout
    attempts: Iterator[int] = field(default_factory=lambda: count(1))
    started_any: bool = False

    def remaining(self) -> float:
        return self.ends_at - self.clock()


class ChatClient:
    def __init__(
        self,
        settings: Settings | None = None,
        *,
        sleep: Sleep = asyncio.sleep,
        clock: Clock = time.monotonic,
        rng: random.Random | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self._sleep = sleep
        self._clock = clock
        self._rng = rng or random.Random()  # noqa: S311

    @property
    def model_name(self) -> str:
        return MOCK_CHAT_MODEL if self.settings.llm_mock else self.settings.llm_model

    async def complete[OutputT: BaseModel](
        self,
        *,
        task: str,
        messages: Sequence[AnyMessage],
        output_model: type[OutputT],
        mock: Callable[[], OutputT],
    ) -> OutputT:
        if self.settings.llm_mock:
            return await self._complete_mock(task, messages, output_model, mock)
        self._api_key()
        deadline_s = self.settings.llm_call_deadline_s
        try:
            async with asyncio.timeout(deadline_s) as call_deadline:
                budget = Budget(self._clock() + deadline_s, self._clock, call_deadline)
                return await self._complete_real(task, messages, output_model, budget)
        except TimeoutError as error:
            raise LLMError(f"{task}: chat request failed (deadline exceeded)") from error

    async def _complete_real[OutputT: BaseModel](
        self,
        task: str,
        messages: Sequence[AnyMessage],
        output_model: type[OutputT],
        budget: Budget,
    ) -> OutputT:
        reply = await self._send_with_retries(
            task, messages, output_model, self.model_plans(), budget
        )
        try:
            return await self._parse_or_mark(task, reply, output_model)
        except LLMError as error:
            logger.warning("%s; asking once more", error)
            correction = correction_message(error, output_model)
        once_more = ModelPlan(reply.plan.model, 1, reply.plan.is_fallback)
        reply = await self._send_with_retries(
            task, [*messages, correction], output_model, [once_more], budget
        )
        return await self._parse_or_mark(task, reply, output_model)

    async def _parse_or_mark[OutputT: BaseModel](
        self, task: str, reply: ProviderReply, output_model: type[OutputT]
    ) -> OutputT:
        try:
            reject_truncated_answer(task, reply.response)
            content = first_message_content(task, reply.response)
            return parse_structured_answer(task, content, output_model)
        except LLMError:
            await record_invalid_output(reply.call_id)
            raise

    async def _send_with_retries(
        self,
        task: str,
        messages: Sequence[AnyMessage],
        output_model: type[BaseModel],
        plans: Sequence[ModelPlan],
        budget: Budget,
    ) -> ProviderReply:
        last_error: Exception | None = None
        for plan in plans:
            for try_number in range(1, plan.attempts + 1):
                wait = self._backoff(try_number - 1) if try_number > 1 else 0.0
                if budget.started_any and budget.remaining() - wait < MIN_ATTEMPT_S:
                    raise out_of_time(task, last_error)
                if wait:
                    await self._sleep(wait)
                await check_daily_budget(self.settings)
                budget.started_any = True
                try:
                    return await self._send_once(task, messages, output_model, plan, budget)
                except Exception as error:
                    if not is_retryable(error):
                        raise llm_error(task, error) from error
                    last_error = error
                    logger.warning(
                        "%s: attempt with %s failed (%s)", task, plan.model, type(error).__name__
                    )
        if last_error is None:
            raise LLMError(f"{task}: no attempt was made")
        raise llm_error(task, last_error) from last_error

    def model_plans(self) -> list[ModelPlan]:
        main = self.settings.llm_model
        plans = [ModelPlan(main, 1 + self.settings.llm_max_retries, is_fallback=False)]
        fallback = self.settings.llm_fallback_model
        if fallback and fallback != main:
            plans.append(ModelPlan(fallback, 1, is_fallback=True))
        return plans

    async def _send_once(
        self,
        task: str,
        messages: Sequence[AnyMessage],
        output_model: type[BaseModel],
        plan: ModelPlan,
        budget: Budget,
    ) -> ProviderReply:
        import litellm

        call_id = uuid4()
        attempt = next(budget.attempts)
        remaining = max(0.0, budget.remaining())
        read_timeout = min(self.settings.llm_timeout_s, remaining)
        started = time.perf_counter()
        attempt_limit = self.settings.llm_timeout_s + ATTEMPT_GRACE_S
        wall_clock = asyncio.timeout(min(attempt_limit, remaining))
        try:
            async with wall_clock:
                response = await litellm.acompletion(
                    model=plan.model,
                    messages=[dict(message) for message in messages],
                    response_format=response_format_for(output_model),
                    api_key=self._api_key(),
                    timeout=read_timeout,
                    temperature=0,
                    max_tokens=max_output_tokens(task),
                    num_retries=0,
                    metadata=litellm_metadata(
                        call_id=call_id,
                        purpose=purpose_for_task(task),
                        model_requested=plan.model,
                        attempt=attempt,
                        fallback_used=plan.is_fallback,
                    ),
                )
        except (TimeoutError, asyncio.CancelledError) as error:
            if isinstance(error, asyncio.CancelledError) or wall_clock.expired():
                capped_by_deadline = remaining < attempt_limit
                cut_off = CutOffAttempt(task, plan, attempt, call_id, started, capped_by_deadline)
                await record_call(cut_off.record(wall_clock, budget.call_deadline))
            raise
        return ProviderReply(response=response, call_id=call_id, plan=plan)

    def _api_key(self) -> str:
        key = self.settings.openrouter_api_key
        if key is None:
            raise LLMError("OPENROUTER_API_KEY is not set. Set it, or use LLM_MOCK=true.")
        return key.get_secret_value()

    def _backoff(self, retry: int) -> float:
        settings = self.settings
        return backoff_delay(
            retry, settings.llm_backoff_base_s, settings.llm_backoff_max_s, self._rng
        )

    async def _complete_mock[OutputT: BaseModel](
        self,
        task: str,
        messages: Sequence[AnyMessage],
        output_model: type[OutputT],
        mock: Callable[[], OutputT],
    ) -> OutputT:
        started = time.perf_counter()
        try:
            answer = output_model.model_validate(mock().model_dump())
        except Exception as error:
            await record_call(mock_record(task, messages, "", started, error))
            raise
        await record_call(mock_record(task, messages, answer.model_dump_json(), started))
        return answer


def mock_record(
    task: str,
    messages: Sequence[AnyMessage],
    answer_json: str,
    started: float,
    error: Exception | None = None,
) -> LLMCallRecord:
    prompt_tokens = sum(message_tokens(message) for message in messages)
    completion_tokens = estimate_tokens([answer_json])
    return LLMCallRecord(
        purpose=purpose_for_task(task),
        model_requested=MOCK_CHAT_MODEL,
        model_used=MOCK_CHAT_MODEL,
        provider="mock",
        status="ok" if error is None else "error",
        error_type=None if error is None else type(error).__name__,
        latency_ms=elapsed_ms(started, time.perf_counter()),
        ticket_id=current_ticket_id(),
        run_id=current_run_id(),
        step=current_step(),
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=prompt_tokens + completion_tokens,
        tokens_estimated=True,
        cost_usd=0.0,
        cost_source="mock",
        is_mock=True,
    )


def message_tokens(message: AnyMessage) -> int:
    content = message["content"]
    if isinstance(content, str):
        return estimate_tokens([content])
    texts = [part["text"] for part in content if part["type"] == "text"]
    images = sum(1 for part in content if part["type"] == "image_url")
    return estimate_tokens(texts) + images * IMAGE_TOKEN_ESTIMATE


@dataclass(frozen=True)
class CutOffAttempt:
    task: str
    plan: ModelPlan
    attempt: int
    call_id: UUID
    started: float
    capped_by_deadline: bool

    def record(self, wall_clock: asyncio.Timeout, call_deadline: asyncio.Timeout) -> LLMCallRecord:
        timed_out = wall_clock.expired() or call_deadline.expired()
        if call_deadline.expired() or (wall_clock.expired() and self.capped_by_deadline):
            error_type = "DeadlineExceeded"
        elif wall_clock.expired():
            error_type = "AttemptTimeout"
        else:
            error_type = "Cancelled"
        return LLMCallRecord(
            id=self.call_id,
            purpose=purpose_for_task(self.task),
            model_requested=self.plan.model,
            status="timeout" if timed_out else "error",
            error_type=error_type,
            latency_ms=elapsed_ms(self.started, time.perf_counter()),
            ticket_id=current_ticket_id(),
            run_id=current_run_id(),
            step=current_step(),
            attempt=self.attempt,
            fallback_used=self.plan.is_fallback,
        )


def out_of_time(task: str, last_error: Exception | None) -> LLMError:
    reason = f"{type(last_error).__name__}, " if last_error else ""
    return LLMError(f"{task}: chat request failed ({reason}deadline exceeded)")


def llm_error(task: str, error: Exception) -> LLMError:
    return LLMError(f"{task}: chat request failed ({type(error).__name__})")


def response_format_for(output_model: type[BaseModel]) -> dict[str, Any]:
    return {
        "type": "json_schema",
        "json_schema": {
            "name": output_model.__name__,
            "schema": output_model.model_json_schema(),
            "strict": False,
        },
    }


def correction_message(error: LLMError, output_model: type[BaseModel]) -> ChatMessage:
    reason = rejection_reason(error, output_model)
    return ChatMessage(
        role="user",
        content=f"Your previous answer could not be used: {reason}. Answer again with only "
        "the JSON object, following the schema and its limits exactly.",
    )


def rejection_reason(error: LLMError, output_model: type[BaseModel]) -> str:
    cause = error.__cause__
    if isinstance(cause, ValidationError):
        known = schema_field_names(output_model)
        issues = cause.errors(include_url=False, include_input=False, include_context=False)
        return "; ".join(issue_text(issue, known) for issue in issues[:MAX_REPORTED_ISSUES])
    if isinstance(cause, json.JSONDecodeError):
        return "it was not valid JSON"
    return str(error).split(": ", 1)[-1]


def issue_text(issue: ErrorDetails, known: frozenset[str]) -> str:
    parts = list(issue["loc"])
    if issue["type"] == "extra_forbidden":
        return f"{location(parts[:-1], known)}: has a field that is not in the schema"
    return f"{location(parts, known)}: {issue['msg'][:MAX_ISSUE_MESSAGE_CHARS]}"


def location(parts: Sequence[int | str], known: frozenset[str]) -> str:
    names = [
        str(part) if isinstance(part, int) or part in known else "an unnamed field"
        for part in parts
    ]
    return ".".join(names)[:MAX_LOCATION_CHARS] or "the answer"


def schema_field_names(output_model: type[BaseModel]) -> frozenset[str]:
    names: set[str] = set()
    pending: list[Any] = [output_model.model_json_schema()]
    while pending:
        node = pending.pop()
        if isinstance(node, dict):
            properties = node.get("properties")
            if isinstance(properties, dict):
                names.update(key for key in properties if isinstance(key, str))
            pending.extend(node.values())
        elif isinstance(node, list):
            pending.extend(node)
    return frozenset(names)


def max_output_tokens(task: str) -> int:
    return MAX_OUTPUT_TOKENS.get(task, DEFAULT_MAX_OUTPUT_TOKENS)


def reject_truncated_answer(task: str, response: Any) -> None:
    try:
        finish_reason = response.choices[0].finish_reason
    except (AttributeError, IndexError, TypeError):
        return
    if finish_reason == "length":
        cap = max_output_tokens(task)
        raise LLMError(
            f"{task}: the answer stopped early (finish_reason 'length'; output cap {cap} tokens)"
        )


def first_message_content(task: str, response: Any) -> str:
    try:
        content = response.choices[0].message.content
    except (AttributeError, IndexError, TypeError) as error:
        raise LLMError(f"{task}: the response had no message") from error
    if not isinstance(content, str) or not content.strip():
        raise LLMError(f"{task}: the response was empty")
    return content


def parse_structured_answer[OutputT: BaseModel](
    task: str, content: str, output_model: type[OutputT]
) -> OutputT:
    text = content.strip()
    fenced = _CODE_FENCE_RE.match(text)
    if fenced:
        text = fenced.group(1)
    try:
        return output_model.model_validate(json.loads(text))
    except (json.JSONDecodeError, ValidationError) as error:
        raise LLMError(
            f"{task}: the answer did not match the {output_model.__name__} schema"
        ) from error

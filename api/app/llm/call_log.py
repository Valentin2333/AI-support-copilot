import logging
import math
from collections.abc import AsyncIterator, Iterator, Sequence
from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar
from dataclasses import asdict, dataclass, field
from typing import Literal, Protocol
from uuid import UUID, uuid4

from psycopg_pool import AsyncConnectionPool

from app.config import Settings
from app.trace.context import StepName, current_run_id, current_step

logger = logging.getLogger(__name__)

Purpose = Literal["classify", "draft", "judge", "embed", "document_extraction", "other"]
CallStatus = Literal["ok", "error", "timeout"]
CostSource = Literal["provider", "price_map", "mock"]

INVALID_OUTPUT_ERROR = "InvalidStructuredOutput"
POOL_TIMEOUT_SECONDS = 2.0
METADATA_KEY = "llm_call"
CHARS_PER_TOKEN = 4

_PURPOSE_BY_TASK: dict[str, Purpose] = {
    "classify": "classify",
    "draft_reply": "draft",
    "judge_reply": "judge",
    "extract_document": "document_extraction",
}


@dataclass(frozen=True)
class LLMCallRecord:
    purpose: Purpose
    model_requested: str
    status: CallStatus
    latency_ms: int
    model_used: str | None = None
    provider: str | None = None
    id: UUID = field(default_factory=uuid4)
    ticket_id: str | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    tokens_estimated: bool = False
    cost_usd: float | None = None
    cost_source: CostSource | None = None
    error_type: str | None = None
    attempt: int = 1
    fallback_used: bool = False
    is_mock: bool = False
    run_id: UUID | None = None
    step: StepName | None = None


class CallSink(Protocol):
    async def record(self, call: LLMCallRecord) -> None: ...

    async def mark_invalid_output(self, call_id: UUID) -> None: ...


INSERT_SQL = """
INSERT INTO llm_calls (
    id, ticket_id, purpose, model_requested, model_used, provider,
    prompt_tokens, completion_tokens, total_tokens, tokens_estimated,
    cost_usd, cost_source, latency_ms, status, error_type, attempt, fallback_used, is_mock,
    run_id, step)
VALUES (
    %(id)s, (SELECT id FROM tickets WHERE id = %(ticket_uuid)s), %(purpose)s,
    %(model_requested)s, %(model_used)s, %(provider)s,
    %(prompt_tokens)s, %(completion_tokens)s, %(total_tokens)s, %(tokens_estimated)s,
    %(cost_usd)s, %(cost_source)s, %(latency_ms)s, %(status)s, %(error_type)s, %(attempt)s,
    %(fallback_used)s, %(is_mock)s, (SELECT id FROM agent_runs WHERE id = %(run_id)s), %(step)s)
"""

MARK_INVALID_SQL = """
UPDATE llm_calls SET status = 'error', error_type = %(error_type)s
WHERE id = %(id)s AND status = 'ok'
"""


class PostgresCallLog:
    def __init__(self, pool: AsyncConnectionPool) -> None:
        self.pool = pool

    async def record(self, call: LLMCallRecord) -> None:
        params = {**asdict(call), "ticket_uuid": as_uuid(call.ticket_id)}
        async with self.pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            await conn.execute(INSERT_SQL, params)

    async def mark_invalid_output(self, call_id: UUID) -> None:
        async with self.pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            await conn.execute(
                MARK_INVALID_SQL, {"id": call_id, "error_type": INVALID_OUTPUT_ERROR}
            )


_sink: CallSink | None = None
MAX_REMEMBERED_INVALID = 1000
_invalid_call_ids: dict[UUID, None] = {}
_logger_metadata: dict[str, object] = {}
_current_ticket_id: ContextVar[str | None] = ContextVar("llm_call_ticket_id", default=None)


@asynccontextmanager
async def llm_call_logging(sink: CallSink, settings: Settings) -> AsyncIterator[None]:
    global _sink
    previous, _sink = _sink, sink
    if not settings.llm_mock:
        from app.llm.litellm_logging import flush_litellm_logging, register_litellm_logging

        register_litellm_logging(settings)
    try:
        yield
    finally:
        if not settings.llm_mock:
            await flush_litellm_logging()
        _sink = previous


@contextmanager
def ticket_scope(ticket_id: str) -> Iterator[None]:
    token = _current_ticket_id.set(ticket_id)
    try:
        yield
    finally:
        _current_ticket_id.reset(token)


def current_ticket_id() -> str | None:
    return _current_ticket_id.get()


def logging_enabled() -> bool:
    return _sink is not None


async def record_call(call: LLMCallRecord) -> None:
    sink = _sink
    if sink is None:
        return
    try:
        await sink.record(call)
    except Exception as error:
        logger.warning("Could not log an LLM call: %s", type(error).__name__)


async def record_invalid_output(call_id: UUID) -> None:
    sink = _sink
    if sink is None:
        return
    _invalid_call_ids[call_id] = None
    while len(_invalid_call_ids) > MAX_REMEMBERED_INVALID:
        _invalid_call_ids.pop(next(iter(_invalid_call_ids)))
    try:
        await sink.mark_invalid_output(call_id)
    except Exception as error:
        logger.warning("Could not mark an LLM call as invalid: %s", type(error).__name__)


def take_invalid_output(call_id: UUID) -> bool:
    if call_id not in _invalid_call_ids:
        return False
    del _invalid_call_ids[call_id]
    return True


def set_logger_metadata(values: dict[str, object]) -> None:
    _logger_metadata.clear()
    _logger_metadata.update(values)


def litellm_metadata(
    *,
    call_id: UUID,
    purpose: Purpose,
    model_requested: str,
    attempt: int = 1,
    fallback_used: bool = False,
) -> dict[str, object]:
    run_id = current_run_id()
    return {
        **_logger_metadata,
        METADATA_KEY: {
            "id": str(call_id),
            "ticket_id": current_ticket_id(),
            "run_id": str(run_id) if run_id else None,
            "step": current_step(),
            "purpose": purpose,
            "model_requested": model_requested,
            "attempt": attempt,
            "fallback_used": fallback_used,
        },
    }


def purpose_for_task(task: str) -> Purpose:
    return _PURPOSE_BY_TASK.get(task, "other")


def estimate_tokens(texts: Sequence[str]) -> int:
    return sum(math.ceil(len(text) / CHARS_PER_TOKEN) for text in texts)


def elapsed_ms(started: float, ended: float) -> int:
    return max(0, round((ended - started) * 1000))


def as_uuid(value: str | None) -> UUID | None:
    if value is None:
        return None
    try:
        return UUID(value)
    except ValueError:
        return None

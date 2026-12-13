import asyncio
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Literal, get_args
from uuid import UUID, uuid4

StepName = Literal[
    "classify",
    "lookup_order",
    "search_policies",
    "draft_reply",
    "compose_reply",
    "policy_gate",
    "human_approval",
    "finalize",
]
RunKind = Literal["process", "reprocess", "resume"]
RunStatus = Literal[
    "running",
    "awaiting_approval",
    "auto_approved",
    "approved",
    "rejected",
    "failed",
    "cancelled",
]
StepStatus = Literal["ok", "error", "interrupted"]
ToolStatus = Literal["ok", "error"]

STEP_NAMES: frozenset[str] = frozenset(get_args(StepName))

MAX_ERROR_TYPE_CHARS = 100


@dataclass
class ToolTrace:
    tool: str
    started_at: datetime
    duration_ms: int
    status: ToolStatus
    error_type: str | None = None


@dataclass
class StepTrace:
    step: StepName
    started_at: datetime
    duration_ms: int = 0
    status: StepStatus | None = None
    error_type: str | None = None
    tool_calls: list[ToolTrace] = field(default_factory=list)

    def interrupt(self) -> None:
        self.status = "interrupted"

    def fail(self, error: BaseException) -> None:
        self.status = "error"
        self.error_type = error_name(error)


@dataclass
class RunTrace:
    ticket_id: UUID
    kind: RunKind
    id: UUID = field(default_factory=uuid4)
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    status: RunStatus = "running"
    error_type: str | None = None
    duration_ms: int | None = None
    steps: list[StepTrace] = field(default_factory=list)
    clock_start: float = field(default_factory=time.perf_counter, repr=False)

    @property
    def is_open(self) -> bool:
        return self.status == "running"

    def stop_clock(self) -> None:
        if self.duration_ms is None:
            self.duration_ms = elapsed_ms(self.clock_start)

    def finish(self, status: RunStatus) -> None:
        self.stop_clock()
        self.status = status
        self.error_type = None

    def fail(self, error: BaseException) -> None:
        self.stop_clock()
        if isinstance(error, asyncio.CancelledError):
            self.status, self.error_type = "cancelled", None
            return
        failed_step = next((step for step in self.steps if step.status == "error"), None)
        self.status = "failed"
        self.error_type = failed_step.error_type if failed_step else error_name(error)


_current_run: ContextVar[RunTrace | None] = ContextVar("agent_run", default=None)
_current_step: ContextVar[StepTrace | None] = ContextVar("agent_step", default=None)


@contextmanager
def run_scope(run: RunTrace) -> Iterator[RunTrace]:
    token = _current_run.set(run)
    try:
        yield run
    except BaseException as error:
        if run.is_open:
            run.fail(error)
        raise
    finally:
        _current_run.reset(token)


@contextmanager
def step_scope(name: StepName) -> Iterator[StepTrace]:
    step = StepTrace(step=name, started_at=datetime.now(UTC))
    started = time.perf_counter()
    token = _current_step.set(step)
    try:
        yield step
    except BaseException as error:
        if step.status is None:
            step.fail(error)
        raise
    finally:
        _current_step.reset(token)
        step.duration_ms = elapsed_ms(started)
        step.status = step.status or "ok"
        run = _current_run.get()
        if run is not None:
            run.steps.append(step)


@contextmanager
def tool_scope(tool: str) -> Iterator[None]:
    step = _current_step.get()
    started_at = datetime.now(UTC)
    started = time.perf_counter()
    status: ToolStatus = "ok"
    error_type: str | None = None
    try:
        yield
    except BaseException as error:
        status, error_type = "error", error_name(error)
        raise
    finally:
        if step is not None:
            step.tool_calls.append(
                ToolTrace(
                    tool=tool,
                    started_at=started_at,
                    duration_ms=elapsed_ms(started),
                    status=status,
                    error_type=error_type,
                )
            )


def current_run_id() -> UUID | None:
    run = _current_run.get()
    return run.id if run is not None else None


def current_step() -> StepName | None:
    step = _current_step.get()
    if step is None or _current_run.get() is None:
        return None
    return step.step


def error_name(error: BaseException) -> str:
    return type(error).__name__[:MAX_ERROR_TYPE_CHARS]


def elapsed_ms(started: float) -> int:
    return max(0, round((time.perf_counter() - started) * 1000))

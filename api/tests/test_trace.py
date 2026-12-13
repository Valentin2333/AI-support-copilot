import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import pytest
import pytest_asyncio

from app.agent.graph import AgentNodeError
from app.agent.schemas import HumanDecision
from app.config import Settings
from app.llm import call_log
from app.llm.call_log import METADATA_KEY, LLMCallRecord, llm_call_logging
from app.trace.context import RunTrace, StepTrace, run_scope, step_scope, tool_scope
from app.trace.service import TraceRows, build_trace
from tests.fakes import ScriptedChat
from tests.test_agent_graph import OPERATOR, ORDER_STATUS, REFUND, make_agent

TICKET_ID = UUID("00000000-0000-0000-0000-00000000a001")
AUTO_APPROVED_STEPS = [
    "classify",
    "lookup_order",
    "search_policies",
    "draft_reply",
    "compose_reply",
    "policy_gate",
    "finalize",
]


class ListSink:
    def __init__(self) -> None:
        self.calls: list[LLMCallRecord] = []

    async def record(self, call: LLMCallRecord) -> None:
        self.calls.append(call)

    async def mark_invalid_output(self, call_id: UUID) -> None:
        return None


@pytest_asyncio.fixture
async def sink() -> AsyncIterator[ListSink]:
    recorded = ListSink()
    async with llm_call_logging(recorded, Settings(llm_mock=True)):
        yield recorded


def new_run(kind: Any = "process") -> RunTrace:
    return RunTrace(ticket_id=TICKET_ID, kind=kind)


@pytest.mark.asyncio
async def test_an_auto_approved_run_records_every_step_in_order() -> None:
    run = new_run()

    with run_scope(run):
        outcome = await make_agent().start(ORDER_STATUS)
        run.finish(outcome.status)

    assert [step.step for step in run.steps] == AUTO_APPROVED_STEPS
    assert {step.status for step in run.steps} == {"ok"}
    assert all(step.duration_ms is not None for step in run.steps)
    assert all(step.error_type is None for step in run.steps)
    assert run.steps == sorted(run.steps, key=lambda step: step.started_at)
    assert (run.status, run.error_type) == ("auto_approved", None)
    assert run.duration_ms is not None


@pytest.mark.asyncio
async def test_tool_calls_are_timed_under_their_step() -> None:
    run = new_run()

    with run_scope(run):
        await make_agent().start(ORDER_STATUS)

    tools = {step.step: [call.tool for call in step.tool_calls] for step in run.steps}
    assert tools["lookup_order"] == ["lookup_order"]
    assert tools["search_policies"] == ["search_policies"]
    assert tools["classify"] == tools["draft_reply"] == []
    lookup = run.steps[1].tool_calls[0]
    assert (lookup.status, lookup.error_type) == ("ok", None)
    assert lookup.duration_ms >= 0


@pytest.mark.asyncio
async def test_approval_pauses_one_run_and_the_decision_is_a_second_run() -> None:
    agent = make_agent()
    first, second = new_run(), new_run("resume")

    with run_scope(first):
        paused = await agent.start(REFUND)
        first.finish(paused.status)
    with run_scope(second):
        done = await agent.resume("ticket-1", HumanDecision(action="approve"), OPERATOR)
        second.finish(done.status)

    assert first.status == "awaiting_approval"
    assert first.steps[-1].step == "human_approval"
    assert first.steps[-1].status == "interrupted"
    assert [(s.step, s.status) for s in second.steps] == [
        ("human_approval", "ok"),
        ("finalize", "ok"),
    ]
    assert second.status == "approved"


@pytest.mark.asyncio
async def test_a_failing_step_fails_the_run_with_the_error_class_only() -> None:
    run = new_run()

    with pytest.raises(AgentNodeError), run_scope(run):
        await make_agent(ScriptedChat(fail_on="classify")).start(ORDER_STATUS)

    assert [(s.step, s.status, s.error_type) for s in run.steps] == [
        ("classify", "error", "LLMError")
    ]
    assert (run.status, run.error_type) == ("failed", "LLMError")
    assert run.duration_ms is not None


@pytest.mark.asyncio
async def test_without_a_run_the_agent_works_and_nothing_is_recorded() -> None:
    outcome = await make_agent().start(ORDER_STATUS)

    assert outcome.status == "auto_approved"


@pytest.mark.asyncio
async def test_llm_calls_are_linked_to_their_run_and_step(sink: ListSink) -> None:
    run = new_run()

    with run_scope(run):
        await make_agent().start(ORDER_STATUS)

    assert [(call.purpose, call.run_id, call.step) for call in sink.calls] == [
        ("classify", run.id, "classify"),
        ("draft", run.id, "draft_reply"),
    ]


@pytest.mark.asyncio
async def test_calls_outside_a_run_have_no_link(sink: ListSink) -> None:
    await make_agent().start(ORDER_STATUS)

    assert sink.calls
    assert {(call.run_id, call.step) for call in sink.calls} == {(None, None)}


def test_a_failing_tool_is_recorded_with_its_error_class() -> None:
    run = new_run()

    with (
        run_scope(run),
        step_scope("lookup_order"),
        pytest.raises(ConnectionError),
        tool_scope("lookup_order"),
    ):
        raise ConnectionError("db at 10.0.0.1 refused")

    call = run.steps[0].tool_calls[0]
    assert (call.tool, call.status, call.error_type) == ("lookup_order", "error", "ConnectionError")


def test_a_tool_outside_a_step_is_not_recorded() -> None:
    run = new_run()

    with run_scope(run), tool_scope("search_policies"):
        pass

    assert run.steps == []


def test_a_cancelled_run_is_cancelled_and_an_interrupted_one_failed() -> None:
    cancelled, interrupted = new_run(), new_run()

    with pytest.raises(asyncio.CancelledError), run_scope(cancelled):
        raise asyncio.CancelledError
    with pytest.raises(KeyboardInterrupt), run_scope(interrupted):
        raise KeyboardInterrupt

    assert (cancelled.status, cancelled.error_type) == ("cancelled", None)
    assert cancelled.duration_ms is not None
    assert (interrupted.status, interrupted.error_type) == ("failed", "KeyboardInterrupt")


def test_a_cancelled_tool_call_is_not_recorded_as_ok() -> None:
    run = new_run()

    with (
        run_scope(run),
        step_scope("search_policies"),
        pytest.raises(asyncio.CancelledError),
        tool_scope("search_policies"),
    ):
        raise asyncio.CancelledError

    call = run.steps[0].tool_calls[0]
    assert (call.status, call.error_type) == ("error", "CancelledError")


def test_the_run_duration_is_kept_when_the_status_is_set_later() -> None:
    run = new_run()
    run.stop_clock()
    stopped = run.duration_ms

    run.finish("auto_approved")

    assert run.duration_ms == stopped
    assert run.status == "auto_approved"


def test_litellm_metadata_carries_the_run_and_step() -> None:
    run = new_run()

    with run_scope(run), step_scope("draft_reply"):
        metadata = call_log.litellm_metadata(call_id=uuid4(), purpose="draft", model_requested="m")

    details: Any = metadata[METADATA_KEY]
    assert (details["run_id"], details["step"]) == (str(run.id), "draft_reply")
    outside: Any = call_log.litellm_metadata(call_id=uuid4(), purpose="draft", model_requested="m")
    assert (outside[METADATA_KEY]["run_id"], outside[METADATA_KEY]["step"]) == (None, None)


def test_the_litellm_callback_reads_the_run_and_step_back() -> None:
    from app.llm.litellm_logging import failure_record

    run_id = uuid4()
    kwargs: dict[str, Any] = {
        "model": "m",
        "exception": TimeoutError(),
        "litellm_params": {
            "metadata": {
                METADATA_KEY: {"purpose": "classify", "run_id": str(run_id), "step": "classify"}
            }
        },
    }
    start = datetime(2026, 12, 11, 10, 0, tzinfo=UTC)
    record = failure_record(kwargs, start, start + timedelta(milliseconds=5))

    assert (record.run_id, record.step) == (run_id, "classify")

    kwargs["litellm_params"]["metadata"][METADATA_KEY] |= {"run_id": "x", "step": "evil"}
    bad = failure_record(kwargs, start, start + timedelta(milliseconds=5))
    assert (bad.run_id, bad.step) == (None, None)


NOW = datetime(2026, 12, 11, 10, 0, tzinfo=UTC)


def call_row(purpose: str, run_id: UUID | None = None, step: str | None = None, **changes: Any):
    row: dict[str, Any] = {
        "id": uuid4(),
        "run_id": run_id,
        "step": step,
        "purpose": purpose,
        "model_requested": "openrouter/test/model",
        "model_used": "test/model",
        "provider": "openrouter",
        "attempt": 1,
        "fallback_used": False,
        "status": "ok",
        "error_type": None,
        "latency_ms": 100,
        "prompt_tokens": 50,
        "completion_tokens": 10,
        "total_tokens": 60,
        "tokens_estimated": False,
        "cost_usd": Decimal("0.0001"),
        "cost_source": "provider",
        "is_mock": False,
        "recorded_at": NOW,
    }
    return row | changes


def step_row(run_id: UUID, seq: int, step: str, **changes: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "run_id": run_id,
        "seq": seq,
        "step": step,
        "started_at": NOW + timedelta(milliseconds=seq),
        "duration_ms": 10,
        "status": "ok",
        "error_type": None,
        "tool_calls": [],
    }
    return row | changes


def run_row(run_id: UUID, kind: str = "process", **changes: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "id": run_id,
        "kind": kind,
        "status": "auto_approved",
        "error_type": None,
        "started_at": NOW,
        "duration_ms": 120,
    }
    return row | changes


def test_a_ticket_without_recorded_runs_returns_its_calls_by_purpose() -> None:
    rows = TraceRows(
        runs=[],
        steps=[],
        llm_calls=[
            call_row("classify"),
            call_row("embed"),
            call_row("draft", status="timeout", error_type="Timeout", prompt_tokens=None),
            call_row("draft", attempt=2),
            call_row("judge", cost_usd=None, cost_source=None),
        ],
        ticket_tools=["find_orders_by_email", "search_policies"],
    )

    trace = build_trace(TICKET_ID, rows)

    assert trace.timings_available is False
    assert trace.runs == []
    groups = [(g.purpose, g.step, len(g.llm_calls)) for g in trace.untraced_llm_calls]
    assert groups == [
        ("classify", "classify", 1),
        ("embed", "search_policies", 1),
        ("draft", "draft_reply", 2),
        ("judge", None, 1),
    ]
    assert [(t.tool, t.step) for t in trace.untraced_tool_calls] == [
        ("find_orders_by_email", "lookup_order"),
        ("search_policies", "search_policies"),
    ]
    assert trace.totals.wall_time_ms is None
    assert trace.totals.cost_usd is None
    assert trace.totals.known_cost_usd == pytest.approx(0.0004)
    assert (trace.totals.calls_without_cost, trace.totals.llm_errors) == (1, 1)


def test_calls_are_placed_under_their_step_and_totals_add_up() -> None:
    process, resume = uuid4(), uuid4()
    lookup_tool = {
        "tool": "lookup_order",
        "started_at": NOW.isoformat(),
        "duration_ms": 3,
        "status": "ok",
        "error_type": None,
    }
    rows = TraceRows(
        runs=[
            run_row(process, status="awaiting_approval", duration_ms=200),
            run_row(resume, "resume", status="approved", duration_ms=15),
        ],
        steps=[
            step_row(process, 0, "classify"),
            step_row(process, 1, "lookup_order", tool_calls=[lookup_tool]),
            step_row(process, 2, "human_approval", status="interrupted"),
            step_row(resume, 0, "human_approval"),
            step_row(resume, 1, "finalize"),
        ],
        llm_calls=[
            call_row("classify", process, "classify", cost_usd=Decimal("0.0002")),
            call_row("draft", process, "draft_reply"),
            call_row("judge"),
        ],
        ticket_tools=["lookup_order"],
    )

    trace = build_trace(TICKET_ID, rows)

    assert trace.timings_available is True
    first, second = trace.runs
    assert [s.step for s in first.steps] == ["classify", "lookup_order", "human_approval"]
    assert len(first.steps[0].llm_calls) == 1
    assert first.steps[1].tool_calls[0].duration_ms == 3
    assert [s.step for s in second.steps] == ["human_approval", "finalize"]
    untraced = [(g.purpose, len(g.llm_calls)) for g in trace.untraced_llm_calls]
    assert untraced == [("draft", 1), ("judge", 1)]
    assert trace.untraced_tool_calls == []
    assert trace.totals.runs == 2
    assert trace.totals.wall_time_ms == 215
    assert trace.totals.cost_usd == pytest.approx(0.0004)
    assert trace.totals.known_cost_usd == pytest.approx(0.0004)
    assert trace.totals.total_tokens == 180


def test_mock_calls_cost_zero_not_unknown() -> None:
    rows = TraceRows(
        runs=[],
        steps=[],
        llm_calls=[call_row("classify", cost_usd=Decimal(0), cost_source="mock", is_mock=True)],
        ticket_tools=[],
    )

    assert build_trace(TICKET_ID, rows).totals.cost_usd == 0.0


def test_a_ticket_without_calls_has_zero_totals_and_no_wall_time() -> None:
    trace = build_trace(TICKET_ID, TraceRows(runs=[], steps=[], llm_calls=[], ticket_tools=[]))

    assert trace.totals.llm_calls == 0
    assert trace.totals.cost_usd == 0.0
    assert trace.totals.wall_time_ms is None
    assert trace.untraced_llm_calls == []


def test_a_successful_real_call_without_usage_or_price_makes_the_cost_unknown() -> None:
    unpriced = call_row(
        "classify",
        prompt_tokens=None,
        completion_tokens=None,
        total_tokens=None,
        cost_usd=None,
        cost_source=None,
    )
    failed = unpriced | {"id": uuid4(), "status": "error", "error_type": "Timeout"}

    only_failed = build_trace(TICKET_ID, TraceRows([], [], [call_row("draft"), failed], []))
    with_unpriced = build_trace(TICKET_ID, TraceRows([], [], [call_row("draft"), unpriced], []))

    assert only_failed.totals.cost_usd == pytest.approx(0.0001)
    assert only_failed.totals.calls_without_cost == 0
    assert with_unpriced.totals.cost_usd is None
    assert with_unpriced.totals.known_cost_usd == pytest.approx(0.0001)
    assert with_unpriced.totals.calls_without_cost == 1


@pytest.mark.asyncio
async def test_each_step_is_published_when_it_starts_and_when_it_ends() -> None:
    seen: list[tuple[str, str, int | None]] = []

    async def sink(run: RunTrace, step: StepTrace) -> None:
        seen.append((step.step, step.status, step.seq))

    run = new_run()
    run.step_sink = sink
    with run_scope(run):
        await make_agent().start(ORDER_STATUS)

    assert seen[:4] == [
        ("classify", "running", 0),
        ("classify", "ok", 0),
        ("lookup_order", "running", 1),
        ("lookup_order", "ok", 1),
    ]
    assert len(seen) == 2 * len(AUTO_APPROVED_STEPS)


def test_live_calls_of_an_unwritten_step_show_under_their_running_run() -> None:
    running, finished = uuid4(), uuid4()
    rows = TraceRows(
        runs=[
            run_row(finished, status="failed", error_type="LLMError"),
            run_row(running, "reprocess", status="running", duration_ms=None),
        ],
        steps=[step_row(running, 0, "classify")],
        llm_calls=[
            call_row("classify", running, "classify"),
            call_row("draft", running, "draft_reply"),
            call_row("draft", finished, "draft_reply"),
        ],
        ticket_tools=[],
    )

    trace = build_trace(TICKET_ID, rows)

    live = trace.runs[1]
    assert [(s.step, s.status, s.duration_ms) for s in live.steps] == [
        ("classify", "ok", 10),
        ("draft_reply", "running", None),
    ]
    assert len(live.steps[1].llm_calls) == 1
    assert [(g.purpose, len(g.llm_calls)) for g in trace.untraced_llm_calls] == [("draft", 1)]

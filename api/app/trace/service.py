from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Any
from uuid import UUID

from psycopg_pool import AsyncConnectionPool

from app.agent.schemas import (
    CHECK_DOCUMENT_ORDER_TOOL,
    FIND_ORDERS_TOOL,
    LOOKUP_ORDER_TOOL,
    SEARCH_POLICIES_TOOL,
)
from app.llm.call_log import Purpose
from app.trace import repository
from app.trace.context import StepName
from app.trace.models import (
    TicketTrace,
    TraceLLMCall,
    TraceRun,
    TraceStep,
    TraceToolCall,
    TraceTotals,
    UntracedLLMCalls,
    UntracedToolCall,
)

POOL_TIMEOUT_SECONDS = 5.0

STEP_OF_PURPOSE: dict[Purpose, StepName] = {
    "classify": "classify",
    "draft": "draft_reply",
    "embed": "search_policies",
    "document_extraction": "read_documents",
}
STEP_OF_TOOL: dict[str, StepName] = {
    LOOKUP_ORDER_TOOL: "lookup_order",
    FIND_ORDERS_TOOL: "lookup_order",
    SEARCH_POLICIES_TOOL: "search_policies",
    CHECK_DOCUMENT_ORDER_TOOL: "lookup_order",
}
PROCESSING_KINDS = frozenset({"process", "reprocess"})


class TraceTicketNotFound(LookupError):
    pass


@dataclass(frozen=True)
class StoredCall:
    run_id: UUID | None
    step: StepName | None
    call: TraceLLMCall


@dataclass(frozen=True)
class TraceRows:
    runs: list[dict[str, Any]]
    steps: list[dict[str, Any]]
    llm_calls: list[dict[str, Any]]
    ticket_tools: list[str]


async def get_trace(pool: AsyncConnectionPool, ticket_id: UUID) -> TicketTrace:
    async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
        await conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        if not await repository.ticket_exists(conn, ticket_id):
            raise TraceTicketNotFound(str(ticket_id))
        rows = TraceRows(
            runs=await repository.runs_for_ticket(conn, ticket_id),
            steps=await repository.steps_for_ticket(conn, ticket_id),
            llm_calls=await repository.llm_calls_for_ticket(conn, ticket_id),
            ticket_tools=await repository.ticket_tool_names(conn, ticket_id),
        )
    return build_trace(ticket_id, rows)


def build_trace(ticket_id: UUID, rows: TraceRows) -> TicketTrace:
    calls = [stored_call(row) for row in rows.llm_calls]
    calls_by_step: dict[tuple[UUID, StepName], list[TraceLLMCall]] = defaultdict(list)
    for stored in calls:
        if stored.run_id is not None and stored.step is not None:
            calls_by_step[(stored.run_id, stored.step)].append(stored.call)

    steps_by_run: dict[UUID, list[TraceStep]] = defaultdict(list)
    placed: set[tuple[UUID, StepName]] = set()
    for row in rows.steps:
        key = (row["run_id"], row["step"])
        step_calls = [] if key in placed else calls_by_step.get(key, [])
        placed.add(key)
        steps_by_run[row["run_id"]].append(trace_step(row, step_calls))

    running = {row["id"] for row in rows.runs if row["status"] == "running"}
    for (run_id, step), step_calls in calls_by_step.items():
        if run_id in running and (run_id, step) not in placed:
            placed.add((run_id, step))
            steps_by_run[run_id].append(unwritten_step(step, step_calls))

    runs = [TraceRun(**row, steps=steps_by_run.get(row["id"], [])) for row in rows.runs]
    untraced = [stored for stored in calls if (stored.run_id, stored.step) not in placed]
    return TicketTrace(
        ticket_id=ticket_id,
        timings_available=bool(runs),
        runs=runs,
        untraced_llm_calls=group_by_purpose(untraced),
        untraced_tool_calls=untraced_tools(runs, rows.ticket_tools),
        totals=totals(runs, [stored.call for stored in calls]),
    )


def unwritten_step(step: StepName, llm_calls: list[TraceLLMCall]) -> TraceStep:
    return TraceStep(
        step=step,
        started_at=min(call.recorded_at for call in llm_calls),
        duration_ms=None,
        status="running",
        error_type=None,
        llm_calls=llm_calls,
        tool_calls=[],
    )


def stored_call(row: dict[str, Any]) -> StoredCall:
    fields = dict(row)
    run_id = fields.pop("run_id")
    step = fields.pop("step")
    return StoredCall(run_id=run_id, step=step, call=TraceLLMCall.model_validate(fields))


def trace_step(row: dict[str, Any], llm_calls: list[TraceLLMCall]) -> TraceStep:
    return TraceStep(
        step=row["step"],
        started_at=row["started_at"],
        duration_ms=row["duration_ms"],
        status=row["status"],
        error_type=row["error_type"],
        llm_calls=llm_calls,
        tool_calls=[TraceToolCall.model_validate(call) for call in row["tool_calls"]],
    )


def group_by_purpose(calls: Sequence[StoredCall]) -> list[UntracedLLMCalls]:
    groups: dict[Purpose, list[TraceLLMCall]] = {}
    for stored in calls:
        groups.setdefault(stored.call.purpose, []).append(stored.call)
    return [
        UntracedLLMCalls(purpose=purpose, step=STEP_OF_PURPOSE.get(purpose), llm_calls=members)
        for purpose, members in groups.items()
    ]


def untraced_tools(runs: Sequence[TraceRun], tools: Sequence[str]) -> list[UntracedToolCall]:
    if any(run.kind in PROCESSING_KINDS for run in runs):
        return []
    return [
        UntracedToolCall(tool=tool, step=STEP_OF_TOOL[tool])
        for tool in tools
        if tool in STEP_OF_TOOL
    ]


def totals(runs: Sequence[TraceRun], calls: Sequence[TraceLLMCall]) -> TraceTotals:
    durations = [run.duration_ms for run in runs if run.duration_ms is not None]
    without_cost = sum(1 for call in calls if unknown_cost(call))
    known_cost = sum(
        (Decimal(str(call.cost_usd)) for call in calls if call.cost_usd is not None), Decimal(0)
    )
    return TraceTotals(
        runs=len(runs),
        wall_time_ms=sum(durations) if durations else None,
        llm_calls=len(calls),
        llm_errors=sum(1 for call in calls if call.status != "ok"),
        llm_latency_ms=sum(call.latency_ms for call in calls),
        prompt_tokens=sum(call.prompt_tokens or 0 for call in calls),
        completion_tokens=sum(call.completion_tokens or 0 for call in calls),
        total_tokens=sum(call.total_tokens or 0 for call in calls),
        tokens_estimated=any(call.tokens_estimated for call in calls),
        cost_usd=None if without_cost else float(known_cost),
        known_cost_usd=float(known_cost),
        calls_without_cost=without_cost,
    )


def unknown_cost(call: TraceLLMCall) -> bool:
    if call.cost_usd is not None:
        return False
    return call.prompt_tokens is not None or call.status == "ok"

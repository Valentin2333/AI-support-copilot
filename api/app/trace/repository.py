from dataclasses import asdict
from typing import Any, LiteralString, cast
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.trace.context import RunKind, RunTrace, StepTrace

UPSERT_RUN_SQL = """
INSERT INTO agent_runs (id, ticket_id, kind, status, error_type, started_at, duration_ms)
VALUES (
    %(id)s, %(ticket_id)s,
    CASE
        WHEN %(kind)s = 'resume' THEN 'resume'
        WHEN EXISTS (
            SELECT 1 FROM agent_runs
            WHERE ticket_id = %(ticket_id)s AND kind <> 'resume' AND started_at < %(started_at)s
        ) THEN 'reprocess'
        ELSE 'process'
    END,
    %(status)s, %(error_type)s, %(started_at)s, %(duration_ms)s)
ON CONFLICT (id) DO UPDATE
SET status = EXCLUDED.status, error_type = EXCLUDED.error_type, duration_ms = EXCLUDED.duration_ms
RETURNING kind
"""

CLOSE_ABANDONED_STEPS_SQL = """
UPDATE agent_steps
SET status = 'error', error_type = 'Abandoned', duration_ms = 0
WHERE status = 'running'
  AND run_id IN (SELECT id FROM agent_runs WHERE ticket_id = %(ticket_id)s AND status = 'running')
"""

CLOSE_ABANDONED_SQL = """
UPDATE agent_runs AS r
SET status = 'failed',
    error_type = 'Abandoned',
    duration_ms = coalesce(
        (SELECT greatest(0, round(extract(epoch FROM max(c.created_at) - r.started_at) * 1000))
         FROM llm_calls AS c WHERE c.run_id = r.id),
        0)
WHERE r.ticket_id = %(ticket_id)s AND r.status = 'running'
"""

RELINK_CALLS_SQL = """
UPDATE llm_calls
SET run_id = %(run_id)s
WHERE ticket_id = %(ticket_id)s
  AND run_id IS NULL
  AND step IS NOT NULL
  AND created_at >= %(started_at)s
"""

INSERT_STEP_SQL = """
INSERT INTO agent_steps (run_id, seq, step, started_at, duration_ms, status, error_type, tool_calls)
VALUES (%(run_id)s, %(seq)s, %(step)s, %(started_at)s, %(duration_ms)s, %(status)s,
        %(error_type)s, %(tool_calls)s)
ON CONFLICT (run_id, seq) DO UPDATE
SET started_at = EXCLUDED.started_at, duration_ms = EXCLUDED.duration_ms,
    status = EXCLUDED.status, error_type = EXCLUDED.error_type, tool_calls = EXCLUDED.tool_calls
"""

RUNS_SQL = """
SELECT id, kind, status, error_type, started_at, duration_ms
FROM agent_runs
WHERE ticket_id = %(ticket_id)s
ORDER BY started_at, id
"""

STEPS_SQL = """
SELECT s.run_id, s.seq, s.step, s.started_at, s.duration_ms, s.status, s.error_type, s.tool_calls
FROM agent_steps AS s
JOIN agent_runs AS r ON r.id = s.run_id
WHERE r.ticket_id = %(ticket_id)s
ORDER BY s.run_id, s.seq
"""

LLM_CALLS_SQL = """
SELECT id, run_id, step, purpose, model_requested, model_used, provider, attempt, fallback_used,
       status, error_type, latency_ms, prompt_tokens, completion_tokens, total_tokens,
       tokens_estimated, cost_usd, cost_source, is_mock, created_at AS recorded_at
FROM llm_calls
WHERE ticket_id = %(ticket_id)s
ORDER BY created_at, attempt, id
"""

TICKET_TOOLS_SQL = """
SELECT coalesce(array_agg(call ->> 'tool' ORDER BY position), '{}') AS tools
FROM tickets, jsonb_array_elements(tickets.tool_calls) WITH ORDINALITY AS calls(call, position)
WHERE tickets.id = %(ticket_id)s
"""


async def close_abandoned_runs(conn: AsyncConnection, ticket_id: UUID) -> None:
    await conn.execute(CLOSE_ABANDONED_STEPS_SQL, {"ticket_id": ticket_id})
    await conn.execute(CLOSE_ABANDONED_SQL, {"ticket_id": ticket_id})


async def relink_calls(conn: AsyncConnection, run: RunTrace) -> None:
    await conn.execute(
        RELINK_CALLS_SQL,
        {"run_id": run.id, "ticket_id": run.ticket_id, "started_at": run.started_at},
    )


async def upsert_run(conn: AsyncConnection, run: RunTrace) -> RunKind:
    cursor = await conn.execute(
        UPSERT_RUN_SQL,
        {
            "id": run.id,
            "ticket_id": run.ticket_id,
            "kind": run.kind,
            "status": run.status,
            "error_type": run.error_type,
            "started_at": run.started_at,
            "duration_ms": run.duration_ms,
        },
    )
    row = await cursor.fetchone()
    return cast(RunKind, row[0]) if row else run.kind


async def insert_steps(conn: AsyncConnection, run_id: UUID, steps: list[StepTrace]) -> None:
    if not steps:
        return
    async with conn.cursor() as cur:
        await cur.executemany(INSERT_STEP_SQL, [step_params(run_id, step) for step in steps])


async def upsert_step(conn: AsyncConnection, run_id: UUID, step: StepTrace) -> None:
    await conn.execute(INSERT_STEP_SQL, step_params(run_id, step))


def step_params(run_id: UUID, step: StepTrace) -> dict[str, Any]:
    tool_calls = [
        {**asdict(call), "started_at": call.started_at.isoformat()} for call in step.tool_calls
    ]
    return {
        "run_id": run_id,
        "seq": step.seq,
        "step": step.step,
        "started_at": step.started_at,
        "duration_ms": step.duration_ms,
        "status": step.status,
        "error_type": step.error_type,
        "tool_calls": Jsonb(tool_calls),
    }


async def ticket_exists(conn: AsyncConnection, ticket_id: UUID) -> bool:
    cursor = await conn.execute(
        "SELECT EXISTS (SELECT 1 FROM tickets WHERE id = %(id)s)", {"id": ticket_id}
    )
    row = await cursor.fetchone()
    return bool(row and row[0])


async def runs_for_ticket(conn: AsyncConnection, ticket_id: UUID) -> list[dict[str, Any]]:
    return await _fetch_all(conn, RUNS_SQL, ticket_id)


async def steps_for_ticket(conn: AsyncConnection, ticket_id: UUID) -> list[dict[str, Any]]:
    return await _fetch_all(conn, STEPS_SQL, ticket_id)


async def llm_calls_for_ticket(conn: AsyncConnection, ticket_id: UUID) -> list[dict[str, Any]]:
    return await _fetch_all(conn, LLM_CALLS_SQL, ticket_id)


async def ticket_tool_names(conn: AsyncConnection, ticket_id: UUID) -> list[str]:
    rows = await _fetch_all(conn, TICKET_TOOLS_SQL, ticket_id)
    return [tool for tool in rows[0]["tools"] if tool] if rows else []


async def _fetch_all(
    conn: AsyncConnection, query: LiteralString, ticket_id: UUID
) -> list[dict[str, Any]]:
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(query, {"ticket_id": ticket_id})
        return await cur.fetchall()

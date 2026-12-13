import logging
from uuid import UUID

from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from app.trace import repository
from app.trace.context import RunTrace, StepSink, StepTrace

logger = logging.getLogger(__name__)

POOL_TIMEOUT_SECONDS = 2.0
START_ATTEMPTS = 2


async def start_processing_run(pool: AsyncConnectionPool, ticket_id: UUID) -> RunTrace:
    run = RunTrace(ticket_id=ticket_id, kind="process")
    for attempt in range(1, START_ATTEMPTS + 1):
        try:
            async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
                await repository.close_abandoned_runs(conn, ticket_id)
                run.kind = await repository.upsert_run(conn, run)
        except Exception as error:
            logger.warning(
                "Could not start the trace of ticket %s (attempt %d): %s",
                ticket_id,
                attempt,
                type(error).__name__,
            )
            continue
        run.step_sink = live_step_writer(pool)
        return run
    return run


def live_step_writer(pool: AsyncConnectionPool) -> StepSink:
    async def write(run: RunTrace, step: StepTrace) -> None:
        try:
            async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
                await repository.upsert_step(conn, run.id, step)
        except Exception as error:
            run.step_sink = None
            logger.warning(
                "Could not write a step of ticket %s; the rest is saved when the run ends: %s",
                run.ticket_id,
                type(error).__name__,
            )

    return write


async def save_run(pool: AsyncConnectionPool, run: RunTrace) -> None:
    try:
        async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
            await write_run(conn, run)
        run.persisted = True
    except Exception as error:
        logger.warning(
            "Could not save the trace of ticket %s: %s", run.ticket_id, type(error).__name__
        )


async def save_run_within(conn: AsyncConnection, run: RunTrace) -> None:
    try:
        async with conn.transaction():
            await write_run(conn, run)
        run.persisted = True
    except Exception as error:
        run.persisted = False
        logger.warning(
            "Could not save the trace of ticket %s with it: %s",
            run.ticket_id,
            type(error).__name__,
        )


async def write_run(conn: AsyncConnection, run: RunTrace) -> None:
    run.kind = await repository.upsert_run(conn, run)
    await repository.insert_steps(conn, run.id, run.steps)
    await repository.relink_calls(conn, run)

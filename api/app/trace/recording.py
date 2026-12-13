import logging
from uuid import UUID

from psycopg_pool import AsyncConnectionPool

from app.trace import repository
from app.trace.context import RunKind, RunTrace

logger = logging.getLogger(__name__)

POOL_TIMEOUT_SECONDS = 2.0


async def start_processing_run(pool: AsyncConnectionPool, ticket_id: UUID) -> RunTrace:
    try:
        async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            kind: RunKind = "reprocess" if await repository.has_runs(conn, ticket_id) else "process"
            run = RunTrace(ticket_id=ticket_id, kind=kind)
            await repository.upsert_run(conn, run)
            return run
    except Exception as error:
        logger.warning(
            "Could not start the trace of ticket %s: %s", ticket_id, type(error).__name__
        )
        return RunTrace(ticket_id=ticket_id, kind="process")


async def save_run(pool: AsyncConnectionPool, run: RunTrace) -> None:
    try:
        async with pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn, conn.transaction():
            await repository.upsert_run(conn, run)
            await repository.insert_steps(conn, run.id, run.steps)
    except Exception as error:
        logger.warning(
            "Could not save the trace of ticket %s: %s", run.ticket_id, type(error).__name__
        )

import asyncio
import logging
from collections.abc import Coroutine
from typing import Any
from uuid import UUID

from psycopg_pool import AsyncConnectionPool

from app.agent.graph import TicketAgent
from app.tickets import service

logger = logging.getLogger(__name__)

SHUTDOWN_GRACE_SECONDS = 5.0
RECOVERY_POOL_TIMEOUT_SECONDS = 30.0


class IntakeRunner:
    def __init__(
        self,
        pool: AsyncConnectionPool,
        agent: TicketAgent,
        max_concurrency: int,
        *,
        demo_mode: bool,
    ) -> None:
        self._pool = pool
        self._agent = agent
        self._demo_mode = demo_mode
        self._slots = asyncio.Semaphore(max_concurrency)
        self._tasks: set[asyncio.Task[None]] = set()
        self._scheduled: set[UUID] = set()
        self._again: set[UUID] = set()
        self._closed = False

    @property
    def is_closing(self) -> bool:
        return self._closed

    def schedule(self, ticket_id: UUID) -> bool:
        if self._closed:
            return False
        if ticket_id in self._scheduled:
            self._again.add(ticket_id)
            return False
        self._scheduled.add(ticket_id)
        self._start(self._process(ticket_id), name=f"process-ticket-{ticket_id}")
        return True

    def recover_in_background(self) -> None:
        self._start(self._recover(), name="recover-received-tickets")

    async def wait_idle(self) -> None:
        while self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)

    async def close(self, grace_seconds: float = SHUTDOWN_GRACE_SECONDS) -> None:
        self._closed = True
        if not self._tasks:
            return
        _, still_running = await asyncio.wait(set(self._tasks), timeout=grace_seconds)
        for task in still_running:
            task.cancel()
        await asyncio.gather(*still_running, return_exceptions=True)
        if still_running:
            logger.warning("Cancelled %d ticket runs at shutdown", len(still_running))

    def _start(self, coroutine: Coroutine[Any, Any, None], name: str) -> None:
        task = asyncio.create_task(coroutine, name=name)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _process(self, ticket_id: UUID) -> None:
        try:
            async with self._slots:
                if self._closed:
                    return
                await service.process_ticket(
                    self._pool, self._agent, ticket_id, demo_mode=self._demo_mode
                )
        except Exception as error:
            logger.error(
                "Background processing of ticket %s failed: %s", ticket_id, type(error).__name__
            )
        finally:
            self._scheduled.discard(ticket_id)
            if ticket_id in self._again:
                self._again.discard(ticket_id)
                self.schedule(ticket_id)

    async def _sweep_document_bytes(self) -> None:
        try:
            deleted = await service.sweep_document_bytes(
                self._pool, wait_seconds=RECOVERY_POOL_TIMEOUT_SECONDS
            )
        except Exception as error:
            logger.warning("Could not delete old attachment files (%s)", type(error).__name__)
            return
        if deleted:
            logger.info("Deleted %d attachment files older than the retention period", deleted)

    async def _recover(self) -> None:
        try:
            ticket_ids = await service.unprocessed_webhook_tickets(
                self._pool, wait_seconds=RECOVERY_POOL_TIMEOUT_SECONDS
            )
        except Exception as error:
            logger.warning(
                "Could not look for unprocessed tickets at startup (%s); run "
                "`python -m app.tickets.process_pending` once the database is up",
                type(error).__name__,
            )
            return
        await self._sweep_document_bytes()
        scheduled = sum(self.schedule(ticket_id) for ticket_id in ticket_ids)
        if scheduled:
            logger.info("Scheduled %d unprocessed tickets left from an earlier run", scheduled)

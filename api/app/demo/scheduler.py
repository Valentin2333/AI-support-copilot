import asyncio
import logging
from collections.abc import Awaitable, Callable
from contextlib import suppress
from datetime import datetime

import psycopg

from app.analytics.scheduler import Clock, Sleep, next_run_at, utc_now
from app.demo.reset import ResetResult

logger = logging.getLogger(__name__)

JOB_TIMEOUT_S = 900.0

ResetJob = Callable[[], Awaitable[ResetResult]]


class DemoResetScheduler:
    def __init__(
        self,
        job: ResetJob,
        *,
        hour_utc: int,
        clock: Clock = utc_now,
        sleep: Sleep = asyncio.sleep,
        job_timeout_s: float = JOB_TIMEOUT_S,
    ) -> None:
        self.job = job
        self.hour_utc = hour_utc
        self.clock = clock
        self.sleep = sleep
        self.job_timeout_s = job_timeout_s
        self._task: asyncio.Task[None] | None = None

    def next_reset_at(self) -> datetime:
        return next_run_at(self.clock(), self.hour_utc)

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self.run_forever(), name="demo-reset-scheduler")

    async def close(self) -> None:
        task, self._task = self._task, None
        if task is None:
            return
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task

    async def run_forever(self) -> None:
        while True:
            await self.sleep_until(self.next_reset_at())
            await self.run_once()

    async def sleep_until(self, target: datetime) -> None:
        while (now := self.clock()) < target:
            await self.sleep((target - now).total_seconds())

    async def run_once(self) -> ResetResult | None:
        try:
            async with asyncio.timeout(self.job_timeout_s):
                result = await self.job()
        except TimeoutError:
            logger.warning("Demo reset timed out after %.0f s", self.job_timeout_s)
            return None
        except psycopg.Error as error:
            logger.warning(
                "Demo reset failed on the database: %s (SQLSTATE %s)",
                type(error).__name__,
                error.sqlstate or "none",
            )
            return None
        except Exception:
            logger.warning("Demo reset failed", exc_info=True)
            return None
        log_result(result)
        return result


def log_result(result: ResetResult) -> None:
    if not result.ran:
        return
    if result.seeded_tickets is None:
        logger.warning(
            "Demo reset deleted %d tickets but did not re-seed: LLM_MOCK is false and "
            "DEMO_RESET_ALLOW_REAL_LLM is not true",
            result.deleted_tickets,
        )
        return
    logger.info(
        "Demo reset done: %d tickets deleted, %d seeded, %d weekly reports regenerated",
        result.deleted_tickets,
        result.seeded_tickets,
        len(result.reports),
    )

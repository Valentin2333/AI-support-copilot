import asyncio
import logging
from collections.abc import Awaitable, Callable
from contextlib import suppress
from datetime import UTC, date, datetime, time, timedelta

import psycopg
from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from app.analytics.service import generate_weekly_report
from app.analytics.store import unclosed_weeks
from app.analytics.weeks import due_weeks

logger = logging.getLogger(__name__)

REPORT_LOCK_ID = 7_301_006
POOL_TIMEOUT_S = 30.0
STARTUP_DELAY_S = 60.0
JOB_TIMEOUT_S = 300.0
STATEMENT_TIMEOUT = "SET LOCAL statement_timeout = '60s'"

Clock = Callable[[], datetime]
Sleep = Callable[[float], Awaitable[None]]
NightlyJob = Callable[[datetime], Awaitable[list[date]]]


def utc_now() -> datetime:
    return datetime.now(UTC)


def next_run_at(now: datetime, hour_utc: int) -> datetime:
    now = now.astimezone(UTC)
    today = datetime.combine(now.date(), time(hour=hour_utc), UTC)
    return today if now < today else today + timedelta(days=1)


class WeeklyReportScheduler:
    def __init__(
        self,
        job: NightlyJob,
        *,
        hour_utc: int,
        clock: Clock = utc_now,
        sleep: Sleep = asyncio.sleep,
        startup_delay_s: float = STARTUP_DELAY_S,
        job_timeout_s: float = JOB_TIMEOUT_S,
    ) -> None:
        self.job = job
        self.hour_utc = hour_utc
        self.clock = clock
        self.sleep = sleep
        self.startup_delay_s = startup_delay_s
        self.job_timeout_s = job_timeout_s
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self.run_forever(), name="weekly-report-scheduler")

    async def close(self) -> None:
        task, self._task = self._task, None
        if task is None:
            return
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task

    async def run_forever(self) -> None:
        await self.sleep_until(self.clock() + timedelta(seconds=self.startup_delay_s))
        await self.run_once()
        while True:
            await self.sleep_until(next_run_at(self.clock(), self.hour_utc))
            await self.run_once()

    async def sleep_until(self, target: datetime) -> None:
        while (now := self.clock()) < target:
            await self.sleep((target - now).total_seconds())

    async def run_once(self) -> list[date]:
        try:
            async with asyncio.timeout(self.job_timeout_s):
                weeks = await self.job(self.clock())
        except TimeoutError:
            logger.warning("Weekly report job timed out after %.0f s", self.job_timeout_s)
            return []
        except psycopg.Error as error:
            logger.warning(
                "Weekly report job failed on the database: %s (SQLSTATE %s)",
                type(error).__name__,
                error.sqlstate or "none",
            )
            return []
        except Exception:
            logger.warning("Weekly report job failed", exc_info=True)
            return []
        if weeks:
            logger.info("Weekly reports generated: %s", ", ".join(map(str, weeks)))
        return weeks


async def run_nightly_reports(
    pool: AsyncConnectionPool, now: datetime, *, grace_days: int
) -> list[date]:
    async with pool.connection(timeout=POOL_TIMEOUT_S) as conn, conn.transaction():
        await conn.execute(STATEMENT_TIMEOUT)
        if not await try_report_lock(conn):
            logger.info("Weekly report job skipped: another instance is running it")
            return []
        done: list[date] = []
        for window in due_weeks(now, grace_days, await unclosed_weeks(conn)):
            await generate_weekly_report(conn, window, grace_days=grace_days, now=now)
            done.append(window.start)
        return done


async def try_report_lock(conn: AsyncConnection) -> bool:
    cur = await conn.execute("SELECT pg_try_advisory_xact_lock(%s)", (REPORT_LOCK_ID,))
    row = await cur.fetchone()
    return bool(row and row[0])

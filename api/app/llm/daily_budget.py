import logging
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from typing import Protocol

from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from app.config import Settings
from app.llm.call_log import INVALID_OUTPUT_ERROR

logger = logging.getLogger(__name__)

UNPRICED_CALL_ESTIMATE_USD = 0.01
POOL_TIMEOUT_S = 2.0

SPENT_TODAY_SQL = """
SELECT coalesce(sum(cost_usd), 0)::float8 AS known_usd,
       count(*) FILTER (WHERE cost_usd IS NULL
                          AND (prompt_tokens IS NOT NULL
                               OR status IN ('ok', 'timeout')
                               OR error_type = %(invalid_output)s)) AS unpriced_calls
FROM llm_calls
WHERE NOT is_mock
  AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
"""


class DailyBudgetError(RuntimeError):
    pass


class DailyBudgetReached(DailyBudgetError):
    def __init__(self) -> None:
        super().__init__("daily LLM budget reached (resets at 00:00 UTC)")


class DailyBudgetUnknown(DailyBudgetError):
    def __init__(self) -> None:
        super().__init__("daily LLM budget could not be checked")


@dataclass(frozen=True)
class DailySpend:
    known_usd: float
    unpriced_calls: int

    @property
    def counted_usd(self) -> float:
        return self.known_usd + self.unpriced_calls * UNPRICED_CALL_ESTIMATE_USD


class SpendLedger(Protocol):
    async def spent_today(self) -> DailySpend: ...


class PostgresSpendLedger:
    def __init__(self, pool: AsyncConnectionPool) -> None:
        self.pool = pool

    async def spent_today(self) -> DailySpend:
        async with self.pool.connection(timeout=POOL_TIMEOUT_S) as conn:
            return await spent_today(conn)


async def spent_today(conn: AsyncConnection) -> DailySpend:
    cursor = await conn.execute(SPENT_TODAY_SQL, {"invalid_output": INVALID_OUTPUT_ERROR})
    row = await cursor.fetchone()
    if row is None:
        raise RuntimeError("the spend query returned no row")
    return DailySpend(known_usd=float(row[0]), unpriced_calls=int(row[1]))


_ledger: SpendLedger | None = None
_unmetered = False


@asynccontextmanager
async def daily_budget(ledger: SpendLedger) -> AsyncIterator[None]:
    global _ledger
    previous, _ledger = _ledger, ledger
    try:
        yield
    finally:
        _ledger = previous


@contextmanager
def unmetered() -> Iterator[None]:
    global _unmetered
    previous, _unmetered = _unmetered, True
    try:
        yield
    finally:
        _unmetered = previous


async def check_daily_budget(settings: Settings) -> None:
    if settings.llm_mock:
        return
    ledger = _ledger
    if ledger is None:
        if _unmetered:
            return
        logger.warning("A real LLM call was refused: no daily budget ledger is installed")
        raise DailyBudgetUnknown
    budget = settings.llm_daily_budget_usd
    if budget <= 0:
        raise DailyBudgetReached
    try:
        spend = await ledger.spent_today()
    except Exception as error:
        logger.warning("Could not read today's LLM spend: %s", type(error).__name__)
        raise DailyBudgetUnknown from error
    if spend.counted_usd >= budget:
        logger.warning("Daily LLM budget reached: a real LLM call was refused")
        raise DailyBudgetReached


def is_budget_reached(settings: Settings, spend: DailySpend) -> bool:
    if settings.llm_mock:
        return False
    return spend.counted_usd >= settings.llm_daily_budget_usd


def next_budget_reset(now: datetime) -> datetime:
    today = datetime.combine(now.astimezone(UTC).date(), time(), UTC)
    return today + timedelta(days=1)

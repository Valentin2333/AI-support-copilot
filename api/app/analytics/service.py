import asyncio
from datetime import UTC, datetime

from psycopg import AsyncConnection

from app.analytics.extract import WeekData, extract_week
from app.analytics.models import WeeklyMetrics
from app.analytics.render import render_markdown
from app.analytics.store import save_report
from app.analytics.transform import build_metrics
from app.analytics.weeks import WeekWindow


async def generate_weekly_report(
    conn: AsyncConnection, window: WeekWindow, *, grace_days: int, now: datetime | None = None
) -> tuple[WeeklyMetrics, str]:
    generated_at = (now or datetime.now(UTC)).astimezone(UTC)
    async with conn.transaction():
        data = await extract_week(conn, window)
        metrics, markdown = await asyncio.to_thread(
            build_report, data, window, generated_at, grace_days
        )
        await save_report(conn, metrics, markdown)
    return metrics, markdown


def build_report(
    data: WeekData, window: WeekWindow, generated_at: datetime, grace_days: int
) -> tuple[WeeklyMetrics, str]:
    metrics = build_metrics(
        data.tickets,
        data.calls,
        previous_week_tickets=data.previous_week_tickets,
        window=window,
        generated_at=generated_at,
        grace_days=grace_days,
    )
    return metrics, render_markdown(metrics)

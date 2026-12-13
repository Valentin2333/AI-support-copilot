import logging
from datetime import datetime

import psycopg
from fastapi import APIRouter, Request
from psycopg_pool import AsyncConnectionPool, PoolTimeout
from pydantic import BaseModel, ConfigDict, Field

from app.analytics.scheduler import next_run_at, utc_now
from app.auth.dashboard import DASHBOARD_ACCESS, DASHBOARD_RESPONSES
from app.config import Settings
from app.documents.models import (
    MAX_ATTACHMENT_BYTES,
    MAX_ATTACHMENTS,
    MAX_IMAGE_PIXELS,
    MAX_PDF_PAGES,
    MAX_TOTAL_ATTACHMENT_BYTES,
)
from app.documents.samples import sample_manifest
from app.llm.daily_budget import DailySpend, is_budget_reached, next_budget_reset, spent_today

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/dashboard",
    tags=["dashboard"],
    dependencies=[DASHBOARD_ACCESS],
    responses=DASHBOARD_RESPONSES,
)

POOL_TIMEOUT_S = 2.0


class LLMBudget(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "The daily LLM budget (LLM_DAILY_BUDGET_USD) and today's spend against it."
            )
        },
    )

    daily_budget_usd: float = Field(description="0 allows no real LLM call at all.")
    applies: bool = Field(description="False in mock mode: mock calls cost nothing.")
    spent_today_usd: float | None = Field(
        description="Real calls since 00:00 UTC: known costs plus an estimate for calls "
        "without a known price. Null in mock mode (not read) or when the database could "
        "not be read."
    )
    unpriced_calls_today: int | None = Field(
        description="Calls counted at the estimate because their price is unknown. Null "
        "when spent_today_usd is."
    )
    reached: bool | None = Field(
        description="True: real LLM calls are refused until resets_at. Always false in mock "
        "mode; null when the database could not be read."
    )
    resets_at: datetime = Field(description="The next 00:00 UTC.")


class AttachmentLimits(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"description": "What an email's attachments may be. Sizes in bytes."}
    )

    max_files: int = Field(description="Attachments per email.")
    max_file_bytes: int = Field(description="Decoded size of one attachment (5 MiB).")
    max_total_bytes: int = Field(description="Decoded size of all attachments (10 MiB).")
    max_pdf_pages: int = Field(description="Longer PDFs are stored as too_large, never read.")
    max_image_pixels: int = Field(description="Larger images are stored as too_large.")
    accepted_types: list[str] = Field(
        description="Read by the agent (decided by magic bytes); anything else is stored as "
        "unsupported."
    )
    uploads_allowed: bool = Field(
        description="False in demo mode: only built-in samples (sample_id) are accepted."
    )


class SampleSummary(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"description": "A built-in sample attachment for the test form."}
    )

    id: str = Field(description="Send as an attachment's sample_id.")
    title: str
    description: str = Field(description="What the sample demonstrates.")
    filename: str
    content_type: str


class DashboardConfig(BaseModel):
    auto_approve_threshold: float = Field(
        description="Classification confidence below this always goes to a person."
    )
    llm_mock: bool = Field(description="True: answers are deterministic mock output.")
    test_form_max_per_hour: int = Field(description="Test-form tickets allowed per hour.")
    test_form_max_per_day: int = Field(description="Test-form tickets allowed per 24 hours.")
    demo_mode: bool = Field(
        description="True: the API never emails a reply and resets the demo data daily."
    )
    demo_reset_at: datetime | None = Field(
        description="The next daily demo reset (UTC). Null unless demo_mode."
    )
    llm_budget: LLMBudget
    attachments: AttachmentLimits
    sample_documents: list[SampleSummary]


@router.get(
    "/config",
    description=(
        "Settings the dashboard needs: the approval threshold, mock and demo mode, "
        "the test form's caps, today's LLM budget, the attachment limits and the built-in "
        "sample documents."
    ),
)
async def dashboard_config(request: Request) -> DashboardConfig:
    settings: Settings = request.app.state.settings
    now = utc_now()
    reset_at = next_run_at(now, settings.demo_reset_hour_utc) if settings.demo_mode else None
    return DashboardConfig(
        auto_approve_threshold=settings.auto_approve_threshold,
        llm_mock=settings.llm_mock,
        test_form_max_per_hour=settings.test_form_max_per_hour,
        test_form_max_per_day=settings.test_form_max_per_day,
        demo_mode=settings.demo_mode,
        demo_reset_at=reset_at,
        llm_budget=llm_budget(settings, await spend_if_metered(request, settings), now),
        attachments=attachment_limits(settings),
        sample_documents=[
            SampleSummary.model_validate(sample.model_dump(exclude={"file"}))
            for sample in sample_manifest().values()
        ],
    )


def attachment_limits(settings: Settings) -> AttachmentLimits:
    return AttachmentLimits(
        max_files=MAX_ATTACHMENTS,
        max_file_bytes=MAX_ATTACHMENT_BYTES,
        max_total_bytes=MAX_TOTAL_ATTACHMENT_BYTES,
        max_pdf_pages=MAX_PDF_PAGES,
        max_image_pixels=MAX_IMAGE_PIXELS,
        accepted_types=["application/pdf", "image/png", "image/jpeg"],
        uploads_allowed=not settings.demo_mode,
    )


async def spend_if_metered(request: Request, settings: Settings) -> DailySpend | None:
    if settings.llm_mock:
        return None
    return await read_spend(request.app.state.pool)


async def read_spend(pool: AsyncConnectionPool) -> DailySpend | None:
    try:
        async with pool.connection(timeout=POOL_TIMEOUT_S) as conn:
            return await spent_today(conn)
    except (PoolTimeout, psycopg.Error) as error:
        logger.warning("Could not read today's LLM spend: %s", type(error).__name__)
        return None


def llm_budget(settings: Settings, spend: DailySpend | None, now: datetime) -> LLMBudget:
    return LLMBudget(
        daily_budget_usd=settings.llm_daily_budget_usd,
        applies=not settings.llm_mock,
        spent_today_usd=None if spend is None else round(spend.counted_usd, 6),
        unpriced_calls_today=None if spend is None else spend.unpriced_calls,
        reached=budget_reached(settings, spend),
        resets_at=next_budget_reset(now),
    )


def budget_reached(settings: Settings, spend: DailySpend | None) -> bool | None:
    if settings.llm_mock:
        return False
    if spend is None:
        return None
    return is_budget_reached(settings, spend)

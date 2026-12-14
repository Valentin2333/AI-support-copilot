from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql://copilot:copilot@127.0.0.1:5433/copilot"
    llm_mock: bool = True
    openrouter_api_key: SecretStr | None = None
    embedding_model: str = "openrouter/openai/text-embedding-3-small"
    llm_model: str = "openrouter/anthropic/claude-haiku-5.5"
    vision_model: str | None = None
    auto_approve_threshold: float = Field(default=0.85, ge=0.0, le=1.0)

    llm_call_deadline_s: float = Field(default=90.0, gt=0, le=900)
    llm_timeout_s: float = Field(default=45.0, gt=0, le=600)
    llm_max_retries: int = Field(default=2, ge=0, le=5)
    llm_backoff_base_s: float = Field(default=0.5, gt=0, le=60)
    llm_backoff_max_s: float = Field(default=8.0, gt=0, le=300)
    llm_fallback_model: str | None = None

    langfuse_public_key: SecretStr | None = None
    langfuse_secret_key: SecretStr | None = None
    langfuse_host: str | None = None

    webhook_secret: SecretStr | None = None
    outbox_secret: SecretStr | None = None
    test_form_secret: SecretStr | None = None
    webhook_tolerance_s: int = Field(default=300, ge=1, le=3600)
    webhook_max_body_bytes: int = Field(default=14 * 1024 * 1024, ge=1024, le=32 * 1024 * 1024)
    intake_max_concurrency: int = Field(default=2, ge=1, le=32)

    dashboard_api_token: SecretStr | None = None
    test_form_max_per_hour: int = Field(default=20, ge=0, le=10_000)
    test_form_max_per_day: int = Field(default=200, ge=0, le=100_000)

    reports_enabled: bool = True
    report_hour_utc: int = Field(default=2, ge=0, le=23)
    report_grace_days: int = Field(default=7, ge=0, le=60)

    llm_daily_budget_usd: float = Field(default=1.0, ge=0, le=1000)

    demo_mode: bool = False
    demo_reset_hour_utc: int = Field(default=3, ge=0, le=23)
    demo_reset_allow_real_llm: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()

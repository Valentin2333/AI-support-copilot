import asyncio
import importlib.util
import logging
import math
import os
from datetime import datetime
from typing import Any
from uuid import UUID

import litellm
from litellm.integrations.custom_logger import CustomLogger

from app.config import Settings
from app.llm.call_log import (
    INVALID_OUTPUT_ERROR,
    METADATA_KEY,
    CallStatus,
    CostSource,
    LLMCallRecord,
    Purpose,
    as_uuid,
    record_call,
    set_logger_metadata,
    take_invalid_output,
)
from app.llm.retry import is_timeout
from app.trace.context import STEP_NAMES

logger = logging.getLogger(__name__)

PROVIDER_COST_HEADER = "llm_provider-x-litellm-response-cost"
FLUSH_TIMEOUT_SECONDS = 5.0


class LLMCallCallback(CustomLogger):
    async def async_log_success_event(
        self, kwargs: dict[str, Any], response_obj: Any, start_time: datetime, end_time: datetime
    ) -> None:
        await self._record(kwargs, response_obj, start_time, end_time, failed=False)

    async def async_log_failure_event(
        self, kwargs: dict[str, Any], response_obj: Any, start_time: datetime, end_time: datetime
    ) -> None:
        await self._record(kwargs, response_obj, start_time, end_time, failed=True)

    async def _record(
        self,
        kwargs: dict[str, Any],
        response_obj: Any,
        start_time: datetime,
        end_time: datetime,
        *,
        failed: bool,
    ) -> None:
        try:
            if failed:
                call = failure_record(kwargs, start_time, end_time)
            else:
                call = success_record(kwargs, response_obj, start_time, end_time)
        except Exception as error:
            logger.warning("Could not read an LLM call for the log: %s", type(error).__name__)
            return
        await record_call(call)


def register_litellm_logging(settings: Settings) -> None:
    litellm.turn_off_message_logging = True
    if not any(isinstance(callback, LLMCallCallback) for callback in litellm.callbacks):
        litellm.callbacks.append(LLMCallCallback())
    enable_langfuse(settings)


async def flush_litellm_logging() -> None:
    try:
        from litellm.litellm_core_utils.logging_worker import GLOBAL_LOGGING_WORKER
        from litellm.responses.streaming_iterator import drain_logging_tasks

        async with asyncio.timeout(FLUSH_TIMEOUT_SECONDS):
            await drain_logging_tasks(timeout=FLUSH_TIMEOUT_SECONDS)
            await GLOBAL_LOGGING_WORKER.flush()
    except Exception as error:
        logger.warning("Could not flush LiteLLM's logging queue: %s", type(error).__name__)


def success_record(
    kwargs: dict[str, Any], response_obj: Any, start_time: datetime, end_time: datetime
) -> LLMCallRecord:
    meta = our_metadata(kwargs)
    model_requested = str(meta.get("model_requested") or kwargs.get("model") or "unknown")
    usage = getattr(response_obj, "usage", None)
    prompt_tokens = _int_or_none(getattr(usage, "prompt_tokens", None))
    completion_tokens = _int_or_none(getattr(usage, "completion_tokens", None))
    cost, source = call_cost(response_obj, model_requested, prompt_tokens, completion_tokens)
    fields = _common_fields(meta, kwargs, model_requested, start_time, end_time)
    invalid = take_invalid_output(fields["id"]) if "id" in fields else False
    return LLMCallRecord(
        **fields,
        status="error" if invalid else "ok",
        error_type=INVALID_OUTPUT_ERROR if invalid else None,
        model_used=_str_or_none(getattr(response_obj, "model", None)),
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=_int_or_none(getattr(usage, "total_tokens", None)),
        cost_usd=cost,
        cost_source=source,
    )


def failure_record(
    kwargs: dict[str, Any], start_time: datetime, end_time: datetime
) -> LLMCallRecord:
    meta = our_metadata(kwargs)
    model_requested = str(meta.get("model_requested") or kwargs.get("model") or "unknown")
    error = kwargs.get("exception")
    status: CallStatus = "timeout" if error is not None and is_timeout(error) else "error"
    return LLMCallRecord(
        **_common_fields(meta, kwargs, model_requested, start_time, end_time),
        status=status,
        error_type=type(error).__name__[:100] if error is not None else "UnknownError",
    )


def _common_fields(
    meta: dict[str, Any],
    kwargs: dict[str, Any],
    model_requested: str,
    start_time: datetime,
    end_time: datetime,
) -> dict[str, Any]:
    purpose: Purpose = meta.get("purpose", "other")
    fields: dict[str, Any] = {
        "purpose": purpose,
        "model_requested": model_requested,
        "provider": _str_or_none(
            kwargs.get("custom_llm_provider") or logging_payload(kwargs).get("custom_llm_provider")
        ),
        "ticket_id": _str_or_none(meta.get("ticket_id")),
        "run_id": as_uuid(_str_or_none(meta.get("run_id"))),
        "step": meta.get("step") if meta.get("step") in STEP_NAMES else None,
        "attempt": int(meta.get("attempt", 1)),
        "fallback_used": bool(meta.get("fallback_used", False)),
        "latency_ms": max(0, round((end_time - start_time).total_seconds() * 1000)),
    }
    if "id" in meta:
        fields["id"] = UUID(str(meta["id"]))
    return fields


def logging_payload(kwargs: dict[str, Any]) -> dict[str, Any]:
    payload = kwargs.get("standard_logging_object")
    return payload if isinstance(payload, dict) else {}


def our_metadata(kwargs: dict[str, Any]) -> dict[str, Any]:
    params = kwargs.get("litellm_params")
    metadata = params.get("metadata") if isinstance(params, dict) else None
    ours = metadata.get(METADATA_KEY) if isinstance(metadata, dict) else None
    return ours if isinstance(ours, dict) else {}


def call_cost(
    response_obj: Any, model: str, prompt_tokens: int | None, completion_tokens: int | None
) -> tuple[float | None, CostSource | None]:
    reported = provider_reported_cost(response_obj)
    if reported is not None:
        return reported, "provider"
    if model in litellm.model_cost and prompt_tokens is not None:
        prompt_cost, completion_cost = litellm.cost_per_token(
            model=model, prompt_tokens=prompt_tokens, completion_tokens=completion_tokens or 0
        )
        return prompt_cost + completion_cost, "price_map"
    return None, None


def provider_reported_cost(response_obj: Any) -> float | None:
    usage_cost = _cost_or_none(getattr(getattr(response_obj, "usage", None), "cost", None))
    if usage_cost is not None:
        return usage_cost
    hidden = getattr(response_obj, "_hidden_params", None)
    headers = hidden.get("additional_headers") if isinstance(hidden, dict) else None
    return _cost_or_none(headers.get(PROVIDER_COST_HEADER) if isinstance(headers, dict) else None)


def enable_langfuse(settings: Settings) -> bool:
    public_key, secret_key, host = (
        settings.langfuse_public_key,
        settings.langfuse_secret_key,
        settings.langfuse_host,
    )
    if not (public_key and secret_key and host) or settings.app_env == "test" or settings.llm_mock:
        return False
    if importlib.util.find_spec("langfuse") is None:
        logger.warning("LANGFUSE_* is set but the langfuse package is not installed; skipping")
        return False
    os.environ["LANGFUSE_PUBLIC_KEY"] = public_key.get_secret_value()
    os.environ["LANGFUSE_SECRET_KEY"] = secret_key.get_secret_value()
    os.environ["LANGFUSE_HOST"] = host
    set_logger_metadata(
        {"langfuse_masking_function": redact_for_langfuse, "mask_input": True, "mask_output": True}
    )
    for callbacks in (litellm.success_callback, litellm.failure_callback):
        if "langfuse" not in callbacks:
            callbacks.append("langfuse")
    return True


def redact_for_langfuse(value: object) -> str:
    return "[redacted]"


def _cost_or_none(value: Any) -> float | None:
    if isinstance(value, int | float) and not isinstance(value, bool) and 0 <= value < math.inf:
        return float(value)
    return None


def _int_or_none(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _str_or_none(value: Any) -> str | None:
    return value if isinstance(value, str) and value else None

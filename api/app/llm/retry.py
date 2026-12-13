import random

RETRYABLE_STATUS_CODES = frozenset({408, 429})
TRANSPORT_ERROR_NAMES = frozenset(
    {
        "TransportError",
        "ClientConnectionError",
        "ServerDisconnectedError",
    }
)
MAX_CAUSE_DEPTH = 10


def is_retryable(error: BaseException) -> bool:
    if isinstance(error, TimeoutError | ConnectionError) or is_timeout(error):
        return True
    if _is_api_connection_error(error):
        return _caused_by_transport_failure(error)
    status = getattr(error, "status_code", None)
    return isinstance(status, int) and (status in RETRYABLE_STATUS_CODES or status >= 500)


def is_timeout(error: BaseException) -> bool:
    return isinstance(error, TimeoutError) or getattr(error, "status_code", None) == 408


def backoff_delay(retry: int, base_s: float, max_s: float, rng: random.Random) -> float:
    ceiling = min(max_s, base_s * 2 ** (retry - 1))
    return rng.uniform(0, ceiling)


def _is_api_connection_error(error: BaseException) -> bool:
    return any(cls.__name__ == "APIConnectionError" for cls in type(error).__mro__)


def _caused_by_transport_failure(error: BaseException) -> bool:
    current = error.__cause__ or error.__context__
    for _ in range(MAX_CAUSE_DEPTH):
        if current is None:
            return False
        if isinstance(current, TimeoutError | ConnectionError):
            return True
        if any(cls.__name__ in TRANSPORT_ERROR_NAMES for cls in type(current).__mro__):
            return True
        current = current.__cause__ or current.__context__
    return False

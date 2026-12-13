import math
from collections.abc import Sequence


def to_pgvector(values: Sequence[float]) -> str:
    if not values:
        raise ValueError("a vector needs at least one dimension")
    if not all(math.isfinite(value) for value in values):
        raise ValueError("a vector cannot contain NaN or infinity")
    return "[" + ",".join(repr(float(value)) for value in values) + "]"


def is_zero_vector(values: Sequence[float]) -> bool:
    return not any(values)

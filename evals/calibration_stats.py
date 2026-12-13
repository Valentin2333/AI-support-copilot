from collections.abc import Sequence

import numpy as np
import pandas as pd
from pydantic import BaseModel

SCALE = (1, 2, 3, 4, 5)
BOOTSTRAP_RESAMPLES = 2000
BOOTSTRAP_MIN_DEFINED = 0.5


class Agreement(BaseModel):
    cases: int
    exact: float
    within_one: float
    mean_human: float
    mean_judge: float
    mean_difference: float
    spearman: float | None
    kappa: float | None
    kappa_low: float | None
    kappa_high: float | None


def agreement(human: Sequence[int], judge: Sequence[int], *, seed: int = 0) -> Agreement:
    h, j = as_scores(human), as_scores(judge)
    if len(h) != len(j) or len(h) == 0:
        raise ValueError("need the same, non-zero number of human and judge scores")
    gap = np.abs(j - h)
    varied = both_vary(h, j)
    low, high = kappa_interval(h, j, seed=seed) if varied else (None, None)
    return Agreement(
        cases=len(h),
        exact=float(np.mean(gap == 0)),
        within_one=float(np.mean(gap <= 1)),
        mean_human=float(np.mean(h)),
        mean_judge=float(np.mean(j)),
        mean_difference=float(np.mean(j - h)),
        spearman=spearman(h, j),
        kappa=quadratic_kappa(h, j) if varied else None,
        kappa_low=low,
        kappa_high=high,
    )


def as_scores(values: Sequence[int]) -> np.ndarray:
    scores = np.asarray(values, dtype=int)
    if scores.size and (scores.min() < SCALE[0] or scores.max() > SCALE[-1]):
        raise ValueError(f"scores must be between {SCALE[0]} and {SCALE[-1]}")
    return scores


def both_vary(a: np.ndarray, b: np.ndarray) -> bool:
    return len(np.unique(a)) > 1 and len(np.unique(b)) > 1


def spearman(a: Sequence[int] | np.ndarray, b: Sequence[int] | np.ndarray) -> float | None:
    rank_a = pd.Series(np.asarray(a, dtype=float)).rank(method="average").to_numpy()
    rank_b = pd.Series(np.asarray(b, dtype=float)).rank(method="average").to_numpy()
    if len(rank_a) < 2 or np.std(rank_a) == 0 or np.std(rank_b) == 0:
        return None
    return float(np.corrcoef(rank_a, rank_b)[0, 1])


def quadratic_kappa(a: Sequence[int] | np.ndarray, b: Sequence[int] | np.ndarray) -> float | None:
    levels = len(SCALE)
    first = np.asarray(a, dtype=int) - SCALE[0]
    second = np.asarray(b, dtype=int) - SCALE[0]
    observed = np.zeros((levels, levels))
    np.add.at(observed, (first, second), 1.0)
    observed /= observed.sum()
    expected = np.outer(observed.sum(axis=1), observed.sum(axis=0))
    rows, columns = np.indices((levels, levels))
    weights = (rows - columns) ** 2 / (levels - 1) ** 2
    chance = float((weights * expected).sum())
    if chance == 0:
        return None
    return 1.0 - float((weights * observed).sum()) / chance


def kappa_interval(
    human: np.ndarray, judge: np.ndarray, *, seed: int
) -> tuple[float | None, float | None]:
    rng = np.random.default_rng(seed)
    count = len(human)
    values = []
    for _ in range(BOOTSTRAP_RESAMPLES):
        picks = rng.integers(0, count, count)
        if not both_vary(human[picks], judge[picks]):
            continue
        value = quadratic_kappa(human[picks], judge[picks])
        if value is not None:
            values.append(value)
    if len(values) < BOOTSTRAP_RESAMPLES * BOOTSTRAP_MIN_DEFINED:
        return None, None
    low, high = np.percentile(values, [2.5, 97.5])
    return float(low), float(high)

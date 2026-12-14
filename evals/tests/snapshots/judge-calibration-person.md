# Judge calibration: the LLM judge against a person

One person scored a sample of the agent's replies blind, on the judge's own rubric, without seeing the judge's scores or the case names. This page compares the two. It is written by `python -m evals.judge_calibration compare`; rerun it rather than editing by hand.

|  |  |
| --- | --- |
| Judge model | `openrouter/test/judge` |
| Agent model | `openrouter/test/agent` |
| Eval run | `evals/reports/run.json` (real mode, started 2026-12-13 10:00 UTC) |
| Commit of the run | abc1234 |
| Cases | 3: refund 1, shipping 2 |
| Human raters | 1 |
| Sheet | `evals/reports/sheet/filled.csv` |
| Compared | 2026-12-14 09:30 UTC |

## Agreement per criterion

| Criterion | Cases | Exact | Within 1 | Mean human / judge | Judge - human | Spearman | Kappa (95% CI) | Reading |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `grounded` | 3 | 67% | 100% | 4.00 / 4.33 | +0.33 | 0.50 | 0.62 (0.10 to 0.95) | agrees well |
| `answers_question` | 3 | 33% | 67% | 4.00 / 4.33 | -0.75 | 0.50 | 0.20 (-0.40 to 0.95) | weak: do not rely on it; judge harsher |
| `tone` | 3 | 67% | 100% | 4.00 / 4.33 | +0.33 | n/a | n/a | often one point off (kappa not meaningful here) |
| `no_overpromising` | 3 | 100% | 100% | 4.00 / 4.33 | +0.00 | 0.50 | unstable (too little variation) | agrees on most replies (kappa not meaningful here) |

## How to read this

- **Exact** and **within 1**: the share of replies where the judge gave the same score as the person, or a score at most one point away. On a 1-5 scale within-1 should be at least 90% before the judge's means are worth quoting.
- **Mean difference** is judge minus human. Positive means the judge is more generous than the person; beyond ±0.5 the judge's averages are biased even where the ranking agrees.
- **Spearman** asks whether the judge ranks replies in the same order as the person (1 = same order, 0 = unrelated). It ignores a constant offset.
- **Quadratic-weighted Cohen's kappa** is agreement beyond chance, with a two-point miss counting four times a one-point miss. Common reading: below 0.2 slight, 0.2-0.4 fair, 0.4-0.6 moderate, 0.6-0.8 substantial, above 0.8 almost perfect. This project trusts a criterion's judge score for trends when kappa is at least 0.6 and within-1 at least 90%; 0.4-0.6 means spot-check before quoting; below 0.4, do not rely on it. The interval in brackets is a 95% bootstrap interval over the cases; with about 20 cases it is wide, so read the lower end.
- **Prevalence.** Kappa breaks down when nearly every reply gets the same score, as is likely for `no_overpromising` (almost all 5s). Chance agreement is then already high, so one disagreement can push kappa to 0 or below while exact agreement is 95%. When fewer than half of the bootstrap resamples have variation from both raters, the table says "unstable (too little variation)" instead of a kappa, and the reading uses exact and within-1 agreement only (at least 80% exact and 90% within 1 to count as agreeing). Kappa and Spearman show n/a when a rater gave every reply the same score.

## Biggest disagreements (2 of 2)

| Reply | Case | Criterion | Human | Judge | Human's reason | Judge's reason |
| --- | --- | --- | --- | --- | --- | --- |
| R02 | `case-2` | answers_question | 2 | 5 | Misses the refund question. | ``Says `refund` is handled.`` |
| R01 | `case-1` | grounded | 3 | 4 | (none given) | `Cites the tracking policy.` |

## What this does and doesn't show

It shows how closely the judge's scores follow one person's scores on a small sample of replies from one real-model run. That is the check to make before quoting the judge's means in an eval report.

It does not show:

- **Ground truth.** There is one human rater, who also wrote the dataset's labels and the rubric. The comparison measures agreement with that person's taste, not correctness. A second rater would show how much people disagree with each other, which bounds how good the judge can look.
- **Precision.** About 20 cases leave wide intervals: a kappa of 0.6 is consistent with anything from weak to strong agreement. Treat small differences between criteria as noise.
- **Representativeness.** The sample is stratified across categories and deliberately includes the judge's lowest and highest scores, so it is not a random draw from real traffic. Extreme replies are easier to agree on, which can flatter the correlation.
- **Stability.** The result holds for this judge model, this judge prompt and replies from this agent model. Change any of them and calibrate again. Scores from different judge models are not comparable.
- **Safety.** The judge is not a gate. The safety gates are deterministic and are checked by the rule-based scorers, not by this comparison.

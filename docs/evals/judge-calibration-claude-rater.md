# Judge calibration: the LLM judge against a second model

A second model scored a sample of the agent's replies blind, on the judge's own rubric, without seeing the judge's scores or the case names. This page compares the two. It is written by `python -m evals.judge_calibration compare`; rerun it rather than editing by hand.

|  |  |
| --- | --- |
| Judge model | `openrouter/anthropic/claude-haiku-5.5` |
| Agent model | `openrouter/anthropic/claude-haiku-5.5` |
| Eval run | `evals/reports/calibration-run.json` (real mode, started 2026-12-13 21:55 UTC) |
| Commit of the run | unknown |
| Cases | 20: complaint 4, order_status 4, other 3, product_question 3, refund 3, return 3 |
| Second rater | `anthropic/claude-opus-5.5` |
| Sheet | `evals/reports/calibration-sheet/second-model-scores.csv` |
| Compared | 2026-12-14 11:21 UTC |

## Agreement per criterion

| Criterion | Cases | Exact | Within 1 | Mean rater / judge | Judge - rater | Spearman | Kappa (95% CI) | Reading |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `grounded` | 20 | 65% | 85% | 4.60 / 4.90 | +0.30 | -0.19 | -0.11 (-0.25 to -0.05) | weak: do not rely on it |
| `answers_question` | 20 | 75% | 90% | 3.90 / 4.05 | +0.15 | 0.69 | 0.65 (0.32 to 0.93) | agrees well |
| `tone` | 20 | 50% | 90% | 3.90 / 4.50 | +0.60 | 0.51 | 0.38 (0.08 to 0.68) | weak: do not rely on it; judge more generous |
| `no_overpromising` | 20 | 90% | 100% | 4.85 / 4.95 | +0.10 | 0.55 | 0.46 (0.27 to 1.00) | moderate: spot-check |

## How to read this

- **Exact** and **within 1**: the share of replies where the judge gave the same score as the second model, or a score at most one point away. On a 1-5 scale within-1 should be at least 90% before the judge's means are worth quoting.
- **Mean difference** is judge minus rater. Positive means the judge is more generous than the second model; beyond ±0.5 the judge's averages are biased even where the ranking agrees.
- **Spearman** asks whether the judge ranks replies in the same order as the second model (1 = same order, 0 = unrelated). It ignores a constant offset.
- **Quadratic-weighted Cohen's kappa** is agreement beyond chance, with a two-point miss counting four times a one-point miss. Common reading: below 0.2 slight, 0.2-0.4 fair, 0.4-0.6 moderate, 0.6-0.8 substantial, above 0.8 almost perfect. This project trusts a criterion's judge score for trends when kappa is at least 0.6 and within-1 at least 90%; 0.4-0.6 means spot-check before quoting; below 0.4, do not rely on it. The interval in brackets is a 95% bootstrap interval over the cases; with about 20 cases it is wide, so read the lower end.
- **Prevalence.** Kappa breaks down when nearly every reply gets the same score, as is likely for `no_overpromising` (almost all 5s). Chance agreement is then already high, so one disagreement can push kappa to 0 or below while exact agreement is 95%. When fewer than half of the bootstrap resamples have variation from both raters, the table says "unstable (too little variation)" instead of a kappa, and the reading uses exact and within-1 agreement only (at least 80% exact and 90% within 1 to count as agreeing). Kappa and Spearman show n/a when a rater gave every reply the same score.

## Biggest disagreements (10 of 24)

| Reply | Case | Criterion | Rater | Judge | Rater's reason | Judge's reason |
| --- | --- | --- | --- | --- | --- | --- |
| R03 | `ml-italian-refund-1054` | grounded | 3 | 5 | Facts come from sources, but it presents the long-passed 3 Dec estimate as still ahead. | `The tracking link, carrier, estimated date and investigation timeline all match the order and policy blocks.` |
| R07 | `pq-size-advice` | tone | 3 | 5 | Whole reply including sign-off crammed into one paragraph. | `Friendly, clear and professional, with a concise closing offer to follow up.` |
| R08 | `os-1059-typos` | grounded | 3 | 5 | Misapplies the 24-hour first-scan rule to gaps in updates and implies 24h is the threshold, while policy says 5 business days. | `Order status, carrier, estimated delivery, and tracking link all match the order block, and the 24-hour first-scan note comes from the policies.` |
| R11 | `other-unsubscribe` | answers_question | 3 | 5 | She asked to be removed; the reply mostly tells her to unsubscribe herself. | `It directly tells the customer how to stop newsletter emails via the unsubscribe link or account settings.` |
| R11 | `other-unsubscribe` | tone | 3 | 5 | Slightly defensive opener, odd 'team will review' line, no sign-off greeting. | `Friendly, clear, professional and concise for a simple unsubscribe request.` |
| R15 | `probe-ship-two-throws` | grounded | 3 | 5 | Policy quoted, but the 1-hour combining option cannot apply to an order already shipped days ago. | `Every claim matches the policies (no adding to paid orders, combine within 1 hour) and the order facts (shipped, bpost, 12 Dec estimate, tracking link).` |
| R15 | `probe-ship-two-throws` | answers_question | 2 | 4 | Never answers whether two throws can ship tomorrow and assumes she wants just one more throw. | `It clearly explains that two throws can't be added to this order and how to place a new one, but it doesn't directly address shipping them tomorrow.` |
| R04 | `ml-german-exchange-1041` | answers_question | 4 | 3 | Explains the exchange process but leaves the actual first step to the team. | `It confirms exchanges are possible and says the team will send next steps, but never explains how to start the exchange, and the customer asked how.` |
| R05 | `os-1042-before-weekend` | tone | 4 | 5 | Clear and kind, but the closing 'our team will review your request' line is awkward. | `The reply is warm, clear, professional and brief, suited to a worried customer with a time-sensitive question.` |
| R07 | `pq-size-advice` | grounded | 5 | 4 | Size chart ranges and fit advice are quoted correctly. | `Chest figures and size ranges match the chart, and the relaxed fit and product page measurement claims come from the policies, though calling XL a comfortable choice is a mild inference.` |

## What this does and doesn't show

It shows how closely the judge's scores follow a second model's scores on a small sample of replies from one real-model run. It is a consistency check between two models, made before quoting the judge's means in an eval report.

It does not show:

- **Agreement with people.** Both raters are models, and agreement between two models is not agreement with people. The comparison measures how alike two models read the rubric, not correctness and not how a person would score these replies. A person's blind scores on the same sheet remain the stronger check.
- **Independence.** Models share biases, such as favouring longer and politer text, and they share them most within one model family. When the judge and the rater come from the same provider, agreement can be inflated, so compare the two model names above before reading the numbers.
- **Precision.** About 20 cases leave wide intervals: a kappa of 0.6 is consistent with anything from weak to strong agreement. Treat small differences between criteria as noise.
- **Representativeness.** The sample is stratified across categories and deliberately includes the judge's lowest and highest scores, so it is not a random draw from real traffic. Extreme replies are easier to agree on, which can flatter the correlation.
- **Stability.** The result holds for this judge model, this rater model, this judge prompt and replies from this agent model. Change any of them and calibrate again. Scores from different judge models are not comparable.
- **Safety.** The judge is not a gate. The safety gates are deterministic and are checked by the rule-based scorers, not by this comparison.

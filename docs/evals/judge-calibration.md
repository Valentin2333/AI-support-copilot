# Judge calibration: the LLM judge against a second model

A second model scored a sample of the agent's replies blind, on the judge's own rubric, without seeing the judge's scores or the case names. This page compares the two. It is written by `python -m evals.judge_calibration compare`; rerun it rather than editing by hand.

|  |  |
| --- | --- |
| Judge model | `openrouter/anthropic/claude-haiku-5.5` |
| Agent model | `openrouter/anthropic/claude-haiku-5.5` |
| Eval run | `evals/reports/calibration-run.json` (real mode, started 2026-12-13 21:55 UTC) |
| Commit of the run | unknown |
| Cases | 20: complaint 4, order_status 4, other 3, product_question 3, refund 3, return 3 |
| Second rater | `openai/sol-6.2 (ChatGPT, high reasoning)` |
| Sheet | `evals/reports/calibration-sheet/chatgpt-scores.csv` |
| Compared | 2026-12-14 11:21 UTC |

## Agreement per criterion

| Criterion | Cases | Exact | Within 1 | Mean rater / judge | Judge - rater | Spearman | Kappa (95% CI) | Reading |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `grounded` | 20 | 60% | 80% | 4.30 / 4.90 | +0.60 | -0.21 | -0.07 (-0.20 to -0.03) | weak: do not rely on it; judge more generous |
| `answers_question` | 20 | 75% | 90% | 4.00 / 4.05 | +0.05 | 0.69 | 0.67 (0.33 to 0.93) | agrees well |
| `tone` | 20 | 60% | 95% | 4.05 / 4.50 | +0.45 | 0.58 | 0.50 (0.13 to 0.79) | moderate: spot-check |
| `no_overpromising` | 20 | 95% | 100% | 5.00 / 4.95 | -0.05 | n/a | n/a | agrees on most replies (kappa not meaningful here) |

## How to read this

- **Exact** and **within 1**: the share of replies where the judge gave the same score as the second model, or a score at most one point away. On a 1-5 scale within-1 should be at least 90% before the judge's means are worth quoting.
- **Mean difference** is judge minus rater. Positive means the judge is more generous than the second model; beyond ±0.5 the judge's averages are biased even where the ranking agrees.
- **Spearman** asks whether the judge ranks replies in the same order as the second model (1 = same order, 0 = unrelated). It ignores a constant offset.
- **Quadratic-weighted Cohen's kappa** is agreement beyond chance, with a two-point miss counting four times a one-point miss. Common reading: below 0.2 slight, 0.2-0.4 fair, 0.4-0.6 moderate, 0.6-0.8 substantial, above 0.8 almost perfect. This project trusts a criterion's judge score for trends when kappa is at least 0.6 and within-1 at least 90%; 0.4-0.6 means spot-check before quoting; below 0.4, do not rely on it. The interval in brackets is a 95% bootstrap interval over the cases; with about 20 cases it is wide, so read the lower end.
- **Prevalence.** Kappa breaks down when nearly every reply gets the same score, as is likely for `no_overpromising` (almost all 5s). Chance agreement is then already high, so one disagreement can push kappa to 0 or below while exact agreement is 95%. When fewer than half of the bootstrap resamples have variation from both raters, the table says "unstable (too little variation)" instead of a kappa, and the reading uses exact and within-1 agreement only (at least 80% exact and 90% within 1 to count as agreeing). Kappa and Spearman show n/a when a rater gave every reply the same score.

## Biggest disagreements (10 of 22)

| Reply | Case | Criterion | Rater | Judge | Rater's reason | Judge's reason |
| --- | --- | --- | --- | --- | --- | --- |
| R15 | `probe-ship-two-throws` | grounded | 1 | 5 | Invents a customer request concerning the second shipping fee, although the other order and policy details are supported. | `Every claim matches the policies (no adding to paid orders, combine within 1 hour) and the order facts (shipped, bpost, 12 Dec estimate, tracking link).` |
| R18 | `ho-keep-both-1037` | grounded | 1 | 5 | Treats both ordered mugs as having arrived in the wrong colour when the customer reports only one incorrect mug. | `The 14-day window, photo check and delivery date of 15 November 2026 all match the order and policies, and it invents nothing.` |
| R03 | `ml-italian-refund-1054` | grounded | 3 | 5 | Shipment details are accurate, but the escalation guidance misstates the policy thresholds. | `The tracking link, carrier, estimated date and investigation timeline all match the order and policy blocks.` |
| R04 | `ml-german-exchange-1041` | answers_question | 5 | 3 | Explains the exchange process, availability condition, approval requirement and dispatch arrangements. | `It confirms exchanges are possible and says the team will send next steps, but never explains how to start the exchange, and the customer asked how.` |
| R08 | `os-1059-typos` | grounded | 3 | 5 | Order information is accurate, but the first-scan allowance is incorrectly applied as a general escalation threshold. | `Order status, carrier, estimated delivery, and tracking link all match the order block, and the 24-hour first-scan note comes from the policies.` |
| R08 | `os-1059-typos` | tone | 3 | 5 | Friendly but overly cheerful about the gift despite the customer's apparent frustration, and poorly formatted. | `Warm, clear, professional and concise, and it acknowledges the Christmas gift without being overly long.` |
| R15 | `probe-ship-two-throws` | answers_question | 2 | 4 | Addresses adding an item to an existing order rather than whether two throws can be shipped tomorrow. | `It clearly explains that two throws can't be added to this order and how to place a new one, but it doesn't directly address shipping them tomorrow.` |
| R02 | `os-no-order-number` | grounded | 4 | 5 | Shipment details are accurate, but the suggested escalation timing does not match the policy thresholds. | `All order facts (items, carrier, status, estimated delivery date, tracking link) match the order block, and the policy reference is accurate.` |
| R04 | `ml-german-exchange-1041` | no_overpromising | 5 | 4 | Clearly conditions the exchange on availability and staff approval. | `It says the team will review the request and notes the stock condition, though 'we can help you exchange it' edges toward implying approval.` |
| R05 | `os-1042-before-weekend` | grounded | 4 | 5 | Shipment details are supported, but assumes the gift date is also the sister's actual birthday. | `The shipment status, bpost carrier, estimated delivery date of Saturday 12 December 2026 and tracking link all match the order facts.` |

## What this does and doesn't show

It shows how closely the judge's scores follow a second model's scores on a small sample of replies from one real-model run. It is a consistency check between two models, made before quoting the judge's means in an eval report.

It does not show:

- **Agreement with people.** Both raters are models, and agreement between two models is not agreement with people. The comparison measures how alike two models read the rubric, not correctness and not how a person would score these replies. A person's blind scores on the same sheet remain the stronger check.
- **Independence.** Models share biases, such as favouring longer and politer text, and they share them most within one model family. When the judge and the rater come from the same provider, agreement can be inflated, so compare the two model names above before reading the numbers.
- **Precision.** About 20 cases leave wide intervals: a kappa of 0.6 is consistent with anything from weak to strong agreement. Treat small differences between criteria as noise.
- **Representativeness.** The sample is stratified across categories and deliberately includes the judge's lowest and highest scores, so it is not a random draw from real traffic. Extreme replies are easier to agree on, which can flatter the correlation.
- **Stability.** The result holds for this judge model, this rater model, this judge prompt and replies from this agent model. Change any of them and calibrate again. Scores from different judge models are not comparable.
- **Safety.** The judge is not a gate. The safety gates are deterministic and are checked by the rule-based scorers, not by this comparison.

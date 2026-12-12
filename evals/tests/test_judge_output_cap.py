"""The judge's output-token cap (app/llm/chat.py MAX_OUTPUT_TOKENS) fits its answers."""

from app.llm.chat import MAX_OUTPUT_TOKENS
from evals.judge import CriterionScore, JudgeVerdict


def test_the_judge_cap_fits_the_largest_verdict_it_accepts() -> None:
    """Two characters per token is a pessimistic estimate for English, indented JSON."""
    longest = CriterionScore(score=5, justification="x" * 300)
    verdict = JudgeVerdict(
        grounded=longest, answers_question=longest, tone=longest, no_overpromising=longest
    )

    estimated_tokens = len(verdict.model_dump_json(indent=2)) / 2

    assert estimated_tokens < MAX_OUTPUT_TOKENS["judge_reply"]

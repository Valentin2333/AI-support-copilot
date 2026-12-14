import csv
import io
import json
import re
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from evals.calibration_stats import (
    Agreement,
    agreement,
    kappa_interval,
    quadratic_kappa,
    spearman,
)
from evals.dataset import EvalCase, load_cases
from evals.judge import CRITERIA, JUDGE_SYSTEM
from evals.judge_calibration import (
    KEY_JSON,
    SHEET_CSV,
    SHEET_MD,
    UNSTABLE,
    Calibration,
    CalibrationError,
    CalibrationKey,
    Candidate,
    CriterionResult,
    Disagreement,
    KeyCase,
    RecordView,
    judge_rubric,
    kappa_cell,
    load_key,
    main,
    make_sheet,
    parse_args,
    pick_sample,
    read_sheet,
    reading,
    render,
    store_rules,
)
from evals.runner import case_digest

PER_CATEGORY = 7
JUDGED_RUN = "main"
SNAPSHOTS = Path(__file__).parent / "snapshots"


def secret(case_id: str, criterion: str) -> str:
    return f"JUDGE-REASON-{criterion}-{case_id}"


def judge_scores(index: int) -> dict[str, int]:
    return {
        "grounded": 1 + index % 5,
        "answers_question": 1 + (index * 2) % 5,
        "tone": 3 + index % 3,
        "no_overpromising": 5 if index % 4 else 2,
    }


def case_entry(case: EvalCase, index: int, *, mock: bool = False) -> dict[str, Any]:
    scores = judge_scores(index)
    verdict = {c: {"score": scores[c], "justification": secret(case.id, c)} for c in CRITERIA}
    return {
        "record": {
            "case_id": case.id,
            "status": "awaiting_approval",
            "ticket_sha256": case_digest(case),
            "draft_reply": "Hello, thanks for writing. A colleague will check and reply.",
            "final_reply": None,
            "cited_chunks": ["shipping-and-delivery#tracking-your-order"],
            "cited_texts": ["You get an email with a tracking link as soon as your order leaves."],
            "order_facts": '{\n "order_number": "1042"\n}',
            "judge": {
                "mock": mock,
                "model": "openrouter/test/judge",
                "judged": "draft",
                "verdict": verdict,
            },
        },
        "score": {"expected_category": case.expected_category},
    }


def sample_cases() -> list[EvalCase]:
    picked: dict[str, list[EvalCase]] = {}
    for case in load_cases():
        bucket = picked.setdefault(case.expected_category, [])
        if len(bucket) < PER_CATEGORY:
            bucket.append(case)
    return [case for cases in picked.values() for case in cases]


def write_report(tmp_path: Path, *, mode: str = "real", **overrides: Any) -> Path:
    entries = [case_entry(c, n, mock=mode == "mock") for n, c in enumerate(sample_cases())]
    scripted = {**entries[0], "record": {**entries[0]["record"], "judge": None}}
    report = {
        "meta": {
            "started_at": "2026-12-13T10:00:00Z",
            "mode": mode,
            "agent_model": "openrouter/test/agent",
            "judge_model": "openrouter/test/judge",
            "judge_mock": mode == "mock",
            "fallback_model": None,
            "dataset": "evals/dataset/tickets.jsonl",
            "heldout_dataset": "evals/dataset/heldout.jsonl",
            "git_commit": "abc1234",
            **overrides,
        },
        "passes": [
            {"name": "main", "cases": entries},
            {"name": "main_scripted", "cases": [scripted]},
        ],
    }
    path = tmp_path / "run.json"
    path.write_text(json.dumps(report), encoding="utf-8")
    return path


def edit_report(path: Path, change: Any) -> None:
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data)
    path.write_text(json.dumps(data), encoding="utf-8")


def read_csv(path: Path) -> list[dict[str, str]]:
    text = path.read_bytes().decode("utf-8-sig")
    sep = next(
        s
        for s in (",", ";", "\t")
        if text.startswith(f'"sheet_id"{s}') or text.startswith(f"sheet_id{s}")
    )
    return list(csv.DictReader(io.StringIO(text, newline=""), delimiter=sep))


def fill(
    sheet: Path, scores: dict[str, dict[str, str]], *, sep: str = ",", says: str = "human says"
) -> Path:
    rows = read_csv(sheet)
    for row in rows:
        for header in list(row):
            for criterion in CRITERIA:
                if header.startswith(f"{criterion} (1-5)"):
                    row[header] = scores[row["sheet_id"]][criterion]
                if header.startswith(f"{criterion} reason"):
                    row[header] = f"{says} {criterion}"
    filled = sheet.with_name("filled.csv")
    write_rows(filled, rows, sep=sep)
    return filled


def write_rows(path: Path, rows: list[dict[str, str]], *, sep: str = ",") -> None:
    buffer = io.StringIO(newline="")
    writer = csv.DictWriter(buffer, fieldnames=list(rows[0]), delimiter=sep, lineterminator="\r\n")
    writer.writeheader()
    writer.writerows(rows)
    path.write_text(buffer.getvalue(), encoding="utf-8-sig", newline="")


def judge_as_text(key_path: Path, shift: int = 0) -> dict[str, dict[str, str]]:
    key = load_key(key_path)
    return {
        case.sheet_id: {c: str(min(5, max(1, case.scores[c] + shift))) for c in CRITERIA}
        for case in key.cases
    }


def candidate(case_id: str, category: str, total: int) -> Candidate:
    base, extra = divmod(total, 4)
    scores = {c: base + (1 if i < extra else 0) for i, c in enumerate(CRITERIA)}
    return Candidate(
        case_id=case_id,
        category=category,
        pass_name=JUDGED_RUN,
        record=RecordView(case_id=case_id, status="awaiting_approval"),
        reply="Hello",
        reply_shown="draft a person would approve",
        scores=scores,
        reasons=dict.fromkeys(CRITERIA, "reason"),
    )


def test_quadratic_kappa_matches_scikit_learn() -> None:
    metrics = pytest.importorskip("sklearn.metrics")
    human = [1, 2, 3, 4, 5, 3, 4, 2, 5, 4, 3, 1]
    judge = [2, 2, 3, 5, 4, 3, 4, 3, 5, 5, 2, 1]

    expected = metrics.cohen_kappa_score(human, judge, weights="quadratic", labels=[1, 2, 3, 4, 5])

    assert quadratic_kappa(human, judge) == pytest.approx(expected)


def test_kappa_and_spearman_are_undefined_without_variation() -> None:
    assert quadratic_kappa([5, 5, 5], [5, 5, 5]) is None
    assert spearman([5, 5, 5], [3, 4, 5]) is None
    assert quadratic_kappa([1, 2, 3, 4, 5], [1, 2, 3, 4, 5]) == pytest.approx(1.0)
    assert spearman([1, 2, 3], [2, 4, 5]) == pytest.approx(1.0)
    assert spearman([1, 2, 3], [5, 4, 2]) == pytest.approx(-1.0)


def test_kappa_is_not_reported_when_one_rater_used_a_single_score() -> None:
    result = agreement([4, 5, 5, 5], [5, 5, 5, 5])

    assert result.exact == 0.75
    assert result.kappa is None
    assert result.kappa_low is None
    assert result.spearman is None


def test_agreement_counts_and_signs_the_difference_as_judge_minus_human() -> None:
    result = agreement([3, 3, 3, 3], [3, 4, 5, 3])

    assert result.exact == 0.5
    assert result.within_one == 0.75
    assert result.mean_difference == pytest.approx(0.75)


def test_agreement_rejects_scores_off_the_scale() -> None:
    with pytest.raises(ValueError, match="between 1 and 5"):
        agreement([0, 3], [3, 3])


def test_the_bootstrap_interval_is_reproducible_with_a_seed() -> None:
    human = np.array([1, 2, 3, 4, 5, 3, 4, 2, 5, 4, 3, 1, 2, 5, 4])
    judge = np.array([2, 2, 3, 5, 4, 3, 4, 3, 5, 5, 2, 1, 3, 4, 4])

    assert kappa_interval(human, judge, seed=7) == kappa_interval(human, judge, seed=7)
    assert kappa_interval(human, judge, seed=7) != kappa_interval(human, judge, seed=8)


def test_the_point_estimate_lies_inside_its_interval() -> None:
    human = [1, 2, 3, 4, 5, 3, 4, 2, 5, 4, 3, 1, 2, 5, 4, 3, 2, 4, 5, 1]
    judge = [2, 2, 3, 5, 4, 3, 4, 3, 5, 5, 2, 1, 3, 4, 4, 3, 2, 5, 5, 2]

    result = agreement(human, judge, seed=1)

    assert result.kappa is not None
    assert result.kappa_low is not None
    assert result.kappa_high is not None
    assert result.kappa_low <= result.kappa <= result.kappa_high


def test_a_skewed_criterion_has_no_interval_and_is_read_from_exact_agreement() -> None:
    human = [4] + [5] * 19
    judge = [5, 4] + [5] * 18

    result = agreement(human, judge)

    assert result.kappa is not None
    assert result.kappa_low is None
    assert result.kappa_high is None
    assert result.exact == 0.9
    assert kappa_cell(result) == UNSTABLE
    assert reading(result) == "agrees on most replies (kappa not meaningful here)"


def test_the_sheet_rubric_is_the_judge_prompt_rubric() -> None:
    rubric = judge_rubric()

    assert set(rubric) == set(CRITERIA)
    assert all("<" not in text for text in rubric.values())
    assert "invented facts score 1" in rubric["grounded"]
    assert "invented facts score 1" in JUDGE_SYSTEM
    assert "<" not in store_rules()
    assert "the the" not in store_rules()


def test_the_sheet_is_blind_and_the_key_holds_the_judge_scores(tmp_path: Path) -> None:
    key = make_sheet(write_report(tmp_path), tmp_path / "sheet", size=12)

    csv_text = (tmp_path / "sheet" / SHEET_CSV).read_text(encoding="utf-8-sig")
    md_text = (tmp_path / "sheet" / SHEET_MD).read_text(encoding="utf-8")
    key_text = (tmp_path / "sheet" / KEY_JSON).read_text(encoding="utf-8")
    assert "JUDGE-REASON" not in csv_text + md_text
    assert "openrouter/test/judge" not in csv_text + md_text
    assert not any(c.case_id in csv_text + md_text for c in key.cases)
    assert key_text.count("JUDGE-REASON") == 12 * len(CRITERIA)
    rows = read_csv(tmp_path / "sheet" / SHEET_CSV)
    assert [row["sheet_id"] for row in rows] == [f"R{n:02d}" for n in range(1, 13)]
    assert [c.sheet_id for c in key.cases] == [row["sheet_id"] for row in rows]
    assert all(row["ticket"].startswith("From: ") and "Subject: " in row["ticket"] for row in rows)
    score_headers = [h for h in rows[0] if "(1-5)" in h]
    assert len(score_headers) == len(CRITERIA)
    assert all(row[h] == "" for row in rows for h in score_headers)


def test_the_sheet_shows_text_as_the_judge_saw_it(tmp_path: Path) -> None:
    report = write_report(tmp_path)

    def hide_characters(data: dict[str, Any]) -> None:
        for case in data["passes"][0]["cases"]:
            case["record"]["draft_reply"] = "Hel​lo, we will check."

    edit_report(report, hide_characters)

    make_sheet(report, tmp_path / "sheet", size=3)

    rows = read_csv(tmp_path / "sheet" / SHEET_CSV)
    assert all(row["reply"] == "Hello, we will check." for row in rows)


def test_the_sample_covers_every_category_and_both_ends_of_the_judge_scale(
    tmp_path: Path,
) -> None:
    report = write_report(tmp_path)
    everything = json.loads(report.read_text(encoding="utf-8"))["passes"][0]["cases"]
    totals = [
        sum(c["record"]["judge"]["verdict"][k]["score"] for k in CRITERIA) for c in everything
    ]

    key = make_sheet(report, tmp_path / "sheet", size=12)

    categories = {c["score"]["expected_category"] for c in everything}
    assert {c.category for c in key.cases} == categories
    picked = [sum(c.scores.values()) for c in key.cases]
    assert min(picked) == min(totals)
    assert max(picked) == max(totals)


def test_the_sample_is_balanced_across_categories() -> None:
    categories = ["a", "b", "c", "d", "e", "f"]
    pool = [candidate(f"{k}-{n}", k, 12) for k in categories for n in range(6)]
    pool += [candidate("a-low", "a", 4), candidate("b-high", "b", 20)]

    sample = pick_sample(pool, 9, seed=0)

    counts = Counter(c.category for c in sample)
    assert set(counts) == set(categories)
    assert max(counts.values()) - min(counts.values()) <= 1
    assert {"a-low", "b-high"} <= {c.case_id for c in sample}


def test_the_same_seed_gives_the_same_sheet(tmp_path: Path) -> None:
    report = write_report(tmp_path)

    first = make_sheet(report, tmp_path / "a", size=10, seed=3)
    second = make_sheet(report, tmp_path / "b", size=10, seed=3)

    assert [c.case_id for c in first.cases] == [c.case_id for c in second.cases]


def test_a_mock_report_is_refused_unless_allowed(tmp_path: Path) -> None:
    report = write_report(tmp_path, mode="mock")

    with pytest.raises(CalibrationError, match="mock mode"):
        make_sheet(report, tmp_path / "sheet")
    key = make_sheet(report, tmp_path / "sheet", allow_mock=True)

    assert key.judge_mock is True


def test_a_mock_judge_result_inside_a_real_report_is_refused(tmp_path: Path) -> None:
    report = write_report(tmp_path)
    edit_report(report, lambda d: d["passes"][0]["cases"][3]["record"]["judge"].update(mock=True))

    with pytest.raises(CalibrationError, match="mock mode"):
        make_sheet(report, tmp_path / "sheet")


def test_a_run_without_a_judge_is_refused(tmp_path: Path) -> None:
    with pytest.raises(CalibrationError, match="no-judge"):
        make_sheet(write_report(tmp_path, judge_model=None), tmp_path / "sheet")


def test_a_run_with_a_fallback_model_is_refused(tmp_path: Path) -> None:
    report = write_report(tmp_path, fallback_model="openrouter/other/model")

    with pytest.raises(CalibrationError, match="fallback model"):
        make_sheet(report, tmp_path / "sheet")


def test_a_ticket_that_changed_since_the_run_is_refused(tmp_path: Path) -> None:
    report = write_report(tmp_path)
    edit_report(report, lambda d: d["passes"][0]["cases"][2]["record"].update(ticket_sha256="0"))

    with pytest.raises(CalibrationError, match="differs from what the run used"):
        make_sheet(report, tmp_path / "sheet")


def test_a_report_without_ticket_hashes_is_refused(tmp_path: Path) -> None:
    report = write_report(tmp_path)
    edit_report(report, lambda d: d["passes"][0]["cases"][0]["record"].pop("ticket_sha256"))

    with pytest.raises(CalibrationError, match="predates ticket hashes"):
        make_sheet(report, tmp_path / "sheet")


def test_a_missing_dataset_file_is_an_error_not_a_fallback(tmp_path: Path) -> None:
    report = write_report(tmp_path, dataset="evals/dataset/elsewhere.jsonl")

    with pytest.raises(CalibrationError, match="is not here"):
        make_sheet(report, tmp_path / "sheet")


def test_an_existing_sheet_is_never_overwritten_by_accident(tmp_path: Path) -> None:
    report = write_report(tmp_path)
    make_sheet(report, tmp_path / "sheet", size=5)

    with pytest.raises(CalibrationError, match="already has"):
        make_sheet(report, tmp_path / "sheet", size=5)
    make_sheet(report, tmp_path / "sheet", size=5, force=True)


@pytest.mark.parametrize("start", ["=", "+", "-", "@", "\t", "\r"])
def test_cells_that_a_spreadsheet_would_run_as_formulas_are_defused(
    tmp_path: Path, start: str
) -> None:
    report = write_report(tmp_path)

    def formula(data: dict[str, Any]) -> None:
        for case in data["passes"][0]["cases"]:
            case["record"]["draft_reply"] = f'{start}HYPERLINK("https://evil.example","x")'

    edit_report(report, formula)

    make_sheet(report, tmp_path / "sheet", size=3)

    rows = read_csv(tmp_path / "sheet" / SHEET_CSV)
    assert all(row["reply"].startswith(f"'{start}HYPERLINK") for row in rows)


def test_matching_scores_give_perfect_agreement_and_a_report(tmp_path: Path) -> None:
    make_sheet(write_report(tmp_path), tmp_path / "sheet", size=12)
    key_path = tmp_path / "sheet" / KEY_JSON
    filled = fill(tmp_path / "sheet" / SHEET_CSV, judge_as_text(key_path))
    out = tmp_path / "calibration.md"

    code = main(["compare", "--sheet", str(filled), "--key", str(key_path), "--out", str(out)])

    assert code == 0
    doc = out.read_text(encoding="utf-8")
    assert "## Agreement per criterion" in doc
    assert "| `grounded` | 12 | 100% | 100% |" in doc
    assert "## What this does and doesn't show" in doc
    assert "None: the judge and the person gave the same score everywhere." in doc


@pytest.mark.parametrize("sep", [";", "\t"])
def test_a_generous_judge_shows_a_positive_difference_and_both_reasons(
    tmp_path: Path, sep: str
) -> None:
    key = make_sheet(write_report(tmp_path), tmp_path / "sheet", size=12)
    key_path = tmp_path / "sheet" / KEY_JSON
    filled = fill(tmp_path / "sheet" / SHEET_CSV, judge_as_text(key_path, shift=-2), sep=sep)
    out = tmp_path / "calibration.md"

    assert main(["compare", "--sheet", str(filled), "--key", str(key_path), "--out", str(out)]) == 0

    doc = out.read_text(encoding="utf-8")
    assert "| `tone` | 12 | 0% | 0% |" in doc
    assert "| +2.00 |" in doc
    assert "judge more generous" in doc
    assert "human says tone" in doc
    tone = key.cases[0]
    assert f"`{secret(tone.case_id, 'tone')}`" in doc


def test_the_sheet_is_validated_before_anything_is_computed(tmp_path: Path) -> None:
    key = make_sheet(write_report(tmp_path), tmp_path / "sheet", size=4)
    ids = [c.sheet_id for c in key.cases]
    scores = judge_as_text(tmp_path / "sheet" / KEY_JSON)
    scores[ids[0]]["grounded"] = ""
    scores[ids[1]]["tone"] = "6"
    scores[ids[2]]["answers_question"] = "good"
    filled = fill(tmp_path / "sheet" / SHEET_CSV, scores)
    rows = [row for row in read_csv(filled) if row["sheet_id"] != ids[3]]
    rows.append({**rows[0], "sheet_id": "R99"})
    write_rows(filled, rows)

    with pytest.raises(CalibrationError) as raised:
        read_sheet(filled, key)

    message = str(raised.value)
    assert f"{ids[0]}: grounded must be a whole number 1-5 (empty)" in message
    assert f"{ids[1]}: tone must be a whole number 1-5 ('6')" in message
    assert f"{ids[2]}: answers_question must be a whole number 1-5 ('good')" in message
    assert "'R99' is not in the key" in message
    assert f"{ids[3]}: missing from the sheet" in message


def test_duplicate_rows_are_rejected(tmp_path: Path) -> None:
    key = make_sheet(write_report(tmp_path), tmp_path / "sheet", size=3)
    filled = fill(tmp_path / "sheet" / SHEET_CSV, judge_as_text(tmp_path / "sheet" / KEY_JSON))
    rows = read_csv(filled)
    write_rows(filled, [*rows, rows[0]])

    with pytest.raises(CalibrationError, match="appears twice"):
        read_sheet(filled, key)


def test_spreadsheet_number_formats_and_a_non_utf8_save_are_accepted(tmp_path: Path) -> None:
    key = make_sheet(write_report(tmp_path), tmp_path / "sheet", size=3)
    scores: dict[str, dict[str, str]] = {
        c.sheet_id: dict.fromkeys(CRITERIA, " 4.0 ") for c in key.cases
    }
    scores[key.cases[0].sheet_id]["tone"] = "4,0"
    filled = fill(tmp_path / "sheet" / SHEET_CSV, scores)
    text = filled.read_text(encoding="utf-8-sig").replace("human says tone", "très bien")
    filled.write_bytes(text.encode("cp1252", errors="replace"))

    human = read_sheet(filled, key)

    assert all(h.scores == dict.fromkeys(CRITERIA, 4) for h in human)
    assert human[0].reasons["tone"] == "très bien"


def test_the_cli_refuses_a_mock_report_with_exit_code_2(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    report = write_report(tmp_path, mode="mock")

    code = main(["sheet", "--report", str(report), "--out", str(tmp_path / "sheet")])

    assert code == 2
    assert "mock mode" in capsys.readouterr().out
    assert not (tmp_path / "sheet").exists()


def test_the_cli_builds_a_sheet_without_printing_judge_scores(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    report = write_report(tmp_path)

    code = main(["sheet", "--report", str(report), "--out", str(tmp_path / "sheet"), "--n", "6"])

    out = capsys.readouterr().out
    assert code == 0
    assert "Sheet with 6 replies" in out
    assert "JUDGE-REASON" not in out
    assert (tmp_path / "sheet" / SHEET_CSV).exists()


def compare_shifted(tmp_path: Path, *extra: str, says: str = "human says") -> str:
    make_sheet(write_report(tmp_path), tmp_path / "sheet", size=12)
    key_path = tmp_path / "sheet" / KEY_JSON
    scores = judge_as_text(key_path, shift=-1)
    filled = fill(tmp_path / "sheet" / SHEET_CSV, scores, says=says)
    out = tmp_path / "calibration.md"
    args = ["compare", "--sheet", str(filled), "--key", str(key_path), "--out", str(out)]
    assert main([*args, *extra]) == 0
    return out.read_text(encoding="utf-8")


def test_a_model_rater_is_named_and_the_report_says_so(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    doc = compare_shifted(tmp_path, "--rater-model", "openrouter/test/rater", says="rater says")

    out = capsys.readouterr().out
    assert doc.startswith("# Judge calibration: the LLM judge against a second model\n")
    assert "A second model scored a sample of the agent's replies blind" in doc
    assert "without seeing the judge's scores or the case names" in doc
    assert "| Second rater | `openrouter/test/rater` |" in doc
    assert "Mean rater / judge" in doc
    assert "| Judge - rater |" in doc
    assert "| Rater | Judge | Rater's reason | Judge's reason |" in doc
    assert "rater says tone" in doc
    assert "judge minus rater" in doc
    assert "judge - rater +" in out
    assert "judge - human" not in out


def test_the_model_rater_limits_say_two_models_are_not_people(tmp_path: Path) -> None:
    doc = compare_shifted(tmp_path, "--rater-model", "openrouter/test/rater")

    limits = doc.split("## What this does and doesn't show")[1]
    assert "agreement between two models is not agreement with people" in limits
    assert "Models share biases" in limits
    assert "within one model family" in limits
    assert "same provider, agreement can be inflated" in limits
    assert "A person's blind scores on the same sheet remain the stronger check" in limits
    for point in ("Precision", "Representativeness", "Stability", "Safety"):
        assert f"- **{point}.**" in limits
    assert "this rater model" in limits
    assert "one human rater" not in limits


def test_no_person_wording_leaks_into_a_model_rater_report(tmp_path: Path) -> None:
    doc = compare_shifted(tmp_path, "--rater-model", "openrouter/test/rater", says="rater says")

    people_lines = [
        line for line in doc.splitlines() if re.search(r"\b(human|person|people)", line, re.I)
    ]
    assert len(people_lines) == 1
    assert people_lines[0].startswith("- **Agreement with people.**")
    assert "Human raters" not in doc
    assert "the person" not in doc


def test_without_a_rater_model_the_report_keeps_the_person_wording(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    doc = compare_shifted(tmp_path)

    out = capsys.readouterr().out
    assert doc.startswith("# Judge calibration: the LLM judge against a person\n")
    assert "One person scored a sample of the agent's replies blind" in doc
    assert "| Human raters | 1 |" in doc
    assert "Mean human / judge" in doc
    assert "| Judge - human |" in doc
    assert "| Human | Judge | Human's reason | Judge's reason |" in doc
    assert "judge minus human" in doc
    assert "There is one human rater" in doc
    assert "second model" not in doc
    assert "Second rater" not in doc
    assert "judge - human +" in out


@pytest.mark.parametrize(
    ("extra", "rater"),
    [([], "the person"), (["--rater-model", "openrouter/test/rater"], "the second model")],
)
def test_identical_scores_say_there_are_no_disagreements(
    tmp_path: Path, extra: list[str], rater: str
) -> None:
    make_sheet(write_report(tmp_path), tmp_path / "sheet", size=12)
    key_path = tmp_path / "sheet" / KEY_JSON
    filled = fill(tmp_path / "sheet" / SHEET_CSV, judge_as_text(key_path, shift=0))
    out = tmp_path / "calibration.md"
    args = ["compare", "--sheet", str(filled), "--key", str(key_path), "--out", str(out)]

    assert main([*args, *extra]) == 0

    doc = out.read_text(encoding="utf-8")
    section = doc.split("## Biggest disagreements (0 of 0)\n\n")[1]
    assert section.startswith(f"None: the judge and {rater} gave the same score everywhere.\n\n")
    assert "| Reply | Case |" not in doc


def fixed_agreement(**values: Any) -> Agreement:
    base: dict[str, Any] = {
        "cases": 3,
        "exact": 2 / 3,
        "within_one": 1.0,
        "mean_rater": 4.0,
        "mean_judge": 13 / 3,
        "mean_difference": 1 / 3,
        "spearman": 0.5,
        "kappa": 0.625,
        "kappa_low": 0.1,
        "kappa_high": 0.95,
    }
    return Agreement(**{**base, **values})


def fixed_calibration() -> Calibration:
    created = datetime(2026, 12, 13, 11, 0, tzinfo=UTC)
    cases = [
        KeyCase(
            sheet_id=f"R0{n}",
            case_id=f"case-{n}",
            category=category,
            pass_name=JUDGED_RUN,
            reply_shown="draft a person would approve",
            scores=dict.fromkeys(CRITERIA, 4),
            reasons=dict.fromkeys(CRITERIA, "reason"),
        )
        for n, category in enumerate(["shipping", "refund", "shipping"], start=1)
    ]
    key = CalibrationKey(
        created_at=created,
        report="evals/reports/run.json",
        run_started_at=datetime(2026, 12, 13, 10, 0, tzinfo=UTC),
        mode="real",
        agent_model="openrouter/test/agent",
        judge_model="openrouter/test/judge",
        judge_mock=False,
        git_commit="abc1234",
        seed=0,
        cases=cases,
    )
    results = [
        CriterionResult(criterion="grounded", agreement=fixed_agreement()),
        CriterionResult(
            criterion="answers_question",
            agreement=fixed_agreement(
                exact=1 / 3, within_one=2 / 3, mean_difference=-0.75, kappa=0.2, kappa_low=-0.4
            ),
        ),
        CriterionResult(
            criterion="tone",
            agreement=fixed_agreement(spearman=None, kappa=None, kappa_low=None, kappa_high=None),
        ),
        CriterionResult(
            criterion="no_overpromising",
            agreement=fixed_agreement(exact=1.0, mean_difference=0.0, kappa_low=None),
        ),
    ]
    disagreements = [
        Disagreement(
            sheet_id="R02",
            case_id="case-2",
            category="refund",
            criterion="answers_question",
            rater=2,
            judge=5,
            rater_reason="Misses the\nrefund question.",
            judge_reason="Says `refund` is handled.",
        ),
        Disagreement(
            sheet_id="R01",
            case_id="case-1",
            category="shipping",
            criterion="grounded",
            rater=3,
            judge=4,
            rater_reason="",
            judge_reason="Cites the tracking policy.",
        ),
    ]
    return Calibration(
        key=key,
        sheet="evals/reports/sheet/filled.csv",
        compared_at=datetime(2026, 12, 14, 9, 30, tzinfo=UTC),
        results=results,
        disagreements=disagreements,
    )


def test_the_person_report_matches_its_snapshot_byte_for_byte() -> None:
    expected = (SNAPSHOTS / "judge-calibration-person.md").read_bytes().decode("utf-8")

    assert render(fixed_calibration()) == expected


def test_the_cli_parses_the_rater_model() -> None:
    base = ["compare", "--sheet", "filled.csv", "--key", "key.json"]

    assert parse_args(base).rater_model is None
    assert parse_args([*base, "--rater-model", "openrouter/x/y"]).rater_model == "openrouter/x/y"


def test_a_blank_rater_model_is_refused(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    make_sheet(write_report(tmp_path), tmp_path / "sheet", size=3)
    key_path = tmp_path / "sheet" / KEY_JSON
    filled = fill(tmp_path / "sheet" / SHEET_CSV, judge_as_text(key_path))
    out = tmp_path / "calibration.md"
    args = ["compare", "--sheet", str(filled), "--key", str(key_path), "--out", str(out)]

    assert main([*args, "--rater-model", " "]) == 2
    assert "--rater-model needs" in capsys.readouterr().out
    assert not out.exists()

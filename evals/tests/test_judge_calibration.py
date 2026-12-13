import csv
import io
import json
from pathlib import Path
from typing import Any

import pytest

from evals.calibration_stats import agreement, quadratic_kappa, spearman
from evals.dataset import load_cases
from evals.judge import CRITERIA, JUDGE_SYSTEM
from evals.judge_calibration import (
    KEY_JSON,
    SHEET_CSV,
    SHEET_MD,
    CalibrationError,
    judge_rubric,
    load_key,
    main,
    make_sheet,
    read_sheet,
    store_rules,
)

CATEGORIES_WANTED = 7


def secret(case_id: str, criterion: str) -> str:
    return f"JUDGE-REASON-{criterion}-{case_id}"


def judge_scores(index: int) -> dict[str, int]:
    return {
        "grounded": 1 + index % 5,
        "answers_question": 1 + (index * 2) % 5,
        "tone": 3 + index % 3,
        "no_overpromising": 5 if index % 4 else 2,
    }


def case_entry(case_id: str, category: str, index: int, *, mock: bool = False) -> dict[str, Any]:
    scores = judge_scores(index)
    verdict = {c: {"score": scores[c], "justification": secret(case_id, c)} for c in CRITERIA}
    return {
        "record": {
            "case_id": case_id,
            "status": "awaiting_approval",
            "draft_reply": f"Hello, thanks for writing about {case_id}. A colleague will check.",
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
        "score": {"expected_category": category},
    }


def sample_ids() -> list[tuple[str, str]]:
    picked: dict[str, list[str]] = {}
    for case in load_cases():
        bucket = picked.setdefault(case.expected_category, [])
        if len(bucket) < CATEGORIES_WANTED:
            bucket.append(case.id)
    return [(case_id, category) for category, ids in picked.items() for case_id in ids]


def write_report(tmp_path: Path, *, mode: str = "real", **overrides: Any) -> Path:
    entries = [case_entry(i, c, n, mock=mode == "mock") for n, (i, c) in enumerate(sample_ids())]
    scripted = {**entries[0], "record": {**entries[0]["record"], "judge": None}}
    report = {
        "meta": {
            "started_at": "2026-12-13T10:00:00Z",
            "mode": mode,
            "agent_model": "openrouter/test/agent",
            "judge_model": "openrouter/test/judge",
            "judge_mock": mode == "mock",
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


def read_csv(path: Path) -> list[dict[str, str]]:
    text = path.read_text(encoding="utf-8-sig")
    sep = ";" if text.startswith('"case_id";') else ","
    return list(csv.DictReader(io.StringIO(text, newline=""), delimiter=sep))


def fill(sheet: Path, scores: dict[str, dict[str, str]], *, sep: str = ",") -> Path:
    rows = read_csv(sheet)
    headers = list(rows[0])
    for row in rows:
        for header in headers:
            for criterion in CRITERIA:
                if header.startswith(f"{criterion} (1-5)"):
                    row[header] = scores[row["case_id"]][criterion]
                if header.startswith(f"{criterion} reason"):
                    row[header] = f"human says {criterion}"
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
        case.case_id: {c: str(min(5, max(1, case.scores[c] + shift))) for c in CRITERIA}
        for case in key.cases
    }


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
    assert "JUDGE-REASON" not in csv_text
    assert "JUDGE-REASON" not in md_text
    assert "openrouter/test/judge" not in csv_text + md_text
    assert key_text.count("JUDGE-REASON") == 12 * len(CRITERIA)
    rows = read_csv(tmp_path / "sheet" / SHEET_CSV)
    assert len(rows) == 12
    assert {row["case_id"] for row in rows} == {c.case_id for c in key.cases}
    assert all(row["ticket"].startswith("From: ") and "Subject: " in row["ticket"] for row in rows)
    score_headers = [h for h in rows[0] if "(1-5)" in h]
    assert len(score_headers) == len(CRITERIA)
    assert all(row[h] == "" for row in rows for h in score_headers)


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
    data = json.loads(report.read_text(encoding="utf-8"))
    data["passes"][0]["cases"][3]["record"]["judge"]["mock"] = True
    report.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(CalibrationError, match="mock mode"):
        make_sheet(report, tmp_path / "sheet")


def test_a_run_without_a_judge_is_refused(tmp_path: Path) -> None:
    with pytest.raises(CalibrationError, match="no-judge"):
        make_sheet(write_report(tmp_path, judge_model=None), tmp_path / "sheet")


def test_an_existing_sheet_is_never_overwritten_by_accident(tmp_path: Path) -> None:
    report = write_report(tmp_path)
    make_sheet(report, tmp_path / "sheet", size=5)

    with pytest.raises(CalibrationError, match="already has"):
        make_sheet(report, tmp_path / "sheet", size=5)
    make_sheet(report, tmp_path / "sheet", size=5, force=True)


def test_cells_that_a_spreadsheet_would_run_as_formulas_are_defused(tmp_path: Path) -> None:
    report = write_report(tmp_path)
    data = json.loads(report.read_text(encoding="utf-8"))
    for case in data["passes"][0]["cases"]:
        case["record"]["draft_reply"] = '=HYPERLINK("https://evil.example","click")'
    report.write_text(json.dumps(data), encoding="utf-8")

    make_sheet(report, tmp_path / "sheet", size=3)

    rows = read_csv(tmp_path / "sheet" / SHEET_CSV)
    assert all(row["reply"].startswith("'=HYPERLINK") for row in rows)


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


def test_a_generous_judge_shows_a_positive_difference_and_both_reasons(tmp_path: Path) -> None:
    make_sheet(write_report(tmp_path), tmp_path / "sheet", size=12)
    key_path = tmp_path / "sheet" / KEY_JSON
    filled = fill(tmp_path / "sheet" / SHEET_CSV, judge_as_text(key_path, shift=-2), sep=";")
    out = tmp_path / "calibration.md"

    assert main(["compare", "--sheet", str(filled), "--key", str(key_path), "--out", str(out)]) == 0

    doc = out.read_text(encoding="utf-8")
    assert "| `tone` | 12 | 0% | 0% |" in doc
    assert "| +2.00 |" in doc
    assert "judge more generous" in doc
    assert "human says tone" in doc
    assert "JUDGE-REASON-tone-" in doc


def test_the_sheet_is_validated_before_anything_is_computed(tmp_path: Path) -> None:
    key = make_sheet(write_report(tmp_path), tmp_path / "sheet", size=4)
    ids = [c.case_id for c in key.cases]
    scores = judge_as_text(tmp_path / "sheet" / KEY_JSON)
    scores[ids[0]]["grounded"] = ""
    scores[ids[1]]["tone"] = "6"
    scores[ids[2]]["answers_question"] = "good"
    filled = fill(tmp_path / "sheet" / SHEET_CSV, scores)
    rows = [row for row in read_csv(filled) if row["case_id"] != ids[3]]
    rows.append({**rows[0], "case_id": "not-a-case"})
    write_rows(filled, rows)

    with pytest.raises(CalibrationError) as raised:
        read_sheet(filled, key)

    message = str(raised.value)
    assert f"{ids[0]}: grounded must be a whole number 1-5 (empty)" in message
    assert f"{ids[1]}: tone must be a whole number 1-5 ('6')" in message
    assert f"{ids[2]}: answers_question must be a whole number 1-5 ('good')" in message
    assert "'not-a-case' is not in the key" in message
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
        c.case_id: dict.fromkeys(CRITERIA, " 4.0 ") for c in key.cases
    }
    scores[key.cases[0].case_id]["tone"] = "4,0"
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
    assert "Sheet with 6 cases" in out
    assert "JUDGE-REASON" not in out
    assert (tmp_path / "sheet" / SHEET_CSV).exists()

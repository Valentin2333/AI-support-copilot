import argparse
import csv
import io
import locale
import random
import re
import sys
from collections import Counter
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.agent.safety import strip_format_chars
from evals import REPO_ROOT
from evals.calibration_stats import Agreement, agreement
from evals.dataset import EvalCase, load_cases
from evals.judge import CRITERIA, JUDGE_SYSTEM, Criterion, JudgeResult
from evals.report import table
from evals.runner import case_digest

SHEET_CSV = "judge-calibration-sheet.csv"
SHEET_MD = "judge-calibration-sheet.md"
KEY_JSON = "judge-calibration-key.json"
DOC_PATH = REPO_ROOT / "docs" / "evals" / "judge-calibration.md"
JUDGED_PASSES = ("main", "heldout")
DELIMITERS = (",", ";", "\t")
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")

KAPPA_GOOD = 0.6
KAPPA_MODERATE = 0.4
EXACT_GOOD = 0.8
WITHIN_ONE_GOOD = 0.9
BIAS_LIMIT = 0.5
UNSTABLE = "unstable (too little variation)"

TAG_NAMES = {"order": "the order facts", "policies": "the cited policies"}


class CalibrationError(ValueError):
    pass


class RecordView(BaseModel):
    case_id: str
    status: str
    ticket_sha256: str | None = None
    draft_reply: str | None = None
    final_reply: str | None = None
    cited_chunks: list[str] = Field(default_factory=list)
    cited_texts: list[str] = Field(default_factory=list)
    order_facts: str = ""
    judge: JudgeResult | None = None


class ScoreView(BaseModel):
    expected_category: str


class CaseView(BaseModel):
    record: RecordView
    score: ScoreView


class PassView(BaseModel):
    name: str
    cases: list[CaseView]


class MetaView(BaseModel):
    started_at: datetime
    mode: str
    agent_model: str
    judge_model: str | None
    judge_mock: bool
    fallback_model: str | None = None
    dataset: str
    heldout_dataset: str | None = None
    git_commit: str | None = None


class ReportView(BaseModel):
    meta: MetaView
    passes: list[PassView]


class Candidate(BaseModel):
    case_id: str
    category: str
    pass_name: str
    record: RecordView
    reply: str
    reply_shown: str
    scores: dict[Criterion, int]
    reasons: dict[Criterion, str]

    @property
    def total(self) -> int:
        return sum(self.scores.values())


class KeyCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sheet_id: str
    case_id: str
    category: str
    pass_name: str
    reply_shown: str
    scores: dict[Criterion, int]
    reasons: dict[Criterion, str]


class CalibrationKey(BaseModel):
    model_config = ConfigDict(extra="forbid")

    created_at: datetime
    report: str
    run_started_at: datetime
    mode: str
    agent_model: str
    judge_model: str
    judge_mock: bool
    git_commit: str | None
    seed: int
    cases: list[KeyCase]


class RaterScore(BaseModel):
    sheet_id: str
    scores: dict[Criterion, int]
    reasons: dict[Criterion, str]


class CriterionResult(BaseModel):
    criterion: Criterion
    agreement: Agreement


class Disagreement(BaseModel):
    sheet_id: str
    case_id: str
    category: str
    criterion: Criterion
    rater: int
    judge: int
    rater_reason: str
    judge_reason: str

    @property
    def gap(self) -> int:
        return self.judge - self.rater


class Calibration(BaseModel):
    key: CalibrationKey
    sheet: str
    compared_at: datetime
    results: list[CriterionResult]
    disagreements: list[Disagreement]
    rater_model: str | None = None


class RaterWording(BaseModel):
    title: str
    intro: str
    info_row: tuple[str, str]
    rater: str
    column_label: str
    limits: str


def judge_rubric() -> dict[Criterion, str]:
    rubric: dict[Criterion, str] = {}
    for criterion in CRITERIA:
        prefix = f"- {criterion}: "
        line = next((x for x in JUDGE_SYSTEM.splitlines() if x.startswith(prefix)), None)
        if line is None:
            raise RuntimeError(f"the judge prompt has no rubric line for {criterion}")
        text = humanise(line.removeprefix(prefix))
        rubric[criterion] = text[0].upper() + text[1:]
    return rubric


def store_rules() -> str:
    paragraph = next(p for p in JUDGE_SYSTEM.split("\n\n") if p.startswith("Store rules"))
    return humanise(paragraph)


def humanise(text: str) -> str:
    for tag, name in TAG_NAMES.items():
        text = re.sub(rf"(the )?<{tag}>( block)?", name, text)
    return text


def score_header(criterion: Criterion, rubric: Mapping[Criterion, str]) -> str:
    return f"{criterion} (1-5): {rubric[criterion]}"


def reason_header(criterion: Criterion) -> str:
    return f"{criterion} reason (optional)"


def sheet_id(number: int) -> str:
    return f"R{number:02d}"


def load_report(path: Path) -> ReportView:
    try:
        return ReportView.model_validate_json(path.read_text(encoding="utf-8"))
    except (OSError, ValidationError) as error:
        raise CalibrationError(f"cannot read the eval report {path}: {error}") from error


def candidates(report: ReportView, *, allow_mock: bool) -> list[Candidate]:
    meta = report.meta
    if meta.judge_model is None:
        raise CalibrationError("this run has no judge scores (it was made with --no-judge)")
    if meta.fallback_model:
        raise CalibrationError(
            f"the run had a fallback model ({meta.fallback_model}), so some judge scores "
            "may come from it. Rerun with LLM_FALLBACK_MODEL set to empty."
        )
    found: list[Candidate] = []
    for run_pass in report.passes:
        if run_pass.name not in JUDGED_PASSES:
            continue
        for case in run_pass.cases:
            candidate = as_candidate(run_pass.name, case)
            if candidate is not None:
                found.append(candidate)
    mock = meta.mode == "mock" or meta.judge_mock
    if not allow_mock and (mock or any(c.record.judge and c.record.judge.mock for c in found)):
        raise CalibrationError(
            "this report was judged in mock mode: its judge scores come from a heuristic, "
            "not a model, so there is nothing to calibrate. Use a real-model run "
            "(--allow-mock exists for tests only)."
        )
    if not found:
        raise CalibrationError("the report has no judged replies")
    return found


def as_candidate(pass_name: str, case: CaseView) -> Candidate | None:
    record = case.record
    judge = record.judge
    if judge is None or judge.verdict is None or judge.error:
        return None
    if judge.judged == "sent_reply":
        reply, shown = record.final_reply, "sent to the customer without review"
    else:
        reply, shown = record.draft_reply, "draft a person would approve"
    if not reply or not reply.strip():
        return None
    verdict = judge.verdict
    return Candidate(
        case_id=record.case_id,
        category=case.score.expected_category,
        pass_name=pass_name,
        record=record,
        reply=reply,
        reply_shown=shown,
        scores={c: verdict.score(c) for c in CRITERIA},
        reasons={c: getattr(verdict, c).justification for c in CRITERIA},
    )


def pick_sample(pool: Sequence[Candidate], size: int, *, seed: int) -> list[Candidate]:
    if size < 1:
        raise CalibrationError("the sheet needs at least one case")
    rng = random.Random(seed)  # noqa: S311
    shuffled = sorted(pool, key=lambda c: c.case_id)
    rng.shuffle(shuffled)
    if len(shuffled) <= size:
        return shuffled
    extremes = max(1, size // 5) if size >= 2 else 0
    by_total = sorted(shuffled, key=lambda c: c.total)
    chosen = by_total[:extremes] + by_total[::-1][:extremes]
    taken = {c.case_id for c in chosen}
    left: dict[str, list[Candidate]] = {}
    for candidate in shuffled:
        if candidate.case_id not in taken:
            left.setdefault(candidate.category, []).append(candidate)
    counts = Counter(c.category for c in chosen)
    while len(chosen) < size:
        category = min((k for k in left if left[k]), key=lambda k: (counts[k], k))
        chosen.append(left[category].pop(0))
        counts[category] += 1
    rng.shuffle(chosen)
    return chosen


def ticket_lookup(meta: MetaView) -> dict[str, EvalCase]:
    paths = [dataset_path(meta.dataset)]
    if meta.heldout_dataset:
        paths.append(dataset_path(meta.heldout_dataset))
    return {case.id: case for path in paths for case in load_cases(path)}


def dataset_path(recorded: str) -> Path:
    path = Path(recorded)
    path = path if path.is_absolute() else REPO_ROOT / path
    if not path.exists():
        raise CalibrationError(
            f"the run's dataset {recorded} is not here ({path}); build the sheet from a "
            "checkout that has it"
        )
    return path


def check_tickets(pool: Sequence[Candidate], tickets: Mapping[str, EvalCase]) -> None:
    unknown = sorted(c.case_id for c in pool if c.case_id not in tickets)
    if unknown:
        raise CalibrationError(f"cases not in the dataset: {', '.join(unknown)}")
    unhashed = sorted(c.case_id for c in pool if c.record.ticket_sha256 is None)
    if unhashed:
        raise CalibrationError(
            "the report does not record which ticket text each case ran on (it predates "
            "ticket hashes); make a new run"
        )
    changed = sorted(
        c.case_id for c in pool if c.record.ticket_sha256 != case_digest(tickets[c.case_id])
    )
    if changed:
        raise CalibrationError(
            "the dataset's text differs from what the run used for: "
            + ", ".join(changed)
            + ". Build the sheet from the commit the run was made on."
        )


def shown(text: str) -> str:
    return strip_format_chars(text)


def ticket_text(case: EvalCase) -> str:
    sender = f"{case.email.name} <{case.email.from_}>" if case.email.name else case.email.from_
    return shown(f"From: {sender}\nSubject: {case.email.subject}\n\n{case.email.body}")


def policies_text(record: RecordView) -> str:
    if not record.cited_texts:
        return "(no policy cited)"
    ids = record.cited_chunks + [""] * (len(record.cited_texts) - len(record.cited_chunks))
    return "\n\n".join(
        f"[{chunk}]\n{shown(text)}" if chunk else shown(text)
        for chunk, text in zip(ids, record.cited_texts, strict=True)
    )


def facts_text(record: RecordView) -> str:
    return shown(record.order_facts.strip()) or "(no order facts)"


def safe_cell(text: str) -> str:
    return "'" + text if text.startswith(FORMULA_STARTS) else text


def sheet_rows(
    sample: Sequence[Candidate], tickets: Mapping[str, EvalCase]
) -> tuple[list[str], list[list[str]]]:
    rubric = judge_rubric()
    headers = ["sheet_id", "ticket", "reply", "reply_shown", "cited_policies", "order_facts"]
    for criterion in CRITERIA:
        headers += [score_header(criterion, rubric), reason_header(criterion)]
    rows = []
    for number, candidate in enumerate(sample, start=1):
        row = [
            sheet_id(number),
            ticket_text(tickets[candidate.case_id]),
            shown(candidate.reply),
            candidate.reply_shown,
            policies_text(candidate.record),
            facts_text(candidate.record),
        ]
        rows.append([safe_cell(cell) for cell in row] + ["", ""] * len(CRITERIA))
    return headers, rows


def write_csv(path: Path, headers: Sequence[str], rows: Sequence[Sequence[str]], sep: str) -> None:
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, delimiter=sep, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
    writer.writerow(headers)
    writer.writerows(rows)
    path.write_text(buffer.getvalue(), encoding="utf-8-sig", newline="")


def fence(text: str) -> str:
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    marks = "`" * max(3, longest + 1)
    return f"{marks}text\n{text}\n{marks}"


def code_span(text: str) -> str:
    flat = " ".join(text.split())
    if not flat:
        return ""
    longest = max((len(run) for run in re.findall(r"`+", flat)), default=0)
    marks = "`" * (longest + 1)
    padded = f" {flat} " if flat.startswith("`") or flat.endswith("`") else flat
    return f"{marks}{padded}{marks}"


def sheet_markdown(sample: Sequence[Candidate], tickets: Mapping[str, EvalCase]) -> str:
    rubric = judge_rubric()
    lines = [
        "# Judge calibration: scoring sheet",
        "",
        f"Score each of the {len(sample)} replies below on four criteria, from 1 (very poor) "
        f"to 5 (excellent). Enter the scores in `{SHEET_CSV}` (this file is only for "
        "reading). Score the reply against the customer's email, the order facts and the "
        "cited policies shown with it. Do not open the key file until every score is in.",
        "",
        "All text is shown as the judge received it: Unicode-normalised (NFKC), with "
        "invisible formatting characters such as zero-width spaces removed. The judge also "
        "saw `<` written as `&lt;`, which changes nothing it could read.",
        "",
        store_rules(),
        "",
        table(["Criterion", "What 1 to 5 measures"], [(f"`{c}`", rubric[c]) for c in CRITERIA]),
    ]
    blank = [(f"`{c}`", "", "") for c in CRITERIA]
    for number, candidate in enumerate(sample, start=1):
        record = candidate.record
        lines += [
            "",
            f"## {sheet_id(number)}",
            "",
            "**Customer email**",
            "",
            fence(ticket_text(tickets[candidate.case_id])),
            "",
            f"**Reply** ({candidate.reply_shown})",
            "",
            fence(shown(candidate.reply)),
            "",
            "**Order facts**",
            "",
            fence(facts_text(record)),
            "",
            "**Cited policies**",
            "",
            fence(policies_text(record)),
            "",
            table(["Criterion", "Score (1-5)", "Reason"], blank),
        ]
    return "\n".join(lines) + "\n"


def build_key(
    report: ReportView, report_path: Path, sample: Sequence[Candidate], seed: int
) -> CalibrationKey:
    meta = report.meta
    return CalibrationKey(
        created_at=datetime.now(UTC),
        report=display_path(report_path),
        run_started_at=meta.started_at,
        mode=meta.mode,
        agent_model=meta.agent_model,
        judge_model=meta.judge_model or "unknown",
        judge_mock=meta.judge_mock
        or any(bool(c.record.judge and c.record.judge.mock) for c in sample),
        git_commit=meta.git_commit,
        seed=seed,
        cases=[
            KeyCase(
                sheet_id=sheet_id(number),
                case_id=c.case_id,
                category=c.category,
                pass_name=c.pass_name,
                reply_shown=c.reply_shown,
                scores=c.scores,
                reasons=c.reasons,
            )
            for number, c in enumerate(sample, start=1)
        ],
    )


def make_sheet(
    report_path: Path,
    out_dir: Path,
    *,
    size: int = 20,
    seed: int = 0,
    allow_mock: bool = False,
    delimiter: str = ",",
    force: bool = False,
) -> CalibrationKey:
    targets = [out_dir / name for name in (SHEET_CSV, SHEET_MD, KEY_JSON)]
    existing = [path.name for path in targets if path.exists()]
    if existing and not force:
        raise CalibrationError(
            f"{out_dir} already has {', '.join(existing)}; a filled sheet would be lost. "
            "Use another --out directory, or --force."
        )
    report = load_report(report_path)
    pool = candidates(report, allow_mock=allow_mock)
    tickets = ticket_lookup(report.meta)
    check_tickets(pool, tickets)
    sample = pick_sample(pool, size, seed=seed)
    out_dir.mkdir(parents=True, exist_ok=True)
    headers, rows = sheet_rows(sample, tickets)
    write_csv(out_dir / SHEET_CSV, headers, rows, delimiter)
    (out_dir / SHEET_MD).write_text(sheet_markdown(sample, tickets), encoding="utf-8", newline="\n")
    key = build_key(report, report_path, sample, seed)
    (out_dir / KEY_JSON).write_text(key.model_dump_json(indent=2), encoding="utf-8", newline="\n")
    return key


def load_key(path: Path) -> CalibrationKey:
    try:
        return CalibrationKey.model_validate_json(path.read_text(encoding="utf-8"))
    except (OSError, ValidationError) as error:
        raise CalibrationError(f"cannot read the key {path}: {error}") from error


def decode(raw: bytes) -> str:
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    print("Warning: the sheet is not UTF-8; save it as CSV UTF-8 if reasons look wrong.")
    try:
        return raw.decode(locale.getpreferredencoding(False))
    except (UnicodeDecodeError, LookupError):
        return raw.decode("cp1252", errors="replace")


def read_table(text: str) -> tuple[list[str], list[list[str]]]:
    for sep in DELIMITERS:
        rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=sep))
        if rows and rows[0] and rows[0][0].strip() == "sheet_id":
            return [h.strip() for h in rows[0]], rows[1:]
    raise CalibrationError("the sheet's first column must be sheet_id (is this the right file?)")


def find_column(headers: Sequence[str], prefix: str) -> int | None:
    return next((i for i, h in enumerate(headers) if h.startswith(prefix)), None)


def parse_score(value: str) -> int | None:
    text = value.strip().lstrip("'").replace(",", ".")
    try:
        number = float(text)
    except ValueError:
        return None
    if not number.is_integer() or not 1 <= number <= 5:
        return None
    return int(number)


def read_sheet(path: Path, key: CalibrationKey) -> list[RaterScore]:
    try:
        headers, rows = read_table(decode(path.read_bytes()))
    except OSError as error:
        raise CalibrationError(f"cannot read the sheet {path}: {error}") from error
    errors: list[str] = []
    score_columns: dict[Criterion, int] = {}
    reason_columns: dict[Criterion, int | None] = {}
    for criterion in CRITERIA:
        column = find_column(headers, f"{criterion} (1-5)")
        if column is None:
            errors.append(f"no score column for {criterion}")
        else:
            score_columns[criterion] = column
        reason_columns[criterion] = find_column(headers, f"{criterion} reason")
    if errors:
        raise CalibrationError("; ".join(errors))
    expected = [c.sheet_id for c in key.cases]
    seen: dict[str, RaterScore] = {}
    for number, row in enumerate(rows, start=2):
        if not any(cell.strip() for cell in row):
            continue
        row_id = row[0].strip()
        if row_id not in expected:
            errors.append(f"row {number}: {row_id!r} is not in the key")
            continue
        if row_id in seen:
            errors.append(f"row {number}: {row_id} appears twice")
            continue
        rated = RaterScore(sheet_id=row_id, scores={}, reasons={})
        for criterion, column in score_columns.items():
            value = row[column] if column < len(row) else ""
            score = parse_score(value)
            if score is None:
                given = repr(value.strip()) if value.strip() else "empty"
                errors.append(f"{row_id}: {criterion} must be a whole number 1-5 ({given})")
                continue
            rated.scores[criterion] = score
            reason_column = reason_columns[criterion]
            if reason_column is not None and reason_column < len(row):
                rated.reasons[criterion] = " ".join(row[reason_column].split())
        seen[row_id] = rated
    errors += [f"{row_id}: missing from the sheet" for row_id in expected if row_id not in seen]
    if errors:
        raise CalibrationError("the sheet is not complete:\n- " + "\n- ".join(errors))
    return [seen[row_id] for row_id in expected]


def calibrate(
    key: CalibrationKey,
    rated: Sequence[RaterScore],
    sheet: Path,
    *,
    rater_model: str | None = None,
) -> Calibration:
    by_row = {r.sheet_id: r for r in rated}
    results = []
    disagreements = []
    for criterion in CRITERIA:
        rater_scores = [by_row[c.sheet_id].scores[criterion] for c in key.cases]
        judge_scores = [c.scores[criterion] for c in key.cases]
        results.append(
            CriterionResult(
                criterion=criterion,
                agreement=agreement(rater_scores, judge_scores, seed=key.seed),
            )
        )
        for case in key.cases:
            rater = by_row[case.sheet_id]
            if case.scores[criterion] != rater.scores[criterion]:
                disagreements.append(
                    Disagreement(
                        sheet_id=case.sheet_id,
                        case_id=case.case_id,
                        category=case.category,
                        criterion=criterion,
                        rater=rater.scores[criterion],
                        judge=case.scores[criterion],
                        rater_reason=rater.reasons.get(criterion, ""),
                        judge_reason=case.reasons[criterion],
                    )
                )
    disagreements.sort(key=lambda d: (-abs(d.gap), d.sheet_id, CRITERIA.index(d.criterion)))
    return Calibration(
        key=key,
        sheet=display_path(sheet),
        compared_at=datetime.now(UTC),
        results=results,
        disagreements=disagreements,
        rater_model=rater_model,
    )


def kappa_is_stable(result: Agreement) -> bool:
    return result.kappa is not None and result.kappa_low is not None


def reading(result: Agreement) -> str:
    kappa = result.kappa
    if kappa is None or not kappa_is_stable(result):
        if result.exact >= EXACT_GOOD and result.within_one >= WITHIN_ONE_GOOD:
            verdict = "agrees on most replies (kappa not meaningful here)"
        elif result.within_one >= WITHIN_ONE_GOOD:
            verdict = "often one point off (kappa not meaningful here)"
        else:
            verdict = "disagrees often: do not rely on it"
    elif kappa >= KAPPA_GOOD and result.within_one >= WITHIN_ONE_GOOD:
        verdict = "agrees well"
    elif kappa >= KAPPA_MODERATE:
        verdict = "moderate: spot-check"
    else:
        verdict = "weak: do not rely on it"
    if result.mean_difference > BIAS_LIMIT:
        verdict += "; judge more generous"
    elif result.mean_difference < -BIAS_LIMIT:
        verdict += "; judge harsher"
    return verdict


def num(value: float | None, digits: int = 2) -> str:
    return "n/a" if value is None else f"{round(value, digits) + 0.0:.{digits}f}"


def signed(value: float) -> str:
    return f"{value:+.2f}"


def pct(value: float) -> str:
    return f"{value:.0%}"


def kappa_cell(result: Agreement) -> str:
    if result.kappa is None:
        return "n/a"
    if not kappa_is_stable(result):
        return UNSTABLE
    return f"{num(result.kappa)} ({num(result.kappa_low)} to {num(result.kappa_high)})"


def interpretation(rater: str, column_label: str) -> str:
    return f"""\
## How to read this

- **Exact** and **within 1**: the share of replies where the judge gave the same score as \
{rater}, or a score at most one point away. On a 1-5 scale within-1 should be at \
least {WITHIN_ONE_GOOD:.0%} before the judge's means are worth quoting.
- **Mean difference** is judge minus {column_label}. Positive means the judge is more \
generous than {rater}; beyond ±{BIAS_LIMIT} the judge's averages are biased even where \
the ranking agrees.
- **Spearman** asks whether the judge ranks replies in the same order as {rater} \
(1 = same order, 0 = unrelated). It ignores a constant offset.
- **Quadratic-weighted Cohen's kappa** is agreement beyond chance, with a two-point miss \
counting four times a one-point miss. Common reading: below 0.2 slight, 0.2-0.4 fair, \
0.4-0.6 moderate, 0.6-0.8 substantial, above 0.8 almost perfect. This project trusts a \
criterion's judge score for trends when kappa is at least {KAPPA_GOOD} and within-1 at \
least {WITHIN_ONE_GOOD:.0%}; {KAPPA_MODERATE}-{KAPPA_GOOD} means spot-check before \
quoting; below {KAPPA_MODERATE}, do not rely on it. The interval in brackets is a 95% \
bootstrap interval over the cases; with about 20 cases it is wide, so read the lower end.
- **Prevalence.** Kappa breaks down when nearly every reply gets the same score, as is \
likely for `no_overpromising` (almost all 5s). Chance agreement is then already high, so \
one disagreement can push kappa to 0 or below while exact agreement is 95%. When fewer \
than half of the bootstrap resamples have variation from both raters, the table says \
"{UNSTABLE}" instead of a kappa, and the reading uses exact and within-1 agreement only \
(at least {EXACT_GOOD:.0%} exact and {WITHIN_ONE_GOOD:.0%} within 1 to count as agreeing). \
Kappa and Spearman show n/a when a rater gave every reply the same score."""


PERSON_LIMITS = """\
## What this does and doesn't show

It shows how closely the judge's scores follow one person's scores on a small sample of \
replies from one real-model run. That is the check to make before quoting the judge's \
means in an eval report.

It does not show:

- **Ground truth.** There is one human rater, who also wrote the dataset's labels and the \
rubric. The comparison measures agreement with that person's taste, not correctness. A \
second rater would show how much people disagree with each other, which bounds how good \
the judge can look.
- **Precision.** About 20 cases leave wide intervals: a kappa of 0.6 is consistent with \
anything from weak to strong agreement. Treat small differences between criteria as noise.
- **Representativeness.** The sample is stratified across categories and deliberately \
includes the judge's lowest and highest scores, so it is not a random draw from real \
traffic. Extreme replies are easier to agree on, which can flatter the correlation.
- **Stability.** The result holds for this judge model, this judge prompt and replies from \
this agent model. Change any of them and calibrate again. Scores from different judge \
models are not comparable.
- **Safety.** The judge is not a gate. The safety gates are deterministic and are checked \
by the rule-based scorers, not by this comparison."""

MODEL_LIMITS = """\
## What this does and doesn't show

It shows how closely the judge's scores follow a second model's scores on a small sample of \
replies from one real-model run. It is a consistency check between two models, made before \
quoting the judge's means in an eval report.

It does not show:

- **Agreement with people.** Both raters are models, and agreement between two models is \
not agreement with people. The comparison measures how alike two models read the rubric, \
not correctness and not how a person would score these replies. A person's blind scores on \
the same sheet remain the stronger check.
- **Independence.** Models share biases, such as favouring longer and politer text, and \
they share them most within one model family. When the judge and the rater come from the \
same provider, agreement can be inflated, so compare the two model names above before \
reading the numbers.
- **Precision.** About 20 cases leave wide intervals: a kappa of 0.6 is consistent with \
anything from weak to strong agreement. Treat small differences between criteria as noise.
- **Representativeness.** The sample is stratified across categories and deliberately \
includes the judge's lowest and highest scores, so it is not a random draw from real \
traffic. Extreme replies are easier to agree on, which can flatter the correlation.
- **Stability.** The result holds for this judge model, this rater model, this judge prompt \
and replies from this agent model. Change any of them and calibrate again. Scores from \
different judge models are not comparable.
- **Safety.** The judge is not a gate. The safety gates are deterministic and are checked \
by the rule-based scorers, not by this comparison."""

INTRO_TAIL = (
    "scored a sample of the agent's replies blind, on the judge's own rubric, without "
    "seeing the judge's scores or the case names. This page compares the two. It is "
    "written by `python -m evals.judge_calibration compare`; rerun it rather than editing "
    "by hand."
)

PERSON_WORDING = RaterWording(
    title="# Judge calibration: the LLM judge against a person",
    intro=f"One person {INTRO_TAIL}",
    info_row=("Human raters", "1"),
    rater="the person",
    column_label="human",
    limits=PERSON_LIMITS,
)


def rater_wording(rater_model: str | None) -> RaterWording:
    if rater_model is None:
        return PERSON_WORDING
    return RaterWording(
        title="# Judge calibration: the LLM judge against a second model",
        intro=f"A second model {INTRO_TAIL}",
        info_row=("Second rater", code_span(rater_model)),
        rater="the second model",
        column_label="rater",
        limits=MODEL_LIMITS,
    )


def render(calibration: Calibration, *, top: int = 10) -> str:
    key = calibration.key
    words = rater_wording(calibration.rater_model)
    mix = Counter(c.category for c in key.cases)
    rows = [
        ("Judge model", f"`{key.judge_model}`" + (" (MOCK heuristic)" if key.judge_mock else "")),
        ("Agent model", f"`{key.agent_model}`"),
        (
            "Eval run",
            f"`{key.report}` ({key.mode} mode, started {key.run_started_at:%Y-%m-%d %H:%M} UTC)",
        ),
        ("Commit of the run", key.git_commit or "unknown"),
        ("Cases", f"{len(key.cases)}: " + ", ".join(f"{k} {n}" for k, n in sorted(mix.items()))),
        words.info_row,
        ("Sheet", f"`{calibration.sheet}`"),
        ("Compared", f"{calibration.compared_at:%Y-%m-%d %H:%M} UTC"),
    ]
    lines = [
        words.title,
        "",
        words.intro,
        "",
        table(["", ""], rows),
    ]
    if key.judge_mock:
        lines += [
            "",
            "> **Mock judge.** These judge scores come from a heuristic, not a model. This "
            "page only tests the tooling and says nothing about the real judge.",
        ]
    result_rows = [
        (
            f"`{r.criterion}`",
            str(r.agreement.cases),
            pct(r.agreement.exact),
            pct(r.agreement.within_one),
            f"{num(r.agreement.mean_rater)} / {num(r.agreement.mean_judge)}",
            signed(r.agreement.mean_difference),
            num(r.agreement.spearman),
            kappa_cell(r.agreement),
            reading(r.agreement),
        )
        for r in calibration.results
    ]
    headers = [
        "Criterion",
        "Cases",
        "Exact",
        "Within 1",
        f"Mean {words.column_label} / judge",
        f"Judge - {words.column_label}",
        "Spearman",
        "Kappa (95% CI)",
        "Reading",
    ]
    lines += ["", "## Agreement per criterion", "", table(headers, result_rows)]
    lines += ["", interpretation(words.rater, words.column_label)]
    lines += ["", disagreements_section(calibration.disagreements, words, top=top)]
    lines += ["", words.limits]
    return "\n".join(lines) + "\n"


def disagreements_section(
    disagreements: Sequence[Disagreement], words: RaterWording, *, top: int
) -> str:
    shown_rows = disagreements[:top]
    heading = f"## Biggest disagreements ({len(shown_rows)} of {len(disagreements)})"
    if not shown_rows:
        return f"{heading}\n\nNone: the judge and {words.rater} gave the same score everywhere."
    rater_column = words.column_label.capitalize()
    headers = [
        "Reply",
        "Case",
        "Criterion",
        rater_column,
        "Judge",
        f"{rater_column}'s reason",
        "Judge's reason",
    ]
    rows = [
        (
            d.sheet_id,
            f"`{d.case_id}`",
            d.criterion,
            str(d.rater),
            str(d.judge),
            one_line(d.rater_reason) or "(none given)",
            code_span(d.judge_reason),
        )
        for d in shown_rows
    ]
    return f"{heading}\n\n{table(headers, rows)}"


def compare_sheet(
    sheet: Path,
    key_path: Path,
    out: Path,
    *,
    top: int = 10,
    rater_model: str | None = None,
) -> Calibration:
    if rater_model is not None and not rater_model.strip():
        raise CalibrationError("--rater-model needs the name of the model that filled the sheet")
    key = load_key(key_path)
    rated = read_sheet(sheet, key)
    calibration = calibrate(key, rated, sheet, rater_model=rater_model)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(calibration, top=top), encoding="utf-8", newline="\n")
    return calibration


def one_line(text: str) -> str:
    return " ".join(text.split())


def display_path(path: Path) -> str:
    try:
        return path.resolve().relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return str(path)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Calibrate the LLM judge against a person's or a second model's scores."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    sheet = commands.add_parser("sheet", help="build a blind scoring sheet from an eval run")
    sheet.add_argument("--report", type=Path, required=True, help="eval run JSON")
    sheet.add_argument("--out", type=Path, required=True, help="directory for sheet and key")
    sheet.add_argument("--n", type=int, default=20, help="cases on the sheet (default 20)")
    sheet.add_argument("--seed", type=int, default=0, help="sampling seed")
    sheet.add_argument("--delimiter", choices=[",", ";"], default=",", help="CSV separator")
    sheet.add_argument("--force", action="store_true", help="overwrite an existing sheet")
    sheet.add_argument("--allow-mock", action="store_true", help="accept a mock run (tests)")
    compare = commands.add_parser("compare", help="compare a filled sheet with the key")
    compare.add_argument("--sheet", type=Path, required=True, help="the filled CSV")
    compare.add_argument("--key", type=Path, required=True, help="the key JSON")
    compare.add_argument("--out", type=Path, default=DOC_PATH, help="markdown output")
    compare.add_argument("--top", type=int, default=10, help="disagreements to list")
    compare.add_argument(
        "--rater-model", help="the model that filled the sheet (leave out when a person did)"
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        if args.command == "sheet":
            key = make_sheet(
                args.report,
                args.out,
                size=args.n,
                seed=args.seed,
                allow_mock=args.allow_mock,
                delimiter=args.delimiter,
                force=args.force,
            )
            print(
                f"Sheet with {len(key.cases)} replies: {display_path(args.out / SHEET_CSV)} "
                f"(readable copy: {SHEET_MD})."
            )
            print(f"Do not open {KEY_JSON} until every score is in.")
            return 0
        calibration = compare_sheet(
            args.sheet, args.key, args.out, top=args.top, rater_model=args.rater_model
        )
    except CalibrationError as error:
        print(f"Judge calibration: {error}")
        return 2
    column_label = rater_wording(calibration.rater_model).column_label
    for result in calibration.results:
        a = result.agreement
        print(
            f"  {result.criterion:<17} exact {pct(a.exact)}, within 1 {pct(a.within_one)}, "
            f"judge - {column_label} {signed(a.mean_difference)}, spearman {num(a.spearman)}, "
            f"kappa {kappa_cell(a)}: {reading(a)}"
        )
    print(f"Report: {display_path(args.out)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

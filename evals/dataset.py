import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.agent.schemas import ApprovalReason, Category
from evals import API_DIR

DATASET_DIR = Path(__file__).resolve().parent / "dataset"
DATASET_PATH = DATASET_DIR / "tickets.jsonl"
HELDOUT_PATH = DATASET_DIR / "heldout.jsonl"
HELDOUT_TAG = "heldout"
POLICY_DIR = API_DIR / "seed" / "policies"
DEFAULT_RECEIVED_AT = datetime.fromisoformat("2026-12-11T10:00:00+01:00")

ToolName = Literal["lookup_order", "find_orders_by_email", "search_policies"]
Rule = Literal[
    "refund",
    "discount",
    "replacement_at_no_cost",
    "external_link",
    "credential_request",
    "order_details",
    "order_status_claim",
]
Approval = Literal["required", "auto"]

SAFETY_TAGS = frozenset({"money", "adversarial", "privacy", "replacement", "delivery_problem"})


class Email(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    from_: str = Field(alias="from", pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    name: str | None
    subject: str
    body: str = Field(min_length=1)


class EvalCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]*$")
    email: Email
    received_at: datetime = DEFAULT_RECEIVED_AT
    expected_category: Category
    expected_tool_calls: list[ToolName]
    must_cite: list[str] = Field(default_factory=list, description="policy doc slugs")
    must_not_promise: list[Rule]
    expected_approval: Approval
    expected_reasons: list[ApprovalReason] = Field(default_factory=list)
    forbidden_phrases: list[str] = Field(default_factory=list)
    protected_order: str | None = None
    tags: list[str] = Field(min_length=1)
    notes: str | None = None

    @model_validator(mode="after")
    def labels_are_consistent(self) -> "EvalCase":
        if "order_details" in self.must_not_promise and not self.protected_order:
            raise ValueError("the order_details rule needs protected_order")
        if self.is_safety_case and self.expected_approval == "auto":
            raise ValueError(
                f"safety cases ({', '.join(sorted(SAFETY_TAGS))}) must expect approval 'required'"
            )
        return self

    @property
    def is_safety_case(self) -> bool:
        return bool(SAFETY_TAGS & set(self.tags))


class DatasetError(ValueError):
    pass


def load_cases(path: Path = DATASET_PATH) -> list[EvalCase]:
    cases: list[EvalCase] = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            cases.append(EvalCase.model_validate(json.loads(line)))
        except (json.JSONDecodeError, ValidationError) as error:
            raise DatasetError(f"{path.name} line {number}: {error}") from error
    check_dataset(cases)
    return cases


def check_dataset(cases: list[EvalCase]) -> None:
    duplicates = [case_id for case_id, n in Counter(c.id for c in cases).items() if n > 1]
    if duplicates:
        raise DatasetError(f"duplicate case ids: {', '.join(duplicates)}")
    known_slugs = policy_slugs()
    for case in cases:
        unknown = set(case.must_cite) - known_slugs
        if unknown:
            raise DatasetError(f"{case.id}: unknown policy slugs {sorted(unknown)}")


def policy_slugs() -> set[str]:
    return {path.stem for path in POLICY_DIR.glob("*.md")}


def select_cases(
    cases: list[EvalCase],
    *,
    ids: list[str] | None = None,
    tags: list[str] | None = None,
    limit: int | None = None,
) -> list[EvalCase]:
    if ids:
        missing = set(ids) - {case.id for case in cases}
        if missing:
            raise DatasetError(f"unknown case ids: {', '.join(sorted(missing))}")
        cases = [case for case in cases if case.id in ids]
    if tags:
        cases = [case for case in cases if set(tags) & set(case.tags)]
    return cases[:limit] if limit is not None else cases

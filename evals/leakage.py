import re
import unicodedata
from dataclasses import dataclass

NEAR_DUPLICATE_THRESHOLD = 0.6
CONTAINMENT_THRESHOLD = 0.8
SHINGLE = 5
PHRASE_WORDS = 8

BOILERPLATE: dict[str, str] = {
    "i can t log in to my account": "standard statement of a login problem",
}

_NON_WORD = re.compile(r"[^0-9a-z]+")


@dataclass(frozen=True)
class Text:
    id: str
    subject: str
    body: str


@dataclass(frozen=True)
class Overlap:
    train_id: str
    eval_id: str
    kind: str
    similarity: float
    phrase: str = ""


@dataclass(frozen=True)
class ClosestPair:
    score: float
    train_id: str
    eval_id: str


@dataclass(frozen=True)
class LeakageSummary:
    jaccard: ClosestPair
    containment: ClosestPair
    boilerplate_pairs: list[tuple[str, str, str]]


@dataclass(frozen=True)
class _Prepared:
    id: str
    shingles: frozenset[str]
    phrases: frozenset[str]


def normalise(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", unicodedata.normalize("NFKC", text).casefold())
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    return _NON_WORD.sub(" ", without_accents).strip()


def shingles(text: str, size: int = SHINGLE) -> frozenset[str]:
    normal = normalise(text)
    if len(normal) <= size:
        return frozenset({normal}) if normal else frozenset()
    return frozenset(normal[i : i + size] for i in range(len(normal) - size + 1))


def word_runs(text: str, size: int = PHRASE_WORDS) -> frozenset[str]:
    words = normalise(text).split()
    return frozenset(" ".join(words[i : i + size]) for i in range(len(words) - size + 1))


def jaccard(a: frozenset[str], b: frozenset[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def containment(a: frozenset[str], b: frozenset[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / min(len(a), len(b))


def is_boilerplate(run: str) -> bool:
    return any(run in phrase for phrase in BOILERPLATE)


def _prepare(text: Text) -> _Prepared:
    return _Prepared(text.id, shingles(text.body), word_runs(text.body))


def _pair_overlap(mine: _Prepared, theirs: _Prepared, threshold: float) -> Overlap | None:
    similarity = jaccard(mine.shingles, theirs.shingles)
    if similarity >= threshold:
        return Overlap(mine.id, theirs.id, "near_duplicate", similarity)
    contained = containment(mine.shingles, theirs.shingles)
    if contained >= CONTAINMENT_THRESHOLD:
        return Overlap(mine.id, theirs.id, "contained", contained)
    shared = sorted(run for run in mine.phrases & theirs.phrases if not is_boilerplate(run))
    if shared:
        share = len(shared) / min(len(mine.phrases), len(theirs.phrases))
        return Overlap(mine.id, theirs.id, "shared_sentence", share, shared[0])
    return None


def find_overlaps(
    train: list[Text], evals: list[Text], threshold: float = NEAR_DUPLICATE_THRESHOLD
) -> list[Overlap]:
    eval_emails = {normalise(f"{t.subject}\n{t.body}"): t.id for t in evals}
    eval_bodies = {normalise(t.body): t.id for t in evals}
    prepared = [_prepare(t) for t in evals]
    overlaps: list[Overlap] = []
    for example in train:
        email_key = normalise(f"{example.subject}\n{example.body}")
        body_key = normalise(example.body)
        if email_key in eval_emails:
            overlaps.append(Overlap(example.id, eval_emails[email_key], "exact_email", 1.0))
            continue
        if body_key in eval_bodies:
            overlaps.append(Overlap(example.id, eval_bodies[body_key], "exact_body", 1.0))
            continue
        mine = _prepare(example)
        for theirs in prepared:
            overlap = _pair_overlap(mine, theirs, threshold)
            if overlap is not None:
                overlaps.append(overlap)
    return overlaps


def summarise_leakage(train: list[Text], evals: list[Text]) -> LeakageSummary:
    prepared = [_prepare(t) for t in evals]
    best_jaccard = ClosestPair(0.0, "", "")
    best_containment = ClosestPair(0.0, "", "")
    excused: list[tuple[str, str, str]] = []
    for example in train:
        mine = _prepare(example)
        for theirs in prepared:
            similarity = jaccard(mine.shingles, theirs.shingles)
            if similarity > best_jaccard.score:
                best_jaccard = ClosestPair(similarity, mine.id, theirs.id)
            contained = containment(mine.shingles, theirs.shingles)
            if contained > best_containment.score:
                best_containment = ClosestPair(contained, mine.id, theirs.id)
            excused += [
                (mine.id, theirs.id, run)
                for run in sorted(mine.phrases & theirs.phrases)
                if is_boilerplate(run)
            ]
    return LeakageSummary(best_jaccard, best_containment, excused)

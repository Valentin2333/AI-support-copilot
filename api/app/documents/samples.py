import json
from functools import lru_cache
from pathlib import Path

from app.documents.models import DocumentExtraction, SampleDocument, SampleManifest

SAMPLES_DIR = Path(__file__).resolve().parents[2] / "seed" / "documents"
MANIFEST_PATH = SAMPLES_DIR / "manifest.json"
MOCK_FIXTURES_PATH = SAMPLES_DIR / "mock_fixtures.json"


class UnknownSample(LookupError):
    pass


@lru_cache
def sample_manifest() -> dict[str, SampleDocument]:
    manifest = SampleManifest.model_validate_json(MANIFEST_PATH.read_text(encoding="utf-8"))
    return {sample.id: sample for sample in manifest.samples}


def sample(sample_id: str) -> SampleDocument:
    found = sample_manifest().get(sample_id)
    if found is None:
        raise UnknownSample(sample_id)
    return found


def sample_bytes(sample_id: str) -> bytes:
    return (SAMPLES_DIR / sample(sample_id).file).read_bytes()


@lru_cache
def mock_fixtures() -> dict[str, DocumentExtraction]:
    raw = json.loads(MOCK_FIXTURES_PATH.read_text(encoding="utf-8"))
    return {digest: DocumentExtraction.model_validate(value) for digest, value in raw.items()}

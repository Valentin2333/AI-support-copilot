import re
from collections.abc import Sequence
from datetime import date, datetime
from decimal import Decimal

from app.documents.models import (
    MAX_LINE_ITEMS,
    DocumentExtraction,
    DocumentType,
    ExtractedLineItem,
)
from app.documents.samples import mock_fixtures

_TYPES: tuple[tuple[DocumentType, re.Pattern[str]], ...] = (
    ("return_label", re.compile(r"\breturn(s)? label\b", re.IGNORECASE)),
    ("invoice", re.compile(r"\binvoice\b", re.IGNORECASE)),
    ("receipt", re.compile(r"\breceipt\b", re.IGNORECASE)),
)
_ORDER = re.compile(r"\border\s*(?:number|no\.?|nr\.?)?\s*[:#]?\s*#?\s*(\d{3,10})\b", re.IGNORECASE)
_ISO_DATE = re.compile(
    r"\b(?:invoice |receipt |order )?date\s*:?\s*(\d{4}-\d{2}-\d{2})\b", re.IGNORECASE
)
_LONG_DATE = re.compile(
    r"\b(?:invoice |receipt |order )?date\s*:?\s*(\d{1,2} [A-Z][a-z]+ \d{4})\b", re.IGNORECASE
)
_TOTAL = re.compile(
    r"(?<!sub)\btotal(?: due| paid| amount)?\s*:?\s*(EUR|USD|GBP|€|\$|£)?\s*"
    r"(\d{1,9}[.,]\d{2})\s*(EUR|USD|GBP)?",
    re.IGNORECASE,
)
_SELLER = re.compile(r"^\s*(?:seller|sold by|from)\s*:\s*(.+?)\s*$", re.IGNORECASE | re.MULTILINE)
_LINE_ITEM = re.compile(
    r"^\s*(?P<description>[A-Za-z][^\n]*?)\s+(?P<quantity>\d{1,4})\s*x\s*"
    r"(?:EUR\s*)?\d{1,9}[.,]\d{2}\s+(?:EUR\s*)?(?P<amount>\d{1,9}[.,]\d{2})\s*$",
    re.MULTILINE,
)
_SYMBOLS = {"€": "EUR", "$": "USD", "£": "GBP"}


def mock_extraction(text_pages: Sequence[str], sha256: str) -> DocumentExtraction:
    fixture = mock_fixtures().get(sha256)
    if fixture is not None:
        return fixture
    text = "\n".join(text_pages)
    if not text.strip():
        return DocumentExtraction(document_type="photo")
    return parse_text(text)


def parse_text(text: str) -> DocumentExtraction:
    total, currency = total_and_currency(text)
    return DocumentExtraction(
        document_type=document_type(text),
        order_number=first_group(_ORDER, text),
        document_date=document_date(text),
        total_amount=total,
        currency=currency,
        seller_name=seller_name(text),
        line_items=line_items(text),
    )


def document_type(text: str) -> DocumentType:
    return next((kind for kind, pattern in _TYPES if pattern.search(text)), "other")


def first_group(pattern: re.Pattern[str], text: str) -> str | None:
    match = pattern.search(text)
    return match.group(1) if match else None


def document_date(text: str) -> date | None:
    iso = first_group(_ISO_DATE, text)
    if iso:
        try:
            return date.fromisoformat(iso)
        except ValueError:
            return None
    long = first_group(_LONG_DATE, text)
    if long:
        try:
            return datetime.strptime(long, "%d %B %Y").date()
        except ValueError:
            return None
    return None


def total_and_currency(text: str) -> tuple[Decimal | None, str | None]:
    matches = list(_TOTAL.finditer(text))
    if not matches:
        return None, None
    last = matches[-1]
    marker = last.group(1) or last.group(3)
    currency = _SYMBOLS.get(marker, marker.upper()) if marker else None
    return Decimal(last.group(2).replace(",", ".")), currency


def seller_name(text: str) -> str | None:
    labelled = first_group(_SELLER, text)
    if labelled:
        return labelled[:120]
    first_line = next((line.strip() for line in text.splitlines() if line.strip()), None)
    return first_line[:120] if first_line else None


def line_items(text: str) -> list[ExtractedLineItem]:
    return [
        ExtractedLineItem(
            description=match.group("description").strip()[:200],
            quantity=int(match.group("quantity")),
            amount=Decimal(match.group("amount").replace(",", ".")),
        )
        for match in _LINE_ITEM.finditer(text)
    ][:MAX_LINE_ITEMS]

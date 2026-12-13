import json
import re
import unicodedata
from datetime import date
from decimal import Decimal, InvalidOperation

from pydantic import ValidationError

from app.documents.models import (
    MAX_FIELD_VALUE_CHARS,
    DocumentExtraction,
    DocumentLineItem,
    FieldName,
    FieldRecord,
    UsedField,
)
from app.orders.provider import normalize_order_number

_AMOUNT = re.compile(r"^\d{1,9}(?:[.,]\d{1,2})?$")
_CURRENCY = re.compile(r"^[A-Za-z]{3}$")
_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DROPPED_CATEGORIES = frozenset({"Cc", "Cf", "Cs", "Co", "Cn"})


class InvalidFieldValue(ValueError):
    pass


def money_text(amount: Decimal) -> str:
    return f"{amount.quantize(Decimal('0.01'))}"


def extracted_values(extraction: DocumentExtraction) -> dict[FieldName, str]:
    values: dict[FieldName, str | None] = {
        "order_number": order_number_text(extraction.order_number),
        "document_date": extraction.document_date.isoformat() if extraction.document_date else None,
        "total_amount": money_text(extraction.total_amount)
        if extraction.total_amount is not None
        else None,
        "currency": extraction.currency,
        "seller_name": plain_text(extraction.seller_name) if extraction.seller_name else None,
        "line_items": line_items_json(extraction) if extraction.line_items else None,
    }
    return {name: value for name, value in values.items() if value}


def plain_text(value: str) -> str:
    kept = "".join(
        " " if unicodedata.category(char) in _DROPPED_CATEGORIES else char for char in value
    )
    return " ".join(kept.split())[:MAX_FIELD_VALUE_CHARS]


def order_number_text(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = plain_text(raw)
    if not cleaned:
        return None
    return normalize_order_number(cleaned) or cleaned


def line_items_json(extraction: DocumentExtraction) -> str | None:
    items = [
        {
            "description": plain_text(item.description),
            "quantity": item.quantity,
            "amount": money_text(item.amount) if item.amount is not None else None,
        }
        for item in extraction.line_items
    ]
    while items:
        encoded = json.dumps(items, ensure_ascii=False, separators=(",", ":"))
        if len(encoded) <= MAX_FIELD_VALUE_CHARS:
            return encoded
        items.pop()
    return None


def parse_line_items(value: str) -> list[DocumentLineItem]:
    try:
        raw = json.loads(value)
    except json.JSONDecodeError:
        return []
    if not isinstance(raw, list):
        return []
    items = []
    for item in raw:
        try:
            items.append(DocumentLineItem.model_validate(item))
        except ValidationError:
            continue
    return items


def normalize_confirmed_value(name: UsedField, raw: str) -> str:
    value = raw.strip()
    if name == "order_number":
        number = normalize_order_number(value)
        if number is None:
            raise InvalidFieldValue("an order number is 3 to 10 digits, '#' allowed")
        return number
    if name == "total_amount":
        if not _AMOUNT.match(value):
            raise InvalidFieldValue("an amount is a number with at most two decimals")
        return money_text(Decimal(value.replace(",", ".")))
    if name == "currency":
        if not _CURRENCY.match(value):
            raise InvalidFieldValue("a currency is a three-letter ISO 4217 code")
        return value.upper()
    parsed = as_date(value) if _ISO_DATE.match(value) else None
    if parsed is None:
        raise InvalidFieldValue("a date is written YYYY-MM-DD")
    return parsed.isoformat()


def effective_value(field: FieldRecord) -> str:
    return field.get("confirmed_value") or field["value"]


def as_decimal(value: str) -> Decimal | None:
    try:
        return Decimal(value)
    except InvalidOperation:
        return None


def as_date(value: str) -> date | None:
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None

import json
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.documents.models import (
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
        "seller_name": " ".join(extraction.seller_name.split()) if extraction.seller_name else None,
        "line_items": line_items_json(extraction) if extraction.line_items else None,
    }
    return {name: value for name, value in values.items() if value}


def order_number_text(raw: str | None) -> str | None:
    if raw is None or not raw.strip():
        return None
    return normalize_order_number(raw) or raw.strip()


def line_items_json(extraction: DocumentExtraction) -> str:
    items = [
        {
            "description": " ".join(item.description.split()),
            "quantity": item.quantity,
            "amount": money_text(item.amount) if item.amount is not None else None,
        }
        for item in extraction.line_items
    ]
    return json.dumps(items, ensure_ascii=False, separators=(",", ":"))


def parse_line_items(value: str) -> list[DocumentLineItem]:
    try:
        raw = json.loads(value)
    except json.JSONDecodeError:
        return []
    if not isinstance(raw, list):
        return []
    return [DocumentLineItem.model_validate(item) for item in raw if isinstance(item, dict)]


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

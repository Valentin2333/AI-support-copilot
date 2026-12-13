from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import timedelta

from app.documents.fields import as_date, as_decimal, effective_value, money_text
from app.documents.models import (
    AMOUNT_TOLERANCE,
    DATE_WINDOW_DAYS,
    MISMATCH_REASONS,
    UNREADABLE_STATUSES,
    USED_FIELDS,
    DocumentRecord,
    FieldRecord,
    ReasonCode,
    ReasonRecord,
    Verdict,
)
from app.orders.models import Order
from app.orders.provider import normalize_order_number


@dataclass(frozen=True)
class OrderNumberContext:
    sender_email: str
    email_order_number: str | None
    orders: Mapping[str, Order | None]


def reason(code: ReasonCode, expected: str | None = None) -> ReasonRecord:
    return ReasonRecord(code=code, expected=expected)


def document_order_numbers(documents: Sequence[DocumentRecord]) -> list[str]:
    numbers = []
    for document in documents:
        for field in document["fields"]:
            if field["name"] == "order_number":
                number = normalize_order_number(effective_value(field))
                if number:
                    numbers.append(number)
    return list(dict.fromkeys(numbers))


def check_order_numbers(
    documents: Sequence[DocumentRecord], context: OrderNumberContext
) -> list[DocumentRecord]:
    return [
        with_fields(
            document,
            [
                judged(field, order_number_reasons(field, context))
                if field["name"] == "order_number"
                else field
                for field in document["fields"]
            ],
        )
        for document in documents
    ]


def order_number_reasons(field: FieldRecord, context: OrderNumberContext) -> list[ReasonRecord]:
    number = normalize_order_number(effective_value(field))
    if number is None:
        return [reason("invalid_format")]
    reasons: list[ReasonRecord] = []
    order = context.orders.get(number)
    if order is None:
        reasons.append(reason("order_not_found"))
    elif order.email.casefold() != context.sender_email.casefold():
        reasons.append(reason("order_email_mismatch"))
    stated = context.email_order_number
    if stated and stated != number:
        reasons.append(reason("conflicts_with_email", stated))
    if field["source"] == "vision" and stated != number:
        reasons.append(reason("read_by_vision_only"))
    if field["source"] == "model" and stated != number:
        reasons.append(reason("not_in_document_text"))
    return reasons


def usable_document_order_number(documents: Sequence[DocumentRecord]) -> str | None:
    for document in documents:
        for field in document["fields"]:
            if field["name"] == "order_number" and is_usable(field):
                number = normalize_order_number(effective_value(field))
                if number:
                    return number
    return None


def check_order_facts(
    documents: Sequence[DocumentRecord], known_order: Order | None
) -> list[DocumentRecord]:
    return [
        with_fields(
            document, [fact_checked(field, document, known_order) for field in document["fields"]]
        )
        for document in documents
    ]


def fact_checked(
    field: FieldRecord, document: DocumentRecord, known_order: Order | None
) -> FieldRecord:
    name = field["name"]
    if name == "order_number":
        return field
    if name not in USED_FIELDS:
        return with_verdict(field, "not_checked", [])
    if known_order is None:
        return judged(field, [reason("order_unknown")])
    if name == "total_amount":
        return judged(field, amount_reasons(field, currency_of(document), known_order))
    if name == "currency":
        return judged(field, currency_reasons(effective_value(field), known_order))
    return judged(field, date_reasons(effective_value(field), known_order))


def amount_reasons(field: FieldRecord, currency: str | None, order: Order) -> list[ReasonRecord]:
    amount = as_decimal(effective_value(field))
    if amount is None:
        return [reason("invalid_format")]
    reasons: list[ReasonRecord] = []
    if abs(amount - order.total_price) > AMOUNT_TOLERANCE:
        reasons.append(reason("amount_mismatch", money_text(order.total_price)))
    if currency is None:
        reasons.append(reason("currency_missing", order.currency.upper()))
    else:
        reasons.extend(currency_reasons(currency, order))
    return reasons


def currency_reasons(currency: str, order: Order) -> list[ReasonRecord]:
    expected = order.currency.upper()
    return [] if currency.upper() == expected else [reason("currency_mismatch", expected)]


def date_reasons(value: str, order: Order) -> list[ReasonRecord]:
    document_date = as_date(value)
    if document_date is None:
        return [reason("invalid_format")]
    placed = order.created_at.date()
    latest = placed + timedelta(days=DATE_WINDOW_DAYS)
    if placed <= document_date <= latest:
        return []
    return [reason("date_out_of_range", f"{placed.isoformat()}/{latest.isoformat()}")]


def currency_of(document: DocumentRecord) -> str | None:
    for field in document["fields"]:
        if field["name"] == "currency":
            return effective_value(field)
    return None


def judged(field: FieldRecord, reasons: list[ReasonRecord]) -> FieldRecord:
    unique = list({item["code"]: item for item in reasons}.values())
    return with_verdict(field, "unsure" if unique else "sure", unique)


def with_verdict(field: FieldRecord, verdict: Verdict, reasons: list[ReasonRecord]) -> FieldRecord:
    result = field.copy()
    result["verdict"] = verdict
    result["reasons"] = reasons
    return result


def with_fields(document: DocumentRecord, fields: list[FieldRecord]) -> DocumentRecord:
    result = document.copy()
    result["fields"] = fields
    return result


def is_usable(field: FieldRecord) -> bool:
    return field["verdict"] == "sure" or field.get("confirmed_value") is not None


def blocks_approval(field: FieldRecord) -> bool:
    return (
        field["name"] in USED_FIELDS
        and field["verdict"] == "unsure"
        and field.get("confirmed_value") is None
    )


def any_blocks_approval(documents: Sequence[DocumentRecord]) -> bool:
    return any(blocks_approval(field) for document in documents for field in document["fields"])


def any_unreadable(documents: Sequence[DocumentRecord]) -> bool:
    return any(document["status"] in UNREADABLE_STATUSES for document in documents)


def any_amount_mismatch(documents: Sequence[DocumentRecord]) -> bool:
    return any(
        item["code"] in MISMATCH_REASONS
        for document in documents
        for field in document["fields"]
        if field["name"] in ("total_amount", "currency")
        for item in field["reasons"]
    )


def usable_facts(documents: Sequence[DocumentRecord]) -> list[dict[str, str | int]]:
    facts: list[dict[str, str | int]] = []
    for document in documents:
        if document["status"] != "extracted":
            continue
        entry: dict[str, str | int] = {"attachment": document["position"]}
        if document["document_type"]:
            entry["type"] = document["document_type"]
        for field in document["fields"]:
            if field["name"] in USED_FIELDS and is_usable(field):
                entry[field["name"]] = effective_value(field)
        facts.append(entry)
    return facts

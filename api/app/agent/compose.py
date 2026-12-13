import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta

from app.agent.order_facts import order_status_sentence
from app.agent.schemas import PolicyHitRecord
from app.orders.models import Order

SHIPPING_POLICY_SLUG = "shipping-and-delivery"
PRODUCT_FAQ_SLUG = "product-care-and-sizing"
SIGN_OFF = "\n\nWarm regards,\nThe Quillmoss Supply Co. support team"

_FINANCIAL_STATUSES_TO_COMPOSE = frozenset({"paid"})
_SHIPMENT_STATUSES_NOT_TO_COMPOSE = frozenset({"failure"})
OVERDUE_GRACE_DAYS = 2
_REACHED_THE_CUSTOMER = frozenset({"delivered", "attempted_delivery", "ready_for_pickup"})
_PLAIN_NAME = re.compile(r"[^\W\d_](?:['-]?[^\W\d_]){0,29}")


@dataclass(frozen=True)
class ComposedReply:
    text: str
    citations: list[PolicyHitRecord]


def compose_order_status_reply(
    order: Order, policy_hits: Sequence[PolicyHitRecord], today: date
) -> ComposedReply | None:
    if order.cancelled_at or order.refunds:
        return None
    if order.financial_status not in _FINANCIAL_STATUSES_TO_COMPOSE:
        return None
    if any(f.shipment_status in _SHIPMENT_STATUSES_NOT_TO_COMPOSE for f in order.fulfillments):
        return None
    if delivery_overdue(order, today):
        return None
    shipping = next((hit for hit in policy_hits if hit["doc_slug"] == SHIPPING_POLICY_SLUG), None)
    if shipping is None:
        return None
    body = f"Thanks for getting in touch. {order_status_sentence(order, today)}"
    return ComposedReply(
        text=f"{greeting(order.customer.first_name)}\n\n{body}{SIGN_OFF}",
        citations=[shipping],
    )


def delivery_overdue(order: Order, today: date) -> bool:
    deadline = today - timedelta(days=OVERDUE_GRACE_DAYS)
    return any(
        fulfillment.estimated_delivery_at is not None
        and fulfillment.estimated_delivery_at < deadline
        and fulfillment.shipment_status not in _REACHED_THE_CUSTOMER
        for fulfillment in order.fulfillments
    )


def compose_product_answer(
    policy_hits: Sequence[PolicyHitRecord], cited_chunk_ids: Sequence[str]
) -> ComposedReply | None:
    if not policy_hits:
        return None
    top = policy_hits[0]
    if top["doc_slug"] != PRODUCT_FAQ_SLUG or top["chunk_id"].endswith("#overview"):
        return None
    if top["chunk_id"] not in cited_chunk_ids:
        return None
    question = top["heading"].split(" > ")[-1]
    body = (
        "Thanks for your question. Here is the answer from our product FAQ "
        f"({question}):\n\n{top['content'].strip()}"
    )
    return ComposedReply(text=f"{greeting(None)}\n\n{body}{SIGN_OFF}", citations=[top])


def greeting(first_name: str | None) -> str:
    name = (first_name or "").strip()
    return f"Hi {name}," if _PLAIN_NAME.fullmatch(name) else "Hello,"

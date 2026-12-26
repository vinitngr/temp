"""Data + action helpers for KFlow's built-in test-checkout page.

Kept separate from the main payments service: this is only for the `test`
provider's hosted page, where clicking Pay sends a real signed webhook to
KFlow's own `/api/payments/webhook` endpoint.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from kflow_core import to_subunits
from kflow_db import Order, utcnow

from kflow_api.config import Settings
from kflow_api.plugins.errors import ApiError
from kflow_api.services.payments import payment_error
from kflow_api.services.settings import get_workspace_settings, payment_gateway_of

CheckoutState = Literal["payable", "paid", "expired", "closed"]


@dataclass(frozen=True)
class TestCheckoutView:
    link_id: str
    order_id: str
    status: str
    state: CheckoutState
    amount: int
    currency: str
    course_title: str
    learner_name: str
    link_expires_at: datetime | None
    paid_at: datetime | None
    paid_amount: float | None
    upi_id: str


def order_for_test_link(db: Session, link_id: str) -> Order:
    order = db.scalar(
        select(Order).where(
            Order.provider_link_id == link_id,
            Order.provider == "test",
        )
    )
    if order is None:
        raise ApiError(404, "NOT_FOUND", "This test payment link does not exist")
    return order


def _state_of(order: Order, now: datetime) -> CheckoutState:
    if order.status == "paid":
        return "paid"
    if order.status != "pending":
        return "closed"
    if order.link_expires_at is not None and order.link_expires_at <= now:
        return "expired"
    return "payable"


def _upi_id(db: Session, config: Settings) -> str:
    ws = get_workspace_settings(db, config)
    return str(payment_gateway_of(ws).get("testUpiId") or "")


def load_test_checkout(db: Session, config: Settings, link_id: str) -> TestCheckoutView:
    order = order_for_test_link(db, link_id)
    now = utcnow()
    paid_amount = (
        order.paid_amount_minor / 100 if order.paid_amount_minor is not None else None
    )
    return TestCheckoutView(
        link_id=link_id,
        order_id=order.id,
        status=order.status,
        state=_state_of(order, now),
        amount=order.amount,
        currency=order.currency,
        course_title=order.course.title,
        learner_name=order.contact.name,
        link_expires_at=order.link_expires_at,
        paid_at=order.paid_at,
        paid_amount=paid_amount,
        upi_id=_upi_id(db, config),
    )


def pay_test_checkout(
    db: Session,
    config: Settings,
    gateway,
    link_id: str,
) -> None:
    """Send the signed `payment.captured` webhook for a payable test link."""
    order = order_for_test_link(db, link_id)
    now = utcnow()
    if order.status == "paid":
        return
    if order.status != "pending":
        raise ApiError(409, "CONFLICT", f"This order is {order.status} and cannot be paid")
    if order.link_expires_at is not None and order.link_expires_at <= now:
        raise ApiError(410, "EXPIRED", "This payment link has expired")
    if getattr(gateway, "name", "") != "test":
        raise ApiError(
            409,
            "CONFLICT",
            "The Test payment provider is not selected, so this test link cannot be paid",
        )

    reference_id = f"{order.id}-L{order.link_regeneration_count + 1}"
    amount_subunits = to_subunits(order.amount, order.currency)
    link = order.provider_link_id
    currency = order.currency
    # End this request's read transaction before the webhook self-call opens
    # its own write transaction (SQLite would otherwise block on the reader).
    db.rollback()
    try:
        gateway.send_paid_webhook(
            link_id=link or "",
            reference_id=reference_id,
            amount_subunits=amount_subunits,
            currency=currency,
        )
    except ApiError:
        raise
    except Exception as exc:
        raise payment_error(exc) from exc

from __future__ import annotations

import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Mapping

import pytest
from kflow_payments import (
    KflowTestGateway,
    PaymentConfigError,
    PaymentFailed,
    PaymentLinkRequest,
    PaymentSucceeded,
    WebhookPayloadError,
    WebhookReplayError,
    WebhookVerificationError,
)
from kflow_payments.transport import HttpResponse

SECRET = "test_hook_secret"
API_URL = "http://localhost:8000"
WEBHOOK_URL = f"{API_URL}/api/payments/webhook"


class FakeRawTransport:
    def __init__(self, response: HttpResponse | Exception) -> None:
        self.response = response
        self.calls: list[dict[str, Any]] = []

    def post_bytes(
        self,
        url: str,
        *,
        content: bytes,
        headers: Mapping[str, str],
        timeout: float,
    ) -> HttpResponse:
        self.calls.append(
            {"url": url, "content": content, "headers": dict(headers), "timeout": timeout}
        )
        if isinstance(self.response, Exception):
            raise self.response
        return self.response


def _gateway(transport: FakeRawTransport | None = None) -> KflowTestGateway:
    return KflowTestGateway(
        api_public_url=API_URL,
        webhook_url=WEBHOOK_URL,
        webhook_secret=SECRET,
        transport=transport,
    )


def test_requires_base_url_webhook_url_and_secret() -> None:
    with pytest.raises(PaymentConfigError):
        KflowTestGateway(api_public_url="", webhook_url=WEBHOOK_URL, webhook_secret=SECRET)
    with pytest.raises(PaymentConfigError):
        KflowTestGateway(api_public_url=API_URL, webhook_url="", webhook_secret=SECRET)
    with pytest.raises(PaymentConfigError):
        KflowTestGateway(api_public_url=API_URL, webhook_url=WEBHOOK_URL, webhook_secret="")


def test_create_payment_link_points_at_misc_checkout() -> None:
    expires = datetime.now(timezone.utc) + timedelta(hours=1)
    link = _gateway().create_payment_link(
        PaymentLinkRequest(
            order_id="ORD-1",
            reference_id="ORD-1-L1",
            amount_subunits=299900,
            currency="INR",
            description="Course",
            customer_name="Asha Rao",
            customer_phone="+919999999999",
            customer_email="asha@example.com",
            expires_at=expires,
        )
    )
    assert link.provider == "test"
    assert link.provider_link_id.startswith("test_link_")
    assert link.url == f"{API_URL}/api/misc/test-pay/{link.provider_link_id}"
    assert link.amount_subunits == 299900
    assert link.currency == "INR"
    assert link.expires_at == expires


def test_paid_webhook_round_trips_and_posts_to_real_webhook_url() -> None:
    transport = FakeRawTransport(HttpResponse(200, {"ok": True, "applied": True}))
    gateway = _gateway(transport)
    body = gateway.send_paid_webhook(
        link_id="test_link_abc",
        reference_id="ORD-1-L1",
        amount_subunits=299900,
        currency="INR",
    )
    assert body == {"ok": True, "applied": True}
    call = transport.calls[0]
    assert call["url"] == WEBHOOK_URL
    event = gateway.verify_webhook(call["content"], call["headers"])
    assert event.provider == "test"
    assert event.event_type == "payment.captured"
    assert isinstance(event.outcome, PaymentSucceeded)
    assert event.outcome.reference_id == "ORD-1-L1"
    assert event.outcome.provider_link_id == "test_link_abc"
    assert event.outcome.amount_subunits == 299900
    assert event.outcome.currency == "INR"
    assert event.outcome.provider_payment_id is not None


def test_webhook_rejects_bad_signature_replay_and_bad_body() -> None:
    gateway = _gateway()
    raw = json.dumps(
        {
            "id": "evt_1",
            "event": "payment.captured",
            "createdAt": int(datetime.now(timezone.utc).timestamp()),
            "payload": {
                "linkId": "test_link_a",
                "referenceId": "ORD-1-L1",
                "paymentId": "pay_1",
                "amount": 100,
                "currency": "INR",
            },
        }
    ).encode()
    sig = hmac.new(SECRET.encode(), raw, hashlib.sha256).hexdigest()
    with pytest.raises(WebhookVerificationError):
        gateway.verify_webhook(
            raw, {"x-kflow-test-signature": "bad", "x-kflow-test-event-id": "evt_1"}
        )
    with pytest.raises(WebhookVerificationError):
        gateway.verify_webhook(raw, {"x-kflow-test-signature": sig})

    old = json.dumps(
        {
            "id": "evt_old",
            "event": "payment.captured",
            "createdAt": int((datetime.now(timezone.utc) - timedelta(days=3)).timestamp()),
            "payload": {"linkId": "test_link_a"},
        }
    ).encode()
    old_sig = hmac.new(SECRET.encode(), old, hashlib.sha256).hexdigest()
    with pytest.raises(WebhookReplayError):
        gateway.verify_webhook(
            old,
            {
                "x-kflow-test-signature": old_sig,
                "x-kflow-test-event-id": "evt_old",
            },
        )

    bad = b"not json"
    bad_sig = hmac.new(SECRET.encode(), bad, hashlib.sha256).hexdigest()
    with pytest.raises(WebhookPayloadError):
        gateway.verify_webhook(
            bad,
            {
                "x-kflow-test-signature": bad_sig,
                "x-kflow-test-event-id": "evt_bad",
            },
        )


def test_failed_event_maps_to_payment_failed() -> None:
    gateway = _gateway()
    raw = json.dumps(
        {
            "id": "evt_fail",
            "event": "payment.failed",
            "createdAt": int(datetime.now(timezone.utc).timestamp()),
            "payload": {
                "linkId": "test_link_a",
                "referenceId": "ORD-1-L1",
                "reason": "declined",
            },
        },
        separators=(",", ":"),
    ).encode()
    sig = hmac.new(SECRET.encode(), raw, hashlib.sha256).hexdigest()
    event = gateway.verify_webhook(
        raw,
        {
            "x-kflow-test-signature": sig,
            "x-kflow-test-event-id": "evt_fail",
        },
    )
    assert isinstance(event.outcome, PaymentFailed)
    assert event.outcome.reason == "declined"

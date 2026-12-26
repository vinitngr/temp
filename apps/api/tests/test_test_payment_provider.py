"""End-to-end coverage for the built-in `test` payment provider.

The test gateway's simulated webhook is verified and applied through the real
webhook service by a loopback transport, so no real network call is made in
tests while the signature/dedupe/order lifecycle runs for real.
"""

from __future__ import annotations

import time
from datetime import timedelta
from typing import Any, Mapping

from fastapi.testclient import TestClient
from kflow_db import Order, utcnow
from kflow_payments.transport import HttpResponse

from tests.course_fixtures import create_course


class LoopbackWebhookTransport:
    """Delivers post_bytes straight into the real webhook service."""

    def __init__(self, client: TestClient) -> None:
        self.client = client
        self.calls: list[dict[str, Any]] = []

    def post(self, url: str, *, json: dict[str, Any], headers, timeout: float) -> HttpResponse:
        raise AssertionError("test gateway must not call the JSON transport")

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
        from kflow_api.services.payments import apply_payment_webhook
        from kflow_api.services.settings import get_workspace_settings
        from kflow_payments import create_gateway

        settings = self.client.app.state.settings
        with self.client.app.state.session_factory() as db:
            ws = get_workspace_settings(db, settings)
            configured = (ws.extra or {}).get("paymentGateway", {})
            gateway = create_gateway(
                "test",
                api_public_url=settings.api_public_url,
                webhook_url=settings.payment_webhook_url,
                test_webhook_secret=settings.test_payment_webhook_secret,
                transport=self,
            )
            assert configured.get("provider") == "test"
            result = apply_payment_webhook(db, gateway, settings, content, dict(headers))
        return HttpResponse(200, result)


def configure_test_provider(client: TestClient, **extra: Any) -> LoopbackWebhookTransport:
    payload = {"provider": "test", "testUpiId": "demo@upi"}
    payload.update(extra)
    response = client.patch("/api/admin/settings", json={"paymentGateway": payload})
    assert response.status_code == 200, response.text
    transport = LoopbackWebhookTransport(client)
    client.app.state.payment_transport = transport
    return transport


def enroll(client: TestClient, course: dict[str, Any], **overrides: Any) -> dict[str, Any]:
    payload = {
        "name": "Asha Rao",
        "phone": "+919999999999",
        "email": "asha@example.com",
        "courseId": course["id"],
        "batchId": course["batches"][0]["id"],
    }
    payload.update(overrides)
    response = client.post("/api/admin/enrollments", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_test_provider_is_configured_without_credentials(admin_client: TestClient) -> None:
    transport = configure_test_provider(admin_client)
    assert transport.calls == []

    settings = admin_client.get("/api/admin/settings").json()
    gateway = settings["settings"]["paymentGateway"]
    assert gateway["provider"] == "test"
    assert gateway["testUpiId"] == "demo@upi"
    assert settings["server"]["paymentProvider"] == "test"
    assert settings["server"]["paymentConfigured"] is True


def test_enrollment_creates_test_checkout_link_and_page(
    admin_client: TestClient,
) -> None:
    configure_test_provider(admin_client)
    course = create_course(admin_client, publish=True)
    order = enroll(admin_client, course)["order"]

    assert order["provider"] == "test"
    assert order["status"] == "pending"
    assert order["paymentUrl"].startswith(
        f"{admin_client.app.state.settings.api_public_url}/api/misc/test-pay/test_link_"
    )
    link_id = order["paymentUrl"].rsplit("/", 1)[-1]

    page = admin_client.get(f"/api/misc/test-pay/{link_id}")
    assert page.status_code == 200
    assert "text/html" in page.headers["content-type"]
    body = page.text
    assert "Asha Rao" in body
    assert course["title"] in body
    assert order["id"] in body
    assert "2,999" in body
    assert "demo@upi" in body
    assert "Mock QR" in body
    assert "Marking paid" in body
    assert f'action="/api/misc/test-pay/{link_id}/pay"' in body


def test_paying_test_link_sends_webhook_and_marks_order_paid(
    admin_client: TestClient,
) -> None:
    transport = configure_test_provider(admin_client)
    course = create_course(admin_client, publish=True)
    order = enroll(admin_client, course)["order"]
    link_id = order["paymentUrl"].rsplit("/", 1)[-1]

    paid = admin_client.post(
        f"/api/misc/test-pay/{link_id}/pay", follow_redirects=False
    )
    assert paid.status_code == 303
    assert paid.headers["location"] == f"/api/misc/test-pay/{link_id}"

    # The simulated webhook went to the real webhook URL and was applied.
    assert len(transport.calls) == 1
    assert transport.calls[0]["url"] == admin_client.app.state.settings.payment_webhook_url
    assert transport.calls[0]["headers"]["x-kflow-test-event-id"]
    assert transport.calls[0]["headers"]["x-kflow-test-signature"]

    row = admin_client.get("/api/admin/enrollments").json()["rows"][0]
    assert row["order"]["status"] == "paid"
    assert row["order"]["paidAmount"] == 2999.0
    assert row["order"]["paidAt"] is not None
    assert row["order"]["provider"] == "test"

    # The checkout page now shows paid and no longer offers the Pay button.
    page = admin_client.get(f"/api/misc/test-pay/{link_id}")
    assert page.status_code == 200
    assert "Payment received" in page.text
    assert 'id="pay-form"' not in page.text

    # Clicking pay again is an idempotent no-op (no second webhook).
    again = admin_client.post(
        f"/api/misc/test-pay/{link_id}/pay", follow_redirects=False
    )
    assert again.status_code == 303
    assert len(transport.calls) == 1


def test_expired_and_missing_test_links_are_rejected(admin_client: TestClient) -> None:
    transport = configure_test_provider(admin_client)
    course = create_course(admin_client, publish=True)
    order = enroll(admin_client, course)["order"]
    link_id = order["paymentUrl"].rsplit("/", 1)[-1]

    with admin_client.app.state.session_factory() as db:
        row = db.get(Order, order["id"])
        assert row is not None
        row.link_expires_at = utcnow() - timedelta(minutes=5)
        db.commit()

    page = admin_client.get(f"/api/misc/test-pay/{link_id}")
    assert page.status_code == 200
    assert "expired" in page.text.lower()
    assert 'id="pay-form"' not in page.text

    refused = admin_client.post(f"/api/misc/test-pay/{link_id}/pay")
    assert refused.status_code == 410
    assert "expired" in refused.text.lower()
    assert transport.calls == []

    missing = admin_client.get("/api/misc/test-pay/test_link_nope")
    assert missing.status_code == 404


def test_regenerated_test_link_replaces_url(admin_client: TestClient) -> None:
    configure_test_provider(admin_client)
    course = create_course(admin_client, publish=True)
    order = enroll(admin_client, course)["order"]

    regen = admin_client.post(f"/api/admin/enrollments/{order['id']}/payment-link")
    assert regen.status_code == 200, regen.text
    updated = regen.json()["order"]
    assert updated["provider"] == "test"
    assert updated["paymentUrl"] != order["paymentUrl"]
    assert updated["paymentUrl"].endswith(f"/api/misc/test-pay/test_link_{updated['paymentUrl'].rsplit('test_link_', 1)[-1]}")
    assert updated["linkRegenerations"] == 1
    assert updated["linkExpiresAt"] is not None
    assert int(time.time()) < 2**31


def test_switching_to_razorpay_blocks_test_checkout_pay(admin_client: TestClient) -> None:
    configure_test_provider(admin_client)
    course = create_course(admin_client, publish=True)
    order = enroll(admin_client, course)["order"]
    link_id = order["paymentUrl"].rsplit("/", 1)[-1]

    switched = admin_client.patch(
        "/api/admin/settings",
        json={
            "paymentGateway": {
                "provider": "razorpay",
                "razorpayKeyId": "rzp_test_abc",
                "razorpayKeySecret": "secret",
                "razorpayWebhookSecret": "whsec",
            }
        },
    )
    assert switched.status_code == 200, switched.text
    refused = admin_client.post(f"/api/misc/test-pay/{link_id}/pay")
    assert refused.status_code == 409
    with admin_client.app.state.session_factory() as db:
        row = db.get(Order, order["id"])
        assert row is not None and row.status == "pending"

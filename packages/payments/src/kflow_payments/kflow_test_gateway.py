"""KFlow's own test-mode payment gateway.

No real money moves: creating a link points at KFlow's hosted test checkout,
and paying there sends a signed webhook to KFlow's real webhook endpoint. This
lets the full payment lifecycle (expiry, signature verification, dedupe,
order/enrollment updates) be demonstrated without a third-party account.
"""

from __future__ import annotations

import hashlib
import hmac
import json
from datetime import datetime, timezone
from typing import Any, Mapping
from uuid import uuid4

from .kflow_test_schemas import KflowTestWebhookEvent, KflowTestWebhookPayload
from .models import (
    PaymentConfigError,
    PaymentFailed,
    PaymentIgnored,
    PaymentLink,
    PaymentLinkRequest,
    PaymentSucceeded,
    PaymentTransportError,
    PaymentUpstreamError,
    WebhookEvent,
    WebhookOutcome,
    WebhookPayloadError,
    WebhookReplayError,
    WebhookVerificationError,
)
from .transport import HttpTransport, HttpxTransport

SIGNATURE_HEADER = "x-kflow-test-signature"
EVENT_ID_HEADER = "x-kflow-test-event-id"
LINK_PREFIX = "test_link_"


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _headers_lower(headers: Mapping[str, str]) -> dict[str, str]:
    return {str(key).lower(): str(value) for key, value in headers.items()}


class KflowTestGateway:
    """Self-hosted test gateway implementing the provider-neutral contract."""

    name = "test"

    def __init__(
        self,
        *,
        api_public_url: str,
        webhook_url: str,
        webhook_secret: str,
        transport: HttpTransport | None = None,
        timeout_seconds: float = 10.0,
        webhook_tolerance_seconds: int = 86_400,
    ) -> None:
        if not api_public_url.strip():
            raise PaymentConfigError("KFlow test gateway needs KFLOW_API_PUBLIC_URL")
        if not webhook_url.strip():
            raise PaymentConfigError("KFlow test gateway needs its webhook URL")
        if not webhook_secret.strip():
            raise PaymentConfigError("KFlow test gateway needs a webhook signing secret")
        self._api_public_url = api_public_url.rstrip("/")
        self._webhook_url = webhook_url
        self._webhook_secret = webhook_secret
        self._transport = transport or HttpxTransport()
        self._timeout = timeout_seconds
        self._tolerance = webhook_tolerance_seconds

    def create_payment_link(self, request: PaymentLinkRequest) -> PaymentLink:
        link_id = f"{LINK_PREFIX}{uuid4().hex}"
        return PaymentLink(
            provider=self.name,
            provider_link_id=link_id,
            url=f"{self._api_public_url}/api/misc/test-pay/{link_id}",
            status="created",
            expires_at=_as_utc(request.expires_at),
            amount_subunits=request.amount_subunits,
            currency=request.currency,
        )

    def verify_webhook(
        self, raw_body: bytes, headers: Mapping[str, str]
    ) -> WebhookEvent:
        normalized = _headers_lower(headers)
        signature = normalized.get(SIGNATURE_HEADER, "").strip()
        event_id = normalized.get(EVENT_ID_HEADER, "").strip()
        if not signature:
            raise WebhookVerificationError("Missing KFlow test webhook signature")
        if not event_id:
            raise WebhookVerificationError("Missing KFlow test webhook event id")
        expected = hmac.new(
            self._webhook_secret.encode("utf-8"), raw_body, hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise WebhookVerificationError("Invalid KFlow test webhook signature")

        try:
            event = KflowTestWebhookEvent.model_validate_json(raw_body)
        except Exception as exc:
            raise WebhookPayloadError("Webhook body is not a valid KFlow test event") from exc
        if event.id != event_id:
            raise WebhookVerificationError("Webhook event id does not match its header")

        occurred_at = datetime.fromtimestamp(event.createdAt, tz=timezone.utc)
        if abs((datetime.now(timezone.utc) - occurred_at).total_seconds()) > self._tolerance:
            raise WebhookReplayError("Webhook event is outside the accepted replay window")

        return WebhookEvent(
            provider=self.name,
            event_id=event.id,
            event_type=event.event,
            occurred_at=occurred_at,
            outcome=self._outcome_of(event),
            payload=event.model_dump(mode="json"),
        )

    def paid_webhook(
        self,
        *,
        link_id: str,
        reference_id: str,
        amount_subunits: int,
        currency: str,
    ) -> tuple[bytes, dict[str, str]]:
        """Build the signed payment-captured event a real gateway would send."""
        event = KflowTestWebhookEvent(
            id=f"test_evt_{uuid4().hex}",
            event="payment.captured",
            createdAt=int(datetime.now(timezone.utc).timestamp()),
            payload=KflowTestWebhookPayload(
                linkId=link_id,
                referenceId=reference_id,
                paymentId=f"test_pay_{uuid4().hex[:16]}",
                amount=amount_subunits,
                currency=currency,
            ),
        )
        raw = json.dumps(event.model_dump(mode="json"), separators=(",", ":")).encode("utf-8")
        signature = hmac.new(
            self._webhook_secret.encode("utf-8"), raw, hashlib.sha256
        ).hexdigest()
        return raw, {
            "Content-Type": "application/json",
            EVENT_ID_HEADER: event.id,
            SIGNATURE_HEADER: signature,
        }

    def send_paid_webhook(
        self,
        *,
        link_id: str,
        reference_id: str,
        amount_subunits: int,
        currency: str,
    ) -> dict[str, Any]:
        """POST a signed paid event to KFlow's real webhook URL."""
        raw, headers = self.paid_webhook(
            link_id=link_id,
            reference_id=reference_id,
            amount_subunits=amount_subunits,
            currency=currency,
        )
        post_bytes = getattr(self._transport, "post_bytes", None)
        if post_bytes is None:
            raise PaymentTransportError("The configured transport cannot send raw webhooks")
        response = post_bytes(
            self._webhook_url,
            content=raw,
            headers=headers,
            timeout=self._timeout,
        )
        if response.status_code < 200 or response.status_code >= 300:
            raise PaymentUpstreamError(
                "KFlow test webhook was rejected",
                status_code=response.status_code,
            )
        return response.body

    @staticmethod
    def _outcome_of(event: KflowTestWebhookEvent) -> WebhookOutcome:
        if event.event == "payment.captured":
            return PaymentSucceeded(
                reference_id=event.payload.referenceId,
                provider_link_id=event.payload.linkId,
                provider_payment_id=event.payload.paymentId,
                amount_subunits=event.payload.amount,
                currency=event.payload.currency,
            )
        if event.event == "payment.failed":
            return PaymentFailed(
                reference_id=event.payload.referenceId,
                provider_link_id=event.payload.linkId,
                reason=event.payload.reason,
            )
        if event.event == "payment.expired":
            return PaymentIgnored(reason="Payment link expired")
        return PaymentIgnored(reason=f"Unsupported event: {event.event}")

"""Wire models for KFlow's own test-mode payment gateway.

Only this adapter uses these shapes; the rest of the API deals in the
provider-neutral models in `models.py`.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class KflowTestWebhookPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    linkId: str
    referenceId: str | None = None
    paymentId: str | None = None
    amount: int | None = None
    currency: str | None = None
    reason: str | None = None


class KflowTestWebhookEvent(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    event: str
    createdAt: int
    payload: KflowTestWebhookPayload

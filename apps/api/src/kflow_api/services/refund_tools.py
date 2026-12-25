"""Agent-facing refund tools: structured results with expected outcomes.

Expected business outcomes (no matching record, repeat claim, phone mismatch,
missing reference, conflicting key) return structured `{ok: true, outcome, message, notes}`
results so the Kipps agent can explain them instead of treating them as a
failed tool call. Only unexpected server errors stay HTTP errors.
"""

from sqlalchemy import select
from kflow_db import RefundRequest, utcnow

from kflow_api.plugins.errors import ApiError
from kflow_api.plugins.tool_identity import canonical_tool_phone, is_unresolved_placeholder
from kflow_api.services.refund_intake import intake_refund
from kflow_api.services.refund_tool_results import (
    created_result,
    problem_result,
    status_result,
)

_EXPECTED_ERRORS = {400, 403, 409, 422}


def _resolve_identity(
    conversation_phone: str | None, payload_phone: str,
) -> tuple[str | None, str | None]:
    """Return (canonical phone, problem outcome) for a refund tool call."""
    try:
        phone = canonical_tool_phone(payload_phone)
    except ValueError:
        return None, "invalid_phone"
    if conversation_phone and not is_unresolved_placeholder(conversation_phone):
        try:
            context = canonical_tool_phone(conversation_phone)
        except ValueError:
            return None, "invalid_phone"
        if context != phone:
            return None, "phone_mismatch"
    return phone, None


def _problem_kind(exc: ApiError) -> str:
    message = exc.message.casefold()
    if "phone does not match" in message:
        return "phone_mismatch"
    if "phone number is" in message:
        return "invalid_phone"
    if "provide the course name" in message:
        return "missing_reference"
    return "conflict"


def create_tool_refund(db, config, payload, conversation_phone):
    phone, problem = _resolve_identity(conversation_phone, payload.phone)
    if problem is not None:
        return problem_result(problem)
    assert phone is not None
    try:
        refund_phone = (
            canonical_tool_phone(payload.refundPhone) if payload.refundPhone else None
        )
    except ValueError:
        return problem_result("invalid_phone")
    if not (payload.orderId or payload.courseId or payload.courseTitle):
        return problem_result("missing_reference")
    normalized = payload.model_copy(update={"phone": phone, "refundPhone": refund_phone})
    try:
        outcome = intake_refund(
            db, config, normalized, conversation_phone=phone,
        )
    except ApiError as exc:
        if exc.status_code in _EXPECTED_ERRORS:
            return problem_result(_problem_kind(exc))
        raise
    row = outcome.row
    if row.conversation_phone != phone:
        # The purchase already has a claim opened from another conversation.
        # Never leak its status/amount/ID into this chat.
        return problem_result("foreign_claim")
    return created_result(row, created=outcome.created, at=utcnow())


def tool_refund_status(db, payload, conversation_phone):
    phone, problem = _resolve_identity(conversation_phone, payload.phone)
    if problem is not None:
        return problem_result(problem)
    assert phone is not None
    query = select(RefundRequest).where(RefundRequest.conversation_phone == phone)
    if payload.requestId:
        query = query.where(RefundRequest.id == payload.requestId)
    rows = list(
        db.scalars(
            query.order_by(RefundRequest.created_at.desc(), RefundRequest.id.desc()).limit(20)
        )
    )
    # Never return order/contact evidence, reviewer notes, or another phone's
    # purchase details to an agent whose identity is only prompt-supplied.
    return status_result(
        rows, phone=phone, request_id=payload.requestId, at=utcnow()
    )

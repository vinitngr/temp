from __future__ import annotations

import hashlib
import json
from uuid import uuid4

from kflow_db import TeamRequest, utcnow
from sqlalchemy import select
from sqlalchemy.orm import Session

from kflow_api.plugins.errors import ApiError
from kflow_api.plugins.tool_identity import canonical_tool_phone, is_unresolved_placeholder
from kflow_api.schemas.team_requests import (
    TeamRequestOut,
    ToolTeamRequest,
    ToolTeamRequestResult,
)
from kflow_api.services.auth import AuthenticatedUser
from kflow_api.services.contacts import find_contact_by_phone


def _request_hash(payload: ToolTeamRequest, phone: str, request_text: str) -> str:
    value = {
        "category": payload.category,
        "email": str(payload.email) if payload.email else None,
        "phone": phone,
        "request": request_text,
    }
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def team_request_out(db: Session, row: TeamRequest) -> TeamRequestOut:
    contact = find_contact_by_phone(db, row.phone)
    return TeamRequestOut(
        id=row.id,
        contactId=contact.id if contact else None,
        learnerName=row.learner_name,
        phone=row.phone,
        email=row.email,
        conversationId=row.conversation_id,
        category=row.category,
        request=row.request,
        status=row.status,
        resolvedBy=(
            {
                "id": row.resolved_by or "deleted",
                "name": row.resolved_by_name or "Former teammate",
            }
            if row.resolved_by or row.resolved_by_name
            else None
        ),
        resolvedAt=row.resolved_at.isoformat() if row.resolved_at else None,
        createdAt=row.created_at.isoformat(),
        updatedAt=row.updated_at.isoformat(),
    )


def list_team_requests(db: Session) -> list[TeamRequestOut]:
    rows = db.scalars(
        select(TeamRequest).order_by(TeamRequest.created_at.desc(), TeamRequest.id.desc())
    )
    return [team_request_out(db, row) for row in rows]


def record_team_request(
    db: Session,
    payload: ToolTeamRequest,
    conversation_phone: str | None,
) -> ToolTeamRequestResult:
    try:
        phone = canonical_tool_phone(payload.phone)
    except ValueError as exc:
        raise ApiError(422, "VALIDATION_ERROR", str(exc)) from exc
    if conversation_phone and not is_unresolved_placeholder(conversation_phone):
        try:
            context_phone = canonical_tool_phone(conversation_phone)
        except ValueError as exc:
            raise ApiError(422, "VALIDATION_ERROR", str(exc)) from exc
        if context_phone != phone:
            raise ApiError(422, "VALIDATION_ERROR", "Phone does not match the conversation")
    request_text = (payload.request or "").strip()
    if len(request_text) < 3:
        raise ApiError(422, "VALIDATION_ERROR", "Request must be at least 3 characters")
    if len(request_text) > 600:
        raise ApiError(422, "VALIDATION_ERROR", "Request must be at most 600 characters")

    digest = _request_hash(payload, phone, request_text)
    existing = (
        db.scalar(
            select(TeamRequest).where(
                TeamRequest.idempotency_key == payload.idempotencyKey
            )
        )
        if payload.idempotencyKey
        else None
    )
    if existing:
        if existing.request_hash != digest:
            raise ApiError(
                409,
                "CONFLICT",
                "Idempotency key was already used for a different request",
            )
        return ToolTeamRequestResult(
            outcome="idempotent",
            requestId=existing.id,
            status=existing.status,
            message=f"Request {existing.id} is logged for team follow-up. No outcome or timeline is promised.",
        )

    contact = find_contact_by_phone(db, phone)
    row = TeamRequest(
        idempotency_key=payload.idempotencyKey or f"request:{uuid4().hex}",
        request_hash=digest,
        learner_name=contact.name if contact else None,
        phone=phone,
        conversation_id=None,
        email=str(payload.email) if payload.email else (contact.email if contact else None),
        category=payload.category,
        request=request_text,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return ToolTeamRequestResult(
        outcome="logged",
        requestId=row.id,
        status=row.status,
        message=f"Request {row.id} is logged for team follow-up. No outcome or timeline is promised.",
    )


def resolve_team_request(
    db: Session, request_id: str, actor: AuthenticatedUser
) -> TeamRequestOut:
    row = db.get(TeamRequest, request_id)
    if row is None:
        raise ApiError(404, "NOT_FOUND", "Team request not found")
    if row.status != "resolved":
        row.status = "resolved"
        row.resolved_by = actor.id
        row.resolved_by_name = actor.name
        row.resolved_at = utcnow()
        row.updated_at = row.resolved_at
        db.commit()
        db.refresh(row)
    return team_request_out(db, row)


def reopen_team_request(db: Session, request_id: str) -> TeamRequestOut:
    row = db.get(TeamRequest, request_id)
    if row is None:
        raise ApiError(404, "NOT_FOUND", "Team request not found")
    if row.status != "open":
        row.status = "open"
        row.resolved_by = None
        row.resolved_by_name = None
        row.resolved_at = None
        row.updated_at = utcnow()
        db.commit()
        db.refresh(row)
    return team_request_out(db, row)

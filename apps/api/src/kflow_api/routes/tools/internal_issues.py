"""Internal issue report tool (Kipps -> KFlow).

Lets the agent flag broken data/links/tool failures for the team without
surfacing internal details to the learner.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from kflow_db import ApiKey
from sqlalchemy.orm import Session

from kflow_api.plugins.dependencies import get_db, require_tool_key, tool_phone_from_request
from kflow_api.plugins.tool_identity import resolve_tool_phone
from kflow_api.schemas.internal_issues import ToolInternalIssueRequest, ToolInternalIssueResult
from kflow_api.services.activity import KIPPS_ACTOR, record_activity

router = APIRouter(tags=["tools"])

_ALLOWED_CATEGORIES = (
    "course_info",
    "meet_link",
    "payment",
    "enrollment",
    "tool_error",
    "other",
)
_ALLOWED_SEVERITIES = ("low", "normal", "high")


def _rejected(message: str) -> ToolInternalIssueResult:
    return ToolInternalIssueResult(outcome="rejected", reference=None, message=message)


@router.post(
    "/report_issue",
    response_model=ToolInternalIssueResult,
    operation_id="report_internal_issue",
    summary="Report an internal issue for team review",
)
def report_internal_issue(
    payload: ToolInternalIssueRequest,
    request: Request,
    key: ApiKey = Depends(require_tool_key),
    db: Session = Depends(get_db),
) -> ToolInternalIssueResult:
    issue = (payload.issue or "").strip()
    if not issue:
        return _rejected(
            "Issue description is required. Describe what the learner asked, what looked wrong, and what was expected."
        )
    if len(issue) < 10:
        return _rejected("Issue description must be at least 10 characters.")
    if len(issue) > 2000:
        return _rejected("Issue description must be at most 2000 characters.")
    if payload.category not in _ALLOWED_CATEGORIES:
        return _rejected(
            "Category must be one of: " + ", ".join(_ALLOWED_CATEGORIES) + "."
        )
    if payload.severity not in _ALLOWED_SEVERITIES:
        return _rejected("Severity must be one of: low, normal, high.")
    for field_name, value in (("courseId", payload.courseId), ("batchId", payload.batchId)):
        if value and len(value) > 36:
            return _rejected(f"{field_name} must be at most 36 characters.")
    try:
        phone = resolve_tool_phone(
            tool_phone_from_request(request), payload.phone, required=False,
        )
    except ValueError as exc:
        return _rejected(str(exc))

    summary = issue if len(issue) <= 160 else issue[:157].rstrip() + "..."
    event = record_activity(
        db,
        type="internal.issue_reported",
        summary=f"Agent reported issue: {summary}",
        actor=KIPPS_ACTOR,
        subject_type="course" if payload.courseId else ("contact" if phone else None),
        subject_id=payload.courseId or phone,
        subject_label=payload.courseId or phone,
        meta={
            "issue": issue,
            "category": payload.category,
            "severity": payload.severity,
            "courseId": payload.courseId,
            "batchId": payload.batchId,
            "phone": phone,
            "source": "kipps_tool",
        },
        severity="error" if payload.severity == "high" else "warning",
        commit=True,
    )
    ref = getattr(event, "id", None) or "logged"
    return ToolInternalIssueResult(
        reference=str(ref),
        message=(
            f"Internal issue reported (ref: {ref}). "
            "The team can review it in KFlow activity. Continue helping the learner."
        ),
    )

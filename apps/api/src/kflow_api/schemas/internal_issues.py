from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator


class ToolInternalIssueRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    issue: str = ""
    category: str = "other"
    severity: str = "normal"
    courseId: str | None = None
    batchId: str | None = None
    phone: str | None = None

    @field_validator("issue", "category", "severity", "phone", mode="before")
    @classmethod
    def _strip_text(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("courseId", "batchId", "phone", mode="before")
    @classmethod
    def _blank_to_none(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value


class ToolInternalIssueResult(BaseModel):
    ok: Literal[True] = True
    outcome: str = "reported"
    reference: str | None = None
    message: str

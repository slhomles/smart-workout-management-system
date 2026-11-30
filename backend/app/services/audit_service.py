"""Nghiệp vụ ghi nhật ký audit cho thao tác quản trị (spec be-audit-log §2.1)."""

import re
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.crud import audit_log as crud
from app.models.auth import AuditLog

_ACTION_PATTERN = re.compile(r"^[a-z][a-z_]*(\.[a-z][a-z_]*)+$")
_RESOURCE_TYPE_PATTERN = re.compile(r"^[a-z][a-z_]*$")
_REQUEST_ID_HEADER = "X-Request-ID"


def _validate(action: str, resource_type: str, changes: dict[str, Any]) -> None:
    if not isinstance(action, str) or _ACTION_PATTERN.fullmatch(action) is None:
        raise ValueError(f"action không hợp lệ: {action!r}")
    if not isinstance(resource_type, str) or _RESOURCE_TYPE_PATTERN.fullmatch(resource_type) is None:
        raise ValueError(f"resource_type không hợp lệ: {resource_type!r}")
    if not isinstance(changes, dict):
        raise ValueError("changes phải là dict")


def _client_ip(request: Request | None) -> str | None:
    if request is None or request.client is None:
        return None
    return request.client.host or None


def _request_id(request: Request | None) -> str | None:
    if request is None:
        return None
    state_id = getattr(request.state, "request_id", None)
    if isinstance(state_id, str) and state_id:
        return state_id
    return request.headers.get(_REQUEST_ID_HEADER) or None


async def record(
    db: AsyncSession,
    *,
    actor: uuid.UUID | None,
    action: str,
    resource_type: str,
    resource_id: str | None,
    changes: dict[str, Any],
    request: Request | None,
) -> AuditLog:
    """Ghi một dòng `auth.audit_logs` trong cùng transaction (chỉ flush, không commit)."""
    _validate(action, resource_type, changes)
    log = AuditLog(
        actor_user_id=actor,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        changes=changes,
        ip_address=_client_ip(request),
        request_id=_request_id(request),
    )
    return await crud.add_audit_log(db, log)

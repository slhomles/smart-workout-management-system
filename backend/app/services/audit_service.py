"""Nghiệp vụ ghi và tra cứu nhật ký audit thao tác quản trị (spec be-audit-log §2.1, §2.3)."""

import re
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.exceptions import DataValidationError
from app.crud import audit_log as crud
from app.models.auth import AuditLog
from app.schemas.audit_log import AuditActorOut, AuditLogOut, AuditLogQuery
from app.schemas.base import ErrorDetail, Page, build_page, decode_cursor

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


def ensure_utc(dt: datetime) -> datetime:
    """Chuẩn hoá datetime sang múi giờ UTC (gán UTC nếu naive)."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _invalid_cursor() -> DataValidationError:
    return DataValidationError(
        [ErrorDetail(field="cursor", message="Cursor không hợp lệ", code="invalid_cursor")]
    )


def decode_int_keyset_cursor(
    cursor: str | None, key: str
) -> tuple[datetime, int] | None:
    """Giải mã cursor dạng `{key: <ISO datetime>, "id": <int>}` cho sắp xếp `(key DESC, id DESC)`."""
    if cursor is None:
        return None
    values = decode_cursor(cursor)
    raw_ts = values.get(key)
    raw_id = values.get("id")
    # bool là subclass của int trong Python nên phải loại trừ tường minh.
    if not isinstance(raw_ts, str) or isinstance(raw_id, bool) or not isinstance(raw_id, int):
        raise _invalid_cursor()
    try:
        return ensure_utc(datetime.fromisoformat(raw_ts)), raw_id
    except ValueError:
        raise _invalid_cursor() from None


def _to_audit_log_out(row: crud.AuditLogRow) -> AuditLogOut:
    log = row.log
    actor = (
        AuditActorOut(
            id=log.actor_user_id,
            email=row.actor_email or "",
            display_name=row.actor_display_name,
        )
        if log.actor_user_id is not None
        else None
    )
    return AuditLogOut(
        id=log.id,
        actor=actor,
        action=log.action,
        resource_type=log.resource_type,
        resource_id=log.resource_id,
        changes=log.changes,
        ip_address=str(log.ip_address) if log.ip_address is not None else None,
        request_id=log.request_id,
        created_at=ensure_utc(log.created_at),
    )


async def list_audit_logs(
    db: AsyncSession, query: AuditLogQuery
) -> Page[AuditLogOut]:
    """
    Danh sách nhật ký audit sắp xếp `(created_at DESC, id DESC)`, phân trang cursor (`limit + 1`, không `COUNT(*)`).
    `from >= to` → 422 `validation_error` (field `to`); cursor hỏng → 422 `validation_error` (field `cursor`).
    """
    created_from = ensure_utc(query.from_) if query.from_ is not None else None
    created_to = ensure_utc(query.to) if query.to is not None else None
    if created_from is not None and created_to is not None and created_from >= created_to:
        raise DataValidationError(
            [
                ErrorDetail(
                    field="to",
                    message="Thời điểm kết thúc phải sau thời điểm bắt đầu",
                    code="value_error",
                )
            ]
        )
    after = decode_int_keyset_cursor(query.cursor, "created_at")
    filters = crud.AuditLogFilters(
        actor_user_id=query.actor_user_id,
        action=query.action,
        resource_type=query.resource_type,
        resource_id=query.resource_id,
        created_from=created_from,
        created_to=created_to,
    )
    rows = await crud.list_audit_logs(db, filters, after=after, limit=query.limit + 1)
    return build_page(
        rows,
        query.limit,
        to_item=_to_audit_log_out,
        cursor_of=lambda row: {
            "created_at": ensure_utc(row.log.created_at).isoformat(),
            "id": row.log.id,
        },
    )

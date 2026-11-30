"""Truy vấn bảng `auth.audit_logs` (không chứa nghiệp vụ)."""

import uuid
from datetime import datetime
from typing import Any, NamedTuple

from sqlalchemy import Select, literal, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import AuditLog, User, UserProfile


class AuditLogFilters(NamedTuple):
    """Bộ lọc truy vấn danh sách `auth.audit_logs`."""

    actor_user_id: uuid.UUID | None = None
    action: str | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    created_from: datetime | None = None
    created_to: datetime | None = None


class AuditLogRow(NamedTuple):
    """Một dòng `auth.audit_logs` kèm thông tin rút gọn của actor (nếu có)."""

    log: AuditLog
    actor_email: str | None
    actor_display_name: str | None


async def add_audit_log(db: AsyncSession, log: AuditLog) -> AuditLog:
    """Thêm một dòng nhật ký audit vào session và flush (không commit)."""
    db.add(log)
    await db.flush()
    return log


def _apply_filters(stmt: Select[Any], filters: AuditLogFilters) -> Select[Any]:
    equality_filters = (
        (AuditLog.actor_user_id, filters.actor_user_id),
        (AuditLog.action, filters.action),
        (AuditLog.resource_type, filters.resource_type),
        (AuditLog.resource_id, filters.resource_id),
    )
    for column, value in equality_filters:
        if value is not None:
            stmt = stmt.where(column == value)
    if filters.created_from is not None:
        stmt = stmt.where(AuditLog.created_at >= filters.created_from)
    if filters.created_to is not None:
        stmt = stmt.where(AuditLog.created_at < filters.created_to)
    return stmt


async def list_audit_logs(
    db: AsyncSession,
    filters: AuditLogFilters,
    *,
    after: tuple[datetime, int] | None,
    limit: int,
) -> list[AuditLogRow]:
    """
    Truy vấn `auth.audit_logs` kèm `email` và `display_name` của actor, sắp xếp `(created_at DESC, id DESC)`.
    Không lọc `users.deleted_at` để vẫn thấy ai đã thực hiện thao tác khi tài khoản đã xoá mềm.
    """
    stmt = (
        select(AuditLog, User.email, UserProfile.display_name)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .outerjoin(UserProfile, UserProfile.user_id == AuditLog.actor_user_id)
    )
    stmt = _apply_filters(stmt, filters)
    if after is not None:
        # So sánh cặp (created_at, id) để phân trang ổn định khi nhiều dòng trùng created_at.
        stmt = stmt.where(
            tuple_(AuditLog.created_at, AuditLog.id)
            < tuple_(literal(after[0]), literal(after[1]))
        )
    stmt = stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit)
    rows = await db.execute(stmt)
    return [AuditLogRow(log, email, display_name) for log, email, display_name in rows.tuples()]

"""Schema Pydantic và bộ lọc truy vấn cho /audit-logs (spec be-audit-log §2.3)."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal

from fastapi import Depends, Query
from pydantic import BaseModel, ConfigDict


class AuditActorOut(BaseModel):
    """Thông tin người thực hiện thao tác quản trị, lấy từ `auth.users` và `auth.user_profiles`."""

    id: uuid.UUID
    email: str
    display_name: str | None


class AuditLogOut(BaseModel):
    """Một dòng nhật ký audit quản trị (`auth.audit_logs`)."""

    id: int
    actor: AuditActorOut | None
    action: str
    resource_type: str
    resource_id: str | None
    changes: dict[str, Any]
    ip_address: str | None
    request_id: str | None
    created_at: datetime

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": 123,
                "actor": {
                    "id": "5eed0000-0000-4000-8000-000000000001",
                    "email": "admin@smartworkout.local",
                    "display_name": "Admin",
                },
                "action": "user.lock",
                "resource_type": "user",
                "resource_id": "5eed0000-0000-4000-8000-000000000003",
                "changes": {
                    "before": {"status": "active"},
                    "after": {"status": "locked"},
                },
                "ip_address": "127.0.0.1",
                "request_id": "req_audit001",
                "created_at": "2026-11-30T08:30:00Z",
            }
        }
    )


@dataclass(frozen=True)
class AuditLogQuery:
    """Tham số truy vấn cho `GET /audit-logs` sau khi FastAPI kiểm tra hợp lệ."""

    limit: int = 20
    cursor: str | None = None
    sort: Literal["-created_at"] = "-created_at"
    actor_user_id: uuid.UUID | None = None
    action: str | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    from_: datetime | None = None
    to: datetime | None = None


class _PagingParams:
    """Tham số phân trang và sắp xếp (tách nhóm để mỗi hàm ≤ 4 tham số)."""

    def __init__(
        self,
        limit: int = Query(20, ge=1, le=100, description="Số bản ghi mỗi trang (1–100)"),
        cursor: str | None = Query(None, description="`next_cursor` của trang trước"),
        sort: Literal["-created_at"] = Query(
            "-created_at", description="Thứ tự sắp xếp (chỉ hỗ trợ `-created_at`)"
        ),
    ) -> None:
        self.limit = limit
        self.cursor = cursor
        self.sort = sort


class _ResourceFilterParams:
    """Bộ lọc actor và tài nguyên (tách nhóm để mỗi hàm ≤ 4 tham số)."""

    def __init__(
        self,
        actor_user_id: uuid.UUID | None = Query(
            None, description="Lọc theo UUID người thực hiện"
        ),
        action: str | None = Query(None, description="Lọc theo mã hành động (so khớp bằng)"),
        resource_type: str | None = Query(
            None, description="Lọc theo loại tài nguyên (so khớp bằng)"
        ),
        resource_id: str | None = Query(
            None, description="Lọc theo mã tài nguyên (so khớp bằng)"
        ),
    ) -> None:
        self.actor_user_id = actor_user_id
        self.action = action
        self.resource_type = resource_type
        self.resource_id = resource_id


class _TimeRangeParams:
    """Bộ lọc khoảng thời gian nửa mở `[from, to)` (dùng `Query(alias='from')` cho đúng `loc`)."""

    def __init__(
        self,
        from_: datetime | None = Query(
            None, alias="from", description="Thời điểm bắt đầu ISO-8601 (tính cả mốc)"
        ),
        to: datetime | None = Query(
            None, description="Thời điểm kết thúc ISO-8601 (không tính mốc)"
        ),
    ) -> None:
        self.from_ = from_
        self.to = to


def get_audit_log_query(
    paging: _PagingParams = Depends(),
    resources: _ResourceFilterParams = Depends(),
    time_range: _TimeRangeParams = Depends(),
) -> AuditLogQuery:
    """Gom các nhóm query param thành một `AuditLogQuery` truyền xuống service."""
    return AuditLogQuery(
        limit=paging.limit,
        cursor=paging.cursor,
        sort=paging.sort,
        actor_user_id=resources.actor_user_id,
        action=resources.action,
        resource_type=resources.resource_type,
        resource_id=resources.resource_id,
        from_=time_range.from_,
        to=time_range.to,
    )

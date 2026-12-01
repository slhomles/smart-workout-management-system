"""Nghiệp vụ quản trị /ai/video-jobs: phân luồng theo `scope` và liệt kê job toàn hệ thống."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import DataValidationError, PermissionDeniedError
from app.crud import video_job_admin as crud
from app.schemas.base import ErrorDetail, Page, build_page, decode_keyset_cursor
from app.schemas.video_job import VideoJobListQuery, VideoJobResponse
from app.schemas.video_job_admin import (
    AdminVideoJobFilter,
    AdminVideoJobResponse,
    VideoJobQueryParams,
    VideoJobScope,
)
from app.services import permission_service, video_job_service

_REQUIRED_PERMISSION: dict[VideoJobScope, str] = {
    "own": "ai:use",
    "all": "ai_job:read",
}


async def _ensure_scope_permission(db: AsyncSession, user_id: uuid.UUID, scope: VideoJobScope) -> None:
    """Kiểm quyền theo permission (`ai:use` cho `own`, `ai_job:read` cho `all`), không so tên role."""
    perms = await permission_service.get_permissions(db, user_id)
    if _REQUIRED_PERMISSION[scope] not in perms:
        raise PermissionDeniedError()


def _validate_own_query(query: VideoJobQueryParams) -> None:
    if query.created_from is not None:
        raise DataValidationError(
            [ErrorDetail(field="created_from", message="created_from chỉ dùng khi scope=all", code="invalid_filter")]
        )
    if query.created_to is not None:
        raise DataValidationError(
            [ErrorDetail(field="created_to", message="created_to chỉ dùng khi scope=all", code="invalid_filter")]
        )


def _ensure_valid_time_range(created_from: datetime | None, created_to: datetime | None) -> None:
    if created_from is not None and created_to is not None and created_from >= created_to:
        raise DataValidationError(
            [ErrorDetail(field="created_to", message="created_to phải lớn hơn created_from", code="invalid_range")]
        )


def _validate_query_params(query: VideoJobQueryParams) -> None:
    # Kiểm chéo chạy sau khi kiểm quyền để đảm bảo thứ tự 401 → 403 → 422 (spec §2.1a).
    if query.scope == "all":
        if query.set_id is not None:
            raise DataValidationError(
                [ErrorDetail(field="set_id", message="set_id chỉ dùng khi scope=own", code="invalid_filter")]
            )
        return
    _validate_own_query(query)


def _admin_job_response(row: Any) -> AdminVideoJobResponse:
    return AdminVideoJobResponse.model_validate(dict(row))


def _admin_job_cursor(row: Any) -> dict[str, Any]:
    return {"created_at": row["created_at"].isoformat(), "id": str(row["id"])}


async def list_admin_jobs(db: AsyncSession, filters: AdminVideoJobFilter) -> Page[AdminVideoJobResponse]:
    """Trang job video toàn hệ thống (mới nhất trước), lọc status/khoảng thời gian tạo, phân trang cursor."""
    _ensure_valid_time_range(filters.created_from, filters.created_to)
    after = decode_keyset_cursor(filters.cursor, "created_at")
    rows = await crud.list_admin_jobs(db, filters, after)
    return build_page(rows, filters.limit, _admin_job_response, _admin_job_cursor)


async def list_jobs_by_scope(
    db: AsyncSession,
    user_id: uuid.UUID,
    query: VideoJobQueryParams,
) -> Page[VideoJobResponse] | Page[AdminVideoJobResponse]:
    """Phân luồng GET /ai/video-jobs theo `scope`: kiểm quyền trước rồi mới kiểm tham số chéo."""
    await _ensure_scope_permission(db, user_id, query.scope)
    _validate_query_params(query)
    if query.scope == "all":
        filters = AdminVideoJobFilter(
            status=query.status,
            created_from=query.created_from,
            created_to=query.created_to,
            limit=query.limit,
            cursor=query.cursor,
        )
        return await list_admin_jobs(db, filters)
    own_query = VideoJobListQuery(
        status=query.status,
        set_id=query.set_id,
        limit=query.limit,
        cursor=query.cursor,
    )
    return await video_job_service.list_jobs(db, user_id, own_query)

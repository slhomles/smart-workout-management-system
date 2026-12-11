"""Nghiệp vụ quản trị /ai/video-jobs: phân luồng theo `scope`, liệt kê job toàn hệ thống và retry job lỗi."""

import logging
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.exceptions import ConflictError, DataValidationError, NotFoundError, PermissionDeniedError
from app.crud import video_job as crud_video_job
from app.crud import video_job_admin as crud
from app.models.ai import VideoAnalysisJob
from app.models.enums import JobStatus
from app.schemas.base import ErrorDetail, Page, build_page, decode_keyset_cursor
from app.schemas.video_job import VideoJobListQuery, VideoJobResponse
from app.schemas.video_job_admin import (
    AdminVideoJobFilter,
    AdminVideoJobResponse,
    VideoJobQueryParams,
    VideoJobScope,
)
from app.services import audit_service, permission_service, video_job_service

logger = logging.getLogger("app.video_jobs")

_MAX_SMALLINT = 32767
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
        if query.exercise_id is not None:
            raise DataValidationError(
                [ErrorDetail(field="exercise_id", message="exercise_id chỉ dùng khi scope=own", code="invalid_filter")]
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
        exercise_id=query.exercise_id,
        limit=query.limit,
        cursor=query.cursor,
    )
    return await video_job_service.list_jobs(db, user_id, own_query)


def _reset_failed_job(job: VideoAnalysisJob) -> dict[str, Any]:
    """Đặt lại job `failed` về `queued`, tăng `max_attempts` nếu hết lượt thử và trả `changes` audit."""
    if job.status != JobStatus.FAILED:
        raise ConflictError()
    before = {
        "status": JobStatus.FAILED.value,
        "attempt_count": job.attempt_count,
        "max_attempts": job.max_attempts,
    }
    if job.attempt_count == job.max_attempts:
        # Chặn tràn smallint (32767) trước khi tăng max_attempts (spec §2.1b).
        if job.max_attempts >= _MAX_SMALLINT:
            raise ConflictError()
        job.max_attempts += 1
    job.status = JobStatus.QUEUED
    job.started_at = None
    job.finished_at = None
    job.worker_id = None
    job.error_message = None
    after = {
        "status": JobStatus.QUEUED.value,
        "attempt_count": job.attempt_count,
        "max_attempts": job.max_attempts,
    }
    return {"before": before, "after": after}


async def retry_job(
    db: AsyncSession,
    job_id: uuid.UUID,
    actor_id: uuid.UUID,
    request: Request | None = None,
) -> AdminVideoJobResponse:
    """Chạy lại một job đang `failed` trong cùng transaction với audit `video_job.retry`."""
    job = await crud_video_job.lock_job(db, job_id)
    if job is None or await crud.get_admin_job(db, job_id) is None:
        raise NotFoundError()
    changes = _reset_failed_job(job)
    await audit_service.record(
        db,
        actor=actor_id,
        action="video_job.retry",
        resource_type="video_job",
        resource_id=str(job_id),
        changes=changes,
        request=request,
    )
    await db.commit()
    logger.info(
        "admin_action action=video_job.retry actor_id=%s target_id=%s attempt_count=%s max_attempts=%s",
        actor_id,
        job_id,
        job.attempt_count,
        job.max_attempts,
    )
    row = await crud.get_admin_job(db, job_id)
    if row is None:
        raise NotFoundError()
    return _admin_job_response(row)

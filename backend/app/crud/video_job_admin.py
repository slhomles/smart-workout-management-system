"""Truy vấn quản trị job phân tích video (ai.video_analysis_jobs) — chỉ đọc, không commit."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.video_job_admin import AdminVideoJobFilter

# Luôn loại job thuộc buổi tập hoặc người dùng đã xoá mềm (doc 04 §1, spec §6 mục 3).
_ADMIN_JOB_BASE_SELECT = """
SELECT j.id, s.user_id, j.status, j.attempt_count, j.max_attempts, j.error_message,
       j.queued_at, j.started_at, j.finished_at, j.created_at, j.updated_at
FROM ai.video_analysis_jobs j
JOIN ai.pose_analyses pa ON pa.id = j.pose_analysis_id
JOIN training.exercise_sets es ON es.id = pa.set_id
JOIN training.session_exercises se ON se.id = es.session_exercise_id
JOIN training.workout_sessions s ON s.id = se.session_id
JOIN auth.users u ON u.id = s.user_id
WHERE s.deleted_at IS NULL AND u.deleted_at IS NULL
"""


async def list_admin_jobs(
    db: AsyncSession,
    filters: AdminVideoJobFilter,
    after: tuple[datetime, uuid.UUID] | None,
) -> list[Any]:
    """Danh sách job của mọi user còn hoạt động, sắp (created_at DESC, id DESC), lấy `limit + 1` dòng."""
    sql = _ADMIN_JOB_BASE_SELECT
    params: dict[str, Any] = {"limit": filters.limit + 1}
    if filters.status is not None:
        sql += " AND j.status = CAST(:status AS util.job_status)"
        params["status"] = filters.status.value
    if filters.created_from is not None:
        sql += " AND j.created_at >= :created_from"
        params["created_from"] = filters.created_from
    if filters.created_to is not None:
        sql += " AND j.created_at < :created_to"
        params["created_to"] = filters.created_to
    if after is not None:
        sql += " AND (j.created_at, j.id) < (:after_created_at, :after_id)"
        params["after_created_at"], params["after_id"] = after
    sql += " ORDER BY j.created_at DESC, j.id DESC LIMIT :limit"
    return list((await db.execute(text(sql), params)).mappings().all())


async def get_admin_job(db: AsyncSession, job_id: uuid.UUID) -> Any | None:
    """Một job ở góc nhìn quản trị; None nếu không tồn tại hoặc buổi/user đã xoá mềm."""
    sql = _ADMIN_JOB_BASE_SELECT + " AND j.id = :job_id"
    return (await db.execute(text(sql), {"job_id": job_id})).mappings().first()

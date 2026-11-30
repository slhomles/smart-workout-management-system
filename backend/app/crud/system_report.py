"""Truy vấn tổng hợp toàn hệ thống cho /reports/system-summary, chỉ đọc (spec be-system-reports §2, doc 05 §6.1).

Khoảng thời gian là nửa khoảng `[start_ts, end_ts)` với tham số timestamptz UTC, và ngày nhóm bằng
`AT TIME ZONE 'UTC'`, để kết quả không phụ thuộc `TimeZone` của phiên DB. Mọi chỉ số loại user đã xoá mềm.
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# Phân tích tư thế không có user_id; chủ sở hữu suy ra qua hiệp → bài trong buổi → buổi tập.
_POSE_OWNER_JOIN = """
JOIN training.exercise_sets es ON es.id = pa.set_id
JOIN training.session_exercises se ON se.id = es.session_exercise_id
JOIN training.workout_sessions s ON s.id = se.session_id
JOIN auth.users u ON u.id = s.user_id AND u.deleted_at IS NULL
"""


async def _daily_counts(db: AsyncSession, sql: str, start_ts: datetime, end_ts: datetime) -> dict[date, int]:
    rows = (await db.execute(text(sql), {"start_ts": start_ts, "end_ts": end_ts})).mappings().all()
    return {row["day"]: int(row["n"]) for row in rows}


async def count_users_by_status(db: AsyncSession) -> dict[str, int]:
    """Ảnh chụp hiện tại: số user chưa xoá mềm theo `status`."""
    sql = "SELECT status::text AS status, count(*) AS n FROM auth.users WHERE deleted_at IS NULL GROUP BY status"
    rows = (await db.execute(text(sql))).mappings().all()
    return {row["status"]: int(row["n"]) for row in rows}


async def daily_new_users(db: AsyncSession, start_ts: datetime, end_ts: datetime) -> dict[date, int]:
    """Số user mới theo ngày UTC của `created_at`."""
    sql = """
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
    FROM auth.users
    WHERE deleted_at IS NULL AND created_at >= :start_ts AND created_at < :end_ts
    GROUP BY 1
    """
    return await _daily_counts(db, sql, start_ts, end_ts)


async def daily_completed_sessions(
    db: AsyncSession, start_ts: datetime, end_ts: datetime
) -> dict[date, tuple[int, Decimal]]:
    """Số buổi `completed` và tổng volume (từ view, không tính lại) theo ngày UTC của `ended_at`."""
    sql = """
    SELECT (v.ended_at AT TIME ZONE 'UTC')::date AS day,
           count(*)                            AS sessions,
           coalesce(sum(v.total_volume_kg), 0) AS volume_kg
    FROM training.v_session_summary v
    JOIN auth.users u ON u.id = v.user_id AND u.deleted_at IS NULL
    WHERE v.status = 'completed' AND v.ended_at >= :start_ts AND v.ended_at < :end_ts
    GROUP BY 1
    """
    rows = (await db.execute(text(sql), {"start_ts": start_ts, "end_ts": end_ts})).mappings().all()
    return {row["day"]: (int(row["sessions"]), Decimal(row["volume_kg"])) for row in rows}


async def daily_pose_analyses(db: AsyncSession, start_ts: datetime, end_ts: datetime) -> dict[date, int]:
    """Số phân tích tư thế realtime theo ngày UTC của `created_at`; bản video được đếm qua job video."""
    sql = f"""
    SELECT (pa.created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
    FROM ai.pose_analyses pa
    {_POSE_OWNER_JOIN}
    WHERE pa.mode = 'realtime_edge' AND pa.created_at >= :start_ts AND pa.created_at < :end_ts
    GROUP BY 1
    """
    return await _daily_counts(db, sql, start_ts, end_ts)


async def daily_equipment_scans(db: AsyncSession, start_ts: datetime, end_ts: datetime) -> dict[date, int]:
    """Số lần quét thiết bị theo ngày UTC của `scanned_at`."""
    sql = """
    SELECT (sc.scanned_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
    FROM ai.equipment_scans sc
    JOIN auth.users u ON u.id = sc.user_id AND u.deleted_at IS NULL
    WHERE sc.scanned_at >= :start_ts AND sc.scanned_at < :end_ts
    GROUP BY 1
    """
    return await _daily_counts(db, sql, start_ts, end_ts)


async def daily_video_jobs_by_status(db: AsyncSession, start_ts: datetime, end_ts: datetime) -> list[Any]:
    """Số job video theo (ngày UTC của `created_at`, trạng thái hiện tại); mỗi dòng có `day`, `status`, `n`."""
    sql = f"""
    SELECT (j.created_at AT TIME ZONE 'UTC')::date AS day, j.status::text AS status, count(*) AS n
    FROM ai.video_analysis_jobs j
    JOIN ai.pose_analyses pa ON pa.id = j.pose_analysis_id
    {_POSE_OWNER_JOIN}
    WHERE j.created_at >= :start_ts AND j.created_at < :end_ts
    GROUP BY 1, 2
    """
    return list((await db.execute(text(sql), {"start_ts": start_ts, "end_ts": end_ts})).mappings().all())

"""Nghiệp vụ GET /reports/system-summary: thống kê toàn hệ thống cho admin (spec be-system-reports §2, §6).

Chỉ đọc, không commit. Ngày tính theo UTC; `daily` dày đặc từ `start_date` đến `end_date`.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import DataValidationError
from app.crud import system_report as crud
from app.models.enums import JobStatus, UserStatus
from app.schemas.base import ErrorDetail
from app.schemas.system_report import (
    SystemAiUsageSchema,
    SystemDailyStatSchema,
    SystemSummaryResponse,
    SystemUsersSchema,
    SystemWorkoutsSchema,
)

DEFAULT_RANGE_DAYS = 30
MAX_RANGE_DAYS = 90
_NO_SESSIONS = (0, Decimal(0))


@dataclass(frozen=True)
class _DailySources:
    """Kết quả các truy vấn đếm theo ngày UTC, trước khi ghép thành `daily`."""

    new_users: dict[date, int]
    sessions: dict[date, tuple[int, Decimal]]
    pose_analyses: dict[date, int]
    equipment_scans: dict[date, int]
    video_jobs: list[Any]


def resolve_date_range(date_from: date | None, date_to: date | None, today: date) -> tuple[date, date]:
    """Điền mặc định (`to` = hôm nay UTC, `from` = `to` − 29) và kiểm tra khoảng tối đa 90 ngày tính cả hai đầu."""
    end = date_to or today
    start = date_from or end - timedelta(days=DEFAULT_RANGE_DAYS - 1)
    if start > end:
        raise DataValidationError(
            [ErrorDetail(field="from", message="`from` phải nhỏ hơn hoặc bằng `to`", code="value_error")]
        )
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise DataValidationError(
            [ErrorDetail(field="from", message=f"Khoảng ngày tối đa {MAX_RANGE_DAYS} ngày", code="value_error")]
        )
    return start, end


def _utc_midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=UTC)


def _volume(value: Decimal | float) -> float:
    return round(float(value), 2)


def _daily_stat(day: date, sources: _DailySources, video_jobs: dict[date, int]) -> SystemDailyStatSchema:
    sessions, volume_kg = sources.sessions.get(day, _NO_SESSIONS)
    return SystemDailyStatSchema(
        date=day,
        new_users=sources.new_users.get(day, 0),
        completed_sessions=sessions,
        total_volume_kg=_volume(volume_kg),
        pose_analyses=sources.pose_analyses.get(day, 0),
        equipment_scans=sources.equipment_scans.get(day, 0),
        video_jobs=video_jobs.get(day, 0),
    )


def _daily_stats(start: date, end: date, sources: _DailySources) -> list[SystemDailyStatSchema]:
    """Ghép các nguồn đếm theo ngày thành dãy dày đặc tăng dần; ngày vắng dữ liệu nhận 0."""
    video_jobs: dict[date, int] = {}
    for row in sources.video_jobs:
        video_jobs[row["day"]] = video_jobs.get(row["day"], 0) + int(row["n"])
    days = (start + timedelta(days=offset) for offset in range((end - start).days + 1))
    return [_daily_stat(day, sources, video_jobs) for day in days]


def _video_jobs_by_status(rows: list[Any]) -> dict[JobStatus, int]:
    counts = dict.fromkeys(JobStatus, 0)
    for row in rows:
        counts[JobStatus(row["status"])] += int(row["n"])
    return counts


async def _users(db: AsyncSession, daily: list[SystemDailyStatSchema]) -> SystemUsersSchema:
    raw = await crud.count_users_by_status(db)
    by_status = {status: raw.get(status.value, 0) for status in UserStatus}
    return SystemUsersSchema(
        by_status=by_status, total=sum(by_status.values()), new_total=sum(d.new_users for d in daily)
    )


async def _fetch_daily_sources(db: AsyncSession, start: date, end: date) -> _DailySources:
    # Nửa khoảng [start 00:00Z, end+1 00:00Z) để buổi/lượt lúc 23:59Z ngày cuối vẫn được tính.
    start_ts, end_ts = _utc_midnight(start), _utc_midnight(end + timedelta(days=1))
    return _DailySources(
        new_users=await crud.daily_new_users(db, start_ts, end_ts),
        sessions=await crud.daily_completed_sessions(db, start_ts, end_ts),
        pose_analyses=await crud.daily_pose_analyses(db, start_ts, end_ts),
        equipment_scans=await crud.daily_equipment_scans(db, start_ts, end_ts),
        video_jobs=await crud.daily_video_jobs_by_status(db, start_ts, end_ts),
    )


async def get_system_summary(db: AsyncSession, date_from: date | None, date_to: date | None) -> SystemSummaryResponse:
    """Tổng hợp số liệu toàn hệ thống trong khoảng ngày UTC; chỉ số đếm/tổng, không dữ liệu cá nhân."""
    generated_at = datetime.now(UTC).replace(microsecond=0)
    start, end = resolve_date_range(date_from, date_to, generated_at.date())
    sources = await _fetch_daily_sources(db, start, end)
    daily = _daily_stats(start, end, sources)
    return SystemSummaryResponse(
        start_date=start,
        end_date=end,
        generated_at=generated_at,
        users=await _users(db, daily),
        workouts=SystemWorkoutsSchema(
            completed_sessions_total=sum(d.completed_sessions for d in daily),
            total_volume_kg=_volume(sum(d.total_volume_kg for d in daily)),
        ),
        ai_usage=SystemAiUsageSchema(
            pose_analyses_total=sum(d.pose_analyses for d in daily),
            equipment_scans_total=sum(d.equipment_scans for d in daily),
            video_jobs_total=sum(d.video_jobs for d in daily),
            video_jobs_by_status=_video_jobs_by_status(sources.video_jobs),
        ),
        daily=daily,
    )

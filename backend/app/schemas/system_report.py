"""Schema Pydantic cho GET /reports/system-summary: thống kê toàn hệ thống cho admin (spec be-system-reports §2).

Chỉ chứa số đếm/tổng, không có dữ liệu cá nhân. Ngày tính theo UTC.
"""

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import JobStatus, UserStatus

_EXAMPLE: dict[str, Any] = {
    "start_date": "2001-03-01",
    "end_date": "2001-03-31",
    "timezone": "UTC",
    "generated_at": "2026-11-30T08:00:00Z",
    "users": {
        "by_status": {"pending_verification": 1, "active": 12, "locked": 1, "disabled": 1},
        "total": 15,
        "new_total": 2,
    },
    "workouts": {"completed_sessions_total": 2, "total_volume_kg": 1400.0},
    "ai_usage": {
        "pose_analyses_total": 1,
        "equipment_scans_total": 1,
        "video_jobs_total": 2,
        "video_jobs_by_status": {"queued": 1, "processing": 0, "completed": 0, "failed": 1, "cancelled": 0},
    },
    "daily": [
        {
            "date": "2001-03-01",
            "new_users": 0,
            "completed_sessions": 0,
            "total_volume_kg": 0.0,
            "pose_analyses": 0,
            "equipment_scans": 0,
            "video_jobs": 0,
        }
    ],
}


class SystemUsersSchema(BaseModel):
    """Số user: ảnh chụp hiện tại theo trạng thái và số user mới trong khoảng."""

    by_status: dict[UserStatus, int] = Field(
        ..., description="Ảnh chụp hiện tại (không lọc khoảng ngày), luôn đủ 4 trạng thái, user đã xoá mềm bị loại"
    )
    total: int = Field(..., ge=0, description="Tổng các giá trị `by_status`")
    new_total: int = Field(..., ge=0, description="Số user tạo trong khoảng ngày")


class SystemWorkoutsSchema(BaseModel):
    """Tổng buổi tập hoàn thành và khối lượng trong khoảng."""

    completed_sessions_total: int = Field(..., ge=0)
    total_volume_kg: float = Field(..., ge=0, description="kg, làm tròn 2 chữ số, không tính hiệp khởi động")


class SystemAiUsageSchema(BaseModel):
    """Lượt dùng AI trong khoảng."""

    pose_analyses_total: int = Field(..., ge=0, description="Phân tích tư thế realtime (`realtime_edge`)")
    equipment_scans_total: int = Field(..., ge=0)
    video_jobs_total: int = Field(..., ge=0)
    video_jobs_by_status: dict[JobStatus, int] = Field(
        ..., description="Trạng thái hiện tại của các job tạo trong khoảng, luôn đủ 5 trạng thái"
    )


class SystemDailyStatSchema(BaseModel):
    """Số liệu của một ngày UTC; ngày không có dữ liệu thì mọi số bằng 0."""

    date: date
    new_users: int = Field(..., ge=0)
    completed_sessions: int = Field(..., ge=0)
    total_volume_kg: float = Field(..., ge=0, description="kg, làm tròn 2 chữ số")
    pose_analyses: int = Field(..., ge=0)
    equipment_scans: int = Field(..., ge=0)
    video_jobs: int = Field(..., ge=0)


class SystemSummaryResponse(BaseModel):
    """Thống kê tổng hợp toàn hệ thống trong khoảng `start_date`–`end_date` (tính cả hai đầu, UTC)."""

    start_date: date = Field(..., description="Ngày đầu khoảng (bao gồm), UTC")
    end_date: date = Field(..., description="Ngày cuối khoảng (bao gồm), UTC")
    timezone: Literal["UTC"] = "UTC"
    generated_at: datetime = Field(..., description="Thời điểm tổng hợp, ISO-8601 UTC")
    users: SystemUsersSchema
    workouts: SystemWorkoutsSchema
    ai_usage: SystemAiUsageSchema
    daily: list[SystemDailyStatSchema] = Field(..., description="Mỗi ngày trong khoảng đúng một phần tử, tăng dần")

    model_config = ConfigDict(json_schema_extra={"example": _EXAMPLE})

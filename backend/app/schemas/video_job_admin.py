"""Schema Pydantic cho quản trị /ai/video-jobs (spec be-admin-ai-jobs §2.1a).

Response quản trị chỉ gồm 11 field trạng thái/vận hành; tuyệt đối không chứa media ID, URL hay
đường dẫn lưu trữ video để bảo vệ quyền riêng tư người dùng.
"""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.models.enums import JobStatus
from app.schemas.video_job import BIGINT_MAX, INT_MAX

VideoJobScope = Literal["own", "all"]

_SAMPLE_JOB_ID = "8f0c2a4e-6b1d-4c3a-9e57-2d4b6f8a1c03"
_SAMPLE_USER_ID = "5eed0000-0000-4000-8000-000000000003"


class VideoJobQueryParams(BaseModel):
    """Query param gom cho GET /ai/video-jobs (kiểm tra tương thích chéo trong service sau kiểm quyền)."""

    scope: VideoJobScope = Field(
        "own",
        description="Phạm vi: `own` (mặc định, cần `ai:use`) hoặc `all` (quản trị, cần `ai_job:read`)",
    )
    status: JobStatus | None = Field(None, description="Trạng thái job: queued|processing|completed|failed|cancelled")
    set_id: int | None = Field(None, gt=0, le=BIGINT_MAX, description="Hiệp tập (chỉ hợp lệ khi `scope=own`)")
    exercise_id: int | None = Field(None, gt=0, le=INT_MAX, description="Bài tập (chỉ hợp lệ khi `scope=own`)")
    created_from: AwareDatetime | None = Field(
        None,
        description="Mốc tạo bắt đầu ISO-8601 có múi giờ, tính cả mốc (chỉ hợp lệ khi `scope=all`)",
    )
    created_to: AwareDatetime | None = Field(
        None,
        description="Mốc tạo kết thúc ISO-8601 có múi giờ, không tính mốc (chỉ hợp lệ khi `scope=all`)",
    )
    limit: int = Field(20, ge=1, le=100, description="Số bản ghi mỗi trang (1–100)")
    cursor: str | None = Field(None, description="`next_cursor` của trang trước")


class AdminVideoJobFilter(BaseModel):
    """Bộ lọc truy vấn danh sách job quản trị (`scope=all`)."""

    status: JobStatus | None = None
    created_from: AwareDatetime | None = None
    created_to: AwareDatetime | None = None
    limit: int = 20
    cursor: str | None = None


class AdminVideoJobResponse(BaseModel):
    """Thông tin job video cho màn giám sát AI (đúng 11 key, không chứa dữ liệu video hay media)."""

    id: uuid.UUID
    user_id: uuid.UUID
    status: JobStatus
    attempt_count: int
    max_attempts: int
    error_message: str | None
    queued_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": _SAMPLE_JOB_ID,
                "user_id": _SAMPLE_USER_ID,
                "status": "failed",
                "attempt_count": 1,
                "max_attempts": 3,
                "error_message": "Không giải mã được video H.265",
                "queued_at": "2026-11-30T08:00:00Z",
                "started_at": "2026-11-30T08:00:05Z",
                "finished_at": "2026-11-30T08:00:42Z",
                "created_at": "2026-11-30T08:00:00Z",
                "updated_at": "2026-11-30T08:00:42Z",
            }
        },
    )

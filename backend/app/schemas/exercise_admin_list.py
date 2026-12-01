"""Schema danh sách bài tập theo trạng thái cho biên tập viên và quản trị viên (be-admin-exercises)."""

from datetime import datetime

from pydantic import ConfigDict, Field

from app.models.enums import ContentStatus
from app.schemas.catalog import ExerciseSearchQuery, ExerciseSummaryResponse


class ExerciseListQuery(ExerciseSearchQuery):
    """Query param của `GET /exercises`, bổ sung `status` cho người có quyền `exercise:update`."""

    status: ContentStatus | None = Field(
        None,
        description="Lọc bài theo trạng thái (`draft`|`published`|`archived`); cần quyền `exercise:update`",
    )


class ExerciseAdminSummaryResponse(ExerciseSummaryResponse):
    """Thẻ bài tập trong danh sách quản trị lọc theo trạng thái (`GET /exercises?status=...`)."""

    status: ContentStatus = Field(description="Trạng thái biên tập: draft, published hoặc archived")
    published_at: datetime | None = Field(description="Thời điểm xuất bản lần đầu (UTC ISO-8601); null nếu chưa")
    updated_at: datetime = Field(description="Thời điểm cập nhật gần nhất (UTC ISO-8601)")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": 10,
                "slug": "dumbbell-row",
                "name": "Chèo tạ đơn một tay",
                "name_en": "One-Arm Dumbbell Row",
                "category": "strength",
                "status": "published",
                "difficulty_code": "beginner",
                "difficulty_name": "Cơ bản",
                "difficulty_rank": 1,
                "thumbnail_media_id": "9ea73eb9-82e2-421b-866f-91f82ebffcbb",
                "published_at": "2026-11-30T10:00:00Z",
                "updated_at": "2026-11-30T10:00:00Z",
            }
        }
    )

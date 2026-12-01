"""Schema Pydantic cho quản trị giáo án mẫu (`/plan-templates`, module `be-admin-catalog-refs`).

Tách riêng khỏi `catalog_refs_admin.py` để giữ mỗi file ứng dụng ≤ 300 dòng (coding-standards §1).
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import PlanStatus
from app.schemas.catalog import DifficultySchema, PlanTemplateQuery, PlanTemplateSummaryResponse
from app.schemas.catalog_refs_admin import _SMALLINT_MAX, _validate_stripped_text
from app.schemas.workout_routine import WorkoutPlanDayResponse, WorkoutPlanDaySchema


class PlanTemplateListQuery(PlanTemplateQuery):
    """Query param của `GET /plan-templates`, bổ sung `status` cho người có quyền `plan_template:manage`."""

    status: PlanStatus | None = Field(
        None,
        description="Lọc theo trạng thái (`draft` | `active` | `archived`); yêu cầu quyền `plan_template:manage`",
    )


class PlanTemplateAdminSummaryResponse(PlanTemplateSummaryResponse):
    """Tóm tắt giáo án mẫu cho màn hình quản trị (bổ sung `status` và `updated_at` UTC)."""

    status: PlanStatus = Field(description="Trạng thái giáo án mẫu: draft | active | archived")
    updated_at: datetime = Field(description="Thời điểm cập nhật gần nhất (UTC ISO-8601)")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": "5eed1000-0000-4000-8000-000000000007",
                "name": "[TEST] Giáo án mẫu nháp",
                "description": "Đang soạn, KHÔNG hiển thị cho user.",
                "goal_type_id": 3,
                "difficulty": {"id": 1, "code": "beginner", "name": "Cơ bản", "rank": 1},
                "duration_weeks": 4,
                "day_count": 1,
                "status": "draft",
                "created_at": "2026-11-30T10:00:00Z",
                "updated_at": "2026-11-30T10:00:00Z",
            }
        }
    )


class PlanTemplateCreate(BaseModel):
    """Dữ liệu tạo giáo án mẫu hệ thống (`owner_user_id = NULL`, mặc định `status = draft`)."""

    name: str = Field(..., description="Tên giáo án mẫu (1–150 ký tự sau khi loại khoảng trắng thừa)")
    description: str | None = Field(None, description="Mô tả giáo án mẫu")
    goal_type_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID loại mục tiêu phù hợp")
    difficulty_level_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID độ khó phù hợp")
    duration_weeks: int | None = Field(None, ge=1, le=104, description="Thời lượng chu kỳ (1–104 tuần)")
    status: PlanStatus = Field(PlanStatus.DRAFT, description="Trạng thái ban đầu (mặc định `draft`)")
    days: list[WorkoutPlanDaySchema] = Field(
        ..., min_length=1, max_length=31, description="Danh sách buổi (1–31 ngày); `day_no` và `order_no` gán từ 1"
    )

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "name": "Giáo án mẫu 2 ngày",
                "description": "Kéo lưng và core cho người mới.",
                "goal_type_id": 2,
                "difficulty_level_id": 1,
                "duration_weeks": 6,
                "status": "draft",
                "days": [
                    {
                        "name": "Ngày 1 – Kéo lưng",
                        "notes": None,
                        "exercises": [
                            {
                                "exercise_id": 10,
                                "target_sets": 3,
                                "target_reps_min": 8,
                                "target_reps_max": 10,
                                "target_weight_kg": 15,
                                "target_rpe": 8,
                                "rest_seconds": 90,
                                "tempo_eccentric_s": 3,
                                "tempo_pause_bottom_s": 1,
                                "tempo_concentric_s": 1,
                                "tempo_pause_top_s": 0,
                            }
                        ],
                    }
                ],
            }
        },
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Loại khoảng trắng đầu cuối và đảm bảo tên dài 1–150 ký tự."""
        return _validate_stripped_text(value, label="Tên giáo án mẫu", max_len=150)


class PlanTemplateUpdate(BaseModel):
    """Dữ liệu cập nhật một phần giáo án mẫu; gửi `days` sẽ cập nhật tại chỗ theo `day_no` để giữ nguyên id buổi."""

    name: str | None = Field(None, description="Tên giáo án mẫu (1–150 ký tự sau khi loại khoảng trắng thừa)")
    description: str | None = Field(None, description="Mô tả giáo án mẫu; gửi null để xoá")
    goal_type_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID loại mục tiêu; gửi null để xoá")
    difficulty_level_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID độ khó; gửi null để xoá")
    duration_weeks: int | None = Field(None, ge=1, le=104, description="Thời lượng chu kỳ (1–104 tuần); gửi null để xoá")
    status: PlanStatus | None = Field(None, description="Trạng thái giáo án mẫu: draft | active | archived")
    days: list[WorkoutPlanDaySchema] | None = Field(
        None, min_length=1, max_length=31, description="Danh sách buổi (1–31 ngày); `day_no` và `order_no` gán từ 1"
    )

    model_config = ConfigDict(extra="forbid")

    @field_validator("name", "status", "days", mode="before")
    @classmethod
    def reject_explicit_null(cls, value: Any) -> Any:
        """Từ chối giá trị null với cột NOT NULL (`name`, `status`) và `days` khi có mặt trong body."""
        if value is None:
            raise ValueError("Trường này không được nhận giá trị null")
        return value

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        """Loại khoảng trắng đầu cuối và đảm bảo tên dài 1–150 ký tự khi có mặt."""
        return _validate_stripped_text(value, label="Tên giáo án mẫu", max_len=150) if value is not None else None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "PlanTemplateUpdate":
        """Từ chối body rỗng `{}` không chứa trường nào."""
        if not self.model_fields_set:
            raise ValueError("Cần gửi ít nhất một trường để cập nhật")
        return self


class PlanTemplateDetailResponse(BaseModel):
    """Chi tiết giáo án mẫu kèm đầy đủ các buổi (sắp `day_no`) và bài tập (sắp `order_no`)."""

    id: uuid.UUID
    name: str
    description: str | None
    goal_type_id: int | None
    difficulty: DifficultySchema | None
    duration_weeks: int | None
    status: PlanStatus
    days: list[WorkoutPlanDayResponse]
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": "5eed1000-0000-4000-8000-000000000002",
                "name": "Push / Pull / Legs",
                "description": "Chia nhóm cơ theo kiểu đẩy – kéo – chân, 3 hoặc 6 buổi/tuần, tập trung tăng cơ.",
                "goal_type_id": 2,
                "difficulty": {"id": 2, "code": "intermediate", "name": "Trung cấp", "rank": 2},
                "duration_weeks": 12,
                "status": "active",
                "days": [],
                "created_at": "2026-11-30T10:00:00Z",
                "updated_at": "2026-11-30T10:00:00Z",
            }
        }
    )

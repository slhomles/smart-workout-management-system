"""Schema Pydantic cho module biên tập bài tập (be-admin-exercises)."""

import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import ContentStatus, ExerciseCategory, ForceType, MechanicType
from app.schemas.catalog import ExerciseDetailResponse

# Giới hạn trên khớp kiểu smallint của PostgreSQL để trả 422 thay vì 500 khi tràn kiểu.
_SMALLINT_MAX = 32767
# Cùng mẫu với ràng buộc `ck_exercises_slug_format`; dùng fullmatch để tránh `$` khớp `\n`.
_SLUG_PATTERN = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


class ExerciseCreate(BaseModel):
    """Dữ liệu tạo bài tập mới ở trạng thái `draft`."""

    slug: str = Field(..., max_length=120, description="Định danh URL duy nhất dạng kebab-case")
    name: str = Field(..., description="Tên bài tập tiếng Việt (1–150 ký tự sau khi loại bỏ khoảng trắng thừa)")
    name_en: str | None = Field(None, max_length=150, description="Tên bài tập tiếng Anh")
    description: str | None = Field(None, description="Mô tả tổng quan bài tập")
    difficulty_level_id: int = Field(..., ge=1, le=_SMALLINT_MAX, description="ID mức độ khó")
    category: ExerciseCategory = Field(ExerciseCategory.STRENGTH, description="Phân loại bài tập")
    mechanic: MechanicType | None = Field(None, description="Kiểu cơ học: compound hoặc isolation")
    force_type: ForceType | None = Field(None, description="Kiểu lực: push, pull hoặc static")
    is_unilateral: bool = Field(False, description="Tập từng bên (một tay/một chân)")
    met_value: float | None = Field(None, ge=1.0, le=25.0, description="Chỉ số MET (1.0–25.0)")
    supports_ai_tracking: bool = Field(False, description="Có AI chấm tư thế/đếm rep cho bài này")

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "slug": "incline-dumbbell-press",
                "name": "Đẩy tạ đơn ghế dốc lên",
                "name_en": "Incline Dumbbell Press",
                "description": "Tác động phần ngực trên và vai trước.",
                "difficulty_level_id": 1,
                "category": "strength",
                "mechanic": "compound",
                "force_type": "push",
                "is_unilateral": False,
                "met_value": 5.0,
                "supports_ai_tracking": False,
            }
        },
    )

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str) -> str:
        """Kiểm tra định dạng slug khớp `ck_exercises_slug_format`."""
        if _SLUG_PATTERN.fullmatch(value) is None:
            raise ValueError("Slug chỉ được gồm chữ thường, số và dấu gạch ngang giữa các từ")
        return value

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Loại khoảng trắng đầu cuối và đảm bảo tên dài 1–150 ký tự."""
        stripped = value.strip()
        if not 1 <= len(stripped) <= 150:
            raise ValueError("Tên bài tập phải có từ 1 đến 150 ký tự")
        return stripped


class ExerciseAlternativeItem(BaseModel):
    """Bài tập thay thế do biên tập viên chọn cho màn hình quản trị."""

    exercise_id: int
    slug: str
    name: str
    note: str | None


class ExerciseAdminResponse(ExerciseDetailResponse):
    """Chi tiết bài tập đầy đủ dành cho biên tập viên và quản trị viên."""

    status: ContentStatus = Field(description="Trạng thái biên tập: draft, published hoặc archived")
    published_at: datetime | None = Field(description="Thời điểm xuất bản lần đầu (UTC ISO-8601); null nếu chưa")
    created_at: datetime = Field(description="Thời điểm tạo bản ghi (UTC ISO-8601)")
    updated_at: datetime = Field(description="Thời điểm cập nhật gần nhất (UTC ISO-8601)")
    alternatives: list[ExerciseAlternativeItem] = Field(description="Bài thay thế do biên tập viên chọn, sắp theo slug")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": 10,
                "slug": "dumbbell-row",
                "name": "Chèo tạ đơn một tay",
                "name_en": "One-Arm Dumbbell Row",
                "description": "Kéo tạ đơn về hông, tay và gối tựa ghế.",
                "category": "strength",
                "mechanic": "compound",
                "force_type": "pull",
                "is_unilateral": True,
                "met_value": 4.5,
                "supports_ai_tracking": True,
                "difficulty": {"id": 1, "code": "beginner", "name": "Cơ bản", "rank": 1},
                "muscles": [],
                "equipment": [],
                "instructions": [],
                "mistakes": [],
                "media": [],
                "status": "draft",
                "published_at": None,
                "created_at": "2026-11-30T10:00:00Z",
                "updated_at": "2026-11-30T10:00:00Z",
                "alternatives": [
                    {
                        "exercise_id": 23,
                        "slug": "barbell-row",
                        "name": "Chèo tạ đòn",
                        "note": "Thay bằng thanh đòn khi không có tạ đơn",
                    }
                ],
            }
        }
    )

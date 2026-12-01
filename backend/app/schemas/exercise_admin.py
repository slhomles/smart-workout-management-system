"""Schema Pydantic cho module biên tập bài tập (be-admin-exercises)."""

import re
from collections.abc import Callable
from datetime import datetime
from typing import Any, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import ContentStatus, ExerciseCategory, ForceType, JointType, MechanicType, MuscleRole
from app.schemas.catalog import ExerciseDetailResponse

# Giới hạn khớp kiểu smallint/integer của PostgreSQL để trả 422 thay vì 500 khi tràn kiểu.
_SMALLINT_MIN = -32768
_SMALLINT_MAX = 32767
_INTEGER_MAX = 2147483647
# Khớp `ck_exercises_slug_format` và `ck_exercise_mistakes_code_format`; fullmatch tránh `$` khớp `\n`.
_SLUG_PATTERN = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
_MISTAKE_CODE_PATTERN = re.compile(r"[A-Z][A-Z0-9_]*")
_ItemT = TypeVar("_ItemT")


def _validate_slug(value: str) -> str:
    if _SLUG_PATTERN.fullmatch(value) is None:
        raise ValueError("Slug chỉ được gồm chữ thường, số và dấu gạch ngang giữa các từ")
    return value


def _validate_bounded_text(value: str, *, label: str, max_len: int = 150) -> str:
    stripped = value.strip()
    if not 1 <= len(stripped) <= max_len:
        raise ValueError(f"{label} phải có từ 1 đến {max_len} ký tự")
    return stripped


def _ensure_unique(items: list[_ItemT], key_fn: Callable[[_ItemT], Any], message: str) -> list[_ItemT]:
    seen: set[Any] = set()
    for item in items:
        key = key_fn(item)
        if key in seen:
            raise ValueError(message)
        seen.add(key)
    return items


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
        return _validate_slug(value)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Loại khoảng trắng đầu cuối và đảm bảo tên dài 1–150 ký tự."""
        return _validate_bounded_text(value, label="Tên bài tập")


class ExerciseMuscleInput(BaseModel):
    """Một nhóm cơ tác động khi cập nhật danh sách nhóm cơ của bài tập."""

    muscle_group_id: int = Field(..., ge=1, le=_SMALLINT_MAX, description="ID nhóm cơ")
    role: MuscleRole = Field(..., description="Vai trò: primary, secondary hoặc stabilizer")
    activation_ratio: float = Field(..., gt=0, le=1.0, description="Tỷ lệ kích hoạt trong (0, 1]")

    model_config = ConfigDict(extra="forbid")


class ExerciseEquipmentInput(BaseModel):
    """Một thiết bị gắn với bài tập khi cập nhật danh sách thiết bị."""

    equipment_id: int = Field(..., ge=1, le=_INTEGER_MAX, description="ID thiết bị")
    is_optional: bool = Field(False, description="Thiết bị tuỳ chọn (không bắt buộc)")

    model_config = ConfigDict(extra="forbid")


class ExerciseMistakeInput(BaseModel):
    """Một lỗi sai thường gặp; khớp theo `code` để giữ nguyên `id` hiện có."""

    code: str = Field(..., max_length=60, description="Mã lỗi duy nhất toàn bảng dạng UPPER_SNAKE_CASE")
    title: str = Field(..., description="Tiêu đề lỗi (1–150 ký tự sau khi loại khoảng trắng thừa)")
    description: str | None = Field(None, description="Mô tả lỗi và hậu quả")
    correction_cue: str | None = Field(None, description="Gợi ý sửa lỗi")
    at_risk_joint: JointType | None = Field(None, description="Khớp có nguy cơ chấn thương")
    is_ai_detectable: bool = Field(False, description="AI có thể phát hiện lỗi tự động")
    display_order: int = Field(0, ge=_SMALLINT_MIN, le=_SMALLINT_MAX, description="Thứ tự hiển thị")

    model_config = ConfigDict(extra="forbid")

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str) -> str:
        """Kiểm tra định dạng mã lỗi khớp `ck_exercise_mistakes_code_format`."""
        if _MISTAKE_CODE_PATTERN.fullmatch(value) is None:
            raise ValueError("Mã lỗi phải bắt đầu bằng chữ in hoa và chỉ gồm chữ in hoa, số, dấu gạch dưới")
        return value

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        """Loại khoảng trắng đầu cuối và đảm bảo tiêu đề dài 1–150 ký tự."""
        return _validate_bounded_text(value, label="Tiêu đề lỗi")


class ExerciseAlternativeInput(BaseModel):
    """Một bài tập thay thế do biên tập viên chọn."""

    alternative_exercise_id: int = Field(..., ge=1, le=_INTEGER_MAX, description="ID bài tập thay thế")
    note: str | None = Field(None, max_length=255, description="Ghi chú lý do thay thế")

    model_config = ConfigDict(extra="forbid")


class ExerciseUpdate(BaseModel):
    """Dữ liệu cập nhật một phần bài tập và thay cả tập các bảng con có mặt trong body."""

    slug: str | None = Field(None, max_length=120, description="Định danh URL duy nhất dạng kebab-case")
    name: str | None = Field(None, description="Tên bài tập tiếng Việt (1–150 ký tự)")
    name_en: str | None = Field(None, max_length=150, description="Tên bài tập tiếng Anh; gửi null để xoá")
    description: str | None = Field(None, description="Mô tả tổng quan; gửi null để xoá")
    difficulty_level_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID mức độ khó")
    category: ExerciseCategory | None = Field(None, description="Phân loại bài tập")
    mechanic: MechanicType | None = Field(None, description="Kiểu cơ học; gửi null để xoá")
    force_type: ForceType | None = Field(None, description="Kiểu lực; gửi null để xoá")
    is_unilateral: bool | None = Field(None, description="Tập từng bên")
    met_value: float | None = Field(None, ge=1.0, le=25.0, description="Chỉ số MET (1.0–25.0); gửi null để xoá")
    supports_ai_tracking: bool | None = Field(None, description="Có AI chấm tư thế/đếm rep")
    muscles: list[ExerciseMuscleInput] | None = Field(None, description="Thay cả tập nhóm cơ; [] để xoá hết")
    equipment: list[ExerciseEquipmentInput] | None = Field(None, description="Thay cả tập thiết bị; [] để xoá hết")
    instructions: list[str] | None = Field(None, description="Thay cả tập bước hướng dẫn; [] để xoá hết")
    mistakes: list[ExerciseMistakeInput] | None = Field(None, description="Đồng bộ lỗi sai theo code; [] để xoá hết")
    alternatives: list[ExerciseAlternativeInput] | None = Field(None, description="Thay cả tập bài thay thế")

    model_config = ConfigDict(extra="forbid")

    @field_validator(
        "slug", "name", "difficulty_level_id", "category", "is_unilateral", "supports_ai_tracking",
        "muscles", "equipment", "instructions", "mistakes", "alternatives",
        mode="before",
    )
    @classmethod
    def reject_explicit_null(cls, value: Any) -> Any:
        """Từ chối giá trị null với cột NOT NULL và các danh sách con khi có mặt trong body."""
        if value is None:
            raise ValueError("Trường này không được nhận giá trị null")
        return value

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str | None) -> str | None:
        return _validate_slug(value) if value is not None else None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return _validate_bounded_text(value, label="Tên bài tập") if value is not None else None

    @field_validator("instructions")
    @classmethod
    def validate_instructions(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        cleaned = [step.strip() for step in value]
        if any(not step for step in cleaned):
            raise ValueError("Nội dung bước hướng dẫn không được để trống")
        return cleaned

    @field_validator("muscles")
    @classmethod
    def validate_unique_muscles(cls, value: list[ExerciseMuscleInput] | None) -> list[ExerciseMuscleInput] | None:
        return _ensure_unique(value, lambda i: i.muscle_group_id, "Không được trùng nhóm cơ") if value else value

    @field_validator("equipment")
    @classmethod
    def validate_unique_equipment(
        cls, value: list[ExerciseEquipmentInput] | None
    ) -> list[ExerciseEquipmentInput] | None:
        return _ensure_unique(value, lambda i: i.equipment_id, "Không được trùng thiết bị") if value else value

    @field_validator("mistakes")
    @classmethod
    def validate_unique_mistakes(cls, value: list[ExerciseMistakeInput] | None) -> list[ExerciseMistakeInput] | None:
        return _ensure_unique(value, lambda i: i.code, "Không được trùng mã lỗi") if value else value

    @field_validator("alternatives")
    @classmethod
    def validate_unique_alternatives(
        cls, value: list[ExerciseAlternativeInput] | None
    ) -> list[ExerciseAlternativeInput] | None:
        return _ensure_unique(
            value, lambda i: i.alternative_exercise_id, "Không được trùng bài thay thế"
        ) if value else value

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "ExerciseUpdate":
        """Từ chối body rỗng `{}` không chứa trường nào."""
        if not self.model_fields_set:
            raise ValueError("Cần gửi ít nhất một trường để cập nhật")
        return self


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

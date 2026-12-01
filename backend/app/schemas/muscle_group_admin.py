"""Schema Pydantic cho biên tập nhóm cơ (`/muscle-groups`, module `be-admin-catalog-refs`).

Tách riêng khỏi `catalog_refs_admin.py` để giữ mỗi file ứng dụng ≤ 300 dòng (coding-standards §1).
"""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.catalog import BodyRegionSchema
from app.schemas.catalog_refs_admin import _SMALLINT_MAX, _validate_code, _validate_stripped_text


class MuscleGroupCreate(BaseModel):
    """Dữ liệu tạo nhóm cơ mới (nút gốc gắn `body_region_id` hoặc nút con gắn `parent_id`)."""

    code: str = Field(..., min_length=1, max_length=50, description="Mã nhóm cơ duy nhất (lower_snake_case)")
    name: str = Field(..., description="Tên nhóm cơ tiếng Việt (1–100 ký tự sau khi loại khoảng trắng thừa)")
    name_en: str | None = Field(None, max_length=100, description="Tên nhóm cơ tiếng Anh/giải phẫu")
    parent_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID nhóm cơ cha; null nếu là nút gốc")
    body_region_id: int | None = Field(
        None, ge=1, le=_SMALLINT_MAX, description="ID vùng cơ thể; chỉ đặt ở nút gốc, null nếu là nút con"
    )
    heatmap_region_key: str | None = Field(
        None, description="Khoá vùng SVG Heatmap duy nhất (1–50 ký tự sau strip); null nếu không vẽ riêng"
    )
    base_recovery_hours: int = Field(48, ge=12, le=168, description="Số giờ phục hồi tham chiếu (12–168)")
    display_order: int = Field(0, ge=0, le=_SMALLINT_MAX, description="Thứ tự hiển thị (0–32767)")
    description: str | None = Field(None, description="Mô tả chức năng nhóm cơ")

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "code": "neck",
                "name": "Cổ",
                "name_en": "Neck",
                "parent_id": None,
                "body_region_id": 1,
                "heatmap_region_key": None,
                "base_recovery_hours": 36,
                "display_order": 10,
                "description": "Nhóm cơ vùng cổ.",
            }
        },
    )

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str) -> str:
        """Kiểm tra định dạng mã khớp `ck_muscle_groups_code_format`."""
        return _validate_code(value)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Loại khoảng trắng đầu cuối và đảm bảo tên dài 1–100 ký tự."""
        return _validate_stripped_text(value, label="Tên nhóm cơ", max_len=100)

    @field_validator("heatmap_region_key")
    @classmethod
    def validate_heatmap_region_key(cls, value: str | None) -> str | None:
        """Loại khoảng trắng đầu cuối và đảm bảo khoá heatmap dài 1–50 ký tự khi khác null."""
        if value is None:
            return None
        return _validate_stripped_text(value, label="Khoá vùng heatmap", max_len=50)

    @model_validator(mode="after")
    def validate_root_or_child(self) -> "MuscleGroupCreate":
        """Đảm bảo khớp `ck_muscle_groups_region_on_root`: đúng một trong hai `parent_id`/`body_region_id`."""
        if (self.parent_id is None) == (self.body_region_id is None):
            raise ValueError("Phải chỉ định đúng một trong hai: body_region_id (nút gốc) hoặc parent_id (nút con)")
        return self


class MuscleGroupUpdate(BaseModel):
    """Dữ liệu cập nhật một phần nhóm cơ; ràng buộc gốc/con và chống chu trình kiểm trên trạng thái sau gộp."""

    code: str | None = Field(None, min_length=1, max_length=50, description="Mã nhóm cơ duy nhất")
    name: str | None = Field(None, description="Tên nhóm cơ tiếng Việt (1–100 ký tự)")
    name_en: str | None = Field(None, max_length=100, description="Tên tiếng Anh; gửi null để xoá")
    parent_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID nhóm cơ cha; gửi null để thành gốc")
    body_region_id: int | None = Field(
        None, ge=1, le=_SMALLINT_MAX, description="ID vùng cơ thể; gửi null khi chuyển thành nút con"
    )
    heatmap_region_key: str | None = Field(None, description="Khoá vùng heatmap (1–50 ký tự); gửi null để xoá")
    base_recovery_hours: int | None = Field(None, ge=12, le=168, description="Số giờ phục hồi tham chiếu (12–168)")
    display_order: int | None = Field(None, ge=0, le=_SMALLINT_MAX, description="Thứ tự hiển thị (0–32767)")
    description: str | None = Field(None, description="Mô tả chức năng; gửi null để xoá")

    model_config = ConfigDict(extra="forbid")

    @field_validator("code", "name", "base_recovery_hours", "display_order", mode="before")
    @classmethod
    def reject_explicit_null(cls, value: Any) -> Any:
        """Từ chối giá trị null với các cột NOT NULL khi có mặt trong body."""
        if value is None:
            raise ValueError("Trường này không được nhận giá trị null")
        return value

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str | None) -> str | None:
        return _validate_code(value) if value is not None else None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return _validate_stripped_text(value, label="Tên nhóm cơ", max_len=100) if value is not None else None

    @field_validator("heatmap_region_key")
    @classmethod
    def validate_heatmap_region_key(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_stripped_text(value, label="Khoá vùng heatmap", max_len=50)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "MuscleGroupUpdate":
        """Từ chối body rỗng `{}` không chứa trường nào."""
        if not self.model_fields_set:
            raise ValueError("Cần gửi ít nhất một trường để cập nhật")
        return self


class MuscleGroupAdminResponse(BaseModel):
    """Chi tiết một nhóm cơ cho biên tập viên và quản trị viên (kèm `created_at`/`updated_at` UTC)."""

    id: int
    code: str
    name: str
    name_en: str | None
    parent_id: int | None
    body_region: BodyRegionSchema | None = Field(description="Chỉ có ở nút gốc; nút con là null")
    heatmap_region_key: str | None
    base_recovery_hours: int
    display_order: int
    description: str | None
    created_at: datetime = Field(description="Thời điểm tạo bản ghi (UTC ISO-8601)")
    updated_at: datetime = Field(description="Thời điểm cập nhật gần nhất (UTC ISO-8601)")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": 2,
                "code": "back",
                "name": "Lưng",
                "name_en": "Back",
                "parent_id": None,
                "body_region": {"id": 1, "code": "upper_body", "name": "Thân trên"},
                "heatmap_region_key": None,
                "base_recovery_hours": 48,
                "display_order": 2,
                "description": None,
                "created_at": "2026-11-30T10:00:00Z",
                "updated_at": "2026-11-30T10:00:00Z",
            }
        }
    )

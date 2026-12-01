"""Schema Pydantic cho module biên tập danh mục tham chiếu (be-admin-catalog-refs)."""

import re
import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.catalog import EquipmentQuery, EquipmentResponse

# Giới hạn khớp kiểu smallint của PostgreSQL để trả 422 thay vì 500 khi tràn kiểu.
_SMALLINT_MAX = 32767
# Khớp `ck_equipment_code_format` và `ck_muscle_groups_code_format`; fullmatch tránh `$` khớp `\n`.
_CODE_PATTERN = re.compile(r"[a-z][a-z0-9_]*")

AliasType = Literal["synonym", "ai_label"]


def _validate_code(value: str) -> str:
    if _CODE_PATTERN.fullmatch(value) is None:
        raise ValueError("Mã chỉ được bắt đầu bằng chữ thường và gồm chữ thường, số, dấu gạch dưới")
    return value


def _validate_stripped_text(value: str, *, label: str, max_len: int = 100) -> str:
    stripped = value.strip()
    if not 1 <= len(stripped) <= max_len:
        raise ValueError(f"{label} phải có từ 1 đến {max_len} ký tự")
    return stripped


# --- Thiết bị ---
class EquipmentAliasInput(BaseModel):
    """Một tên gọi khác của thiết bị: từ đồng nghĩa (`synonym`) hoặc nhãn lớp AI (`ai_label`)."""

    alias: str = Field(..., description="Tên gọi khác (chuẩn hoá chữ thường, 1–100 ký tự)")
    alias_type: AliasType = Field(..., description="Loại alias: synonym hoặc ai_label")

    model_config = ConfigDict(extra="forbid")

    @field_validator("alias")
    @classmethod
    def validate_alias(cls, value: str) -> str:
        """Chuẩn hoá `strip().lower()` khớp `ck_equipment_aliases_lowercase` và kiểm tra độ dài 1–100."""
        normalized = value.strip().lower()
        if not 1 <= len(normalized) <= 100:
            raise ValueError("Alias phải có từ 1 đến 100 ký tự sau khi chuẩn hoá")
        return normalized


def _ensure_unique_aliases(items: list[EquipmentAliasInput]) -> list[EquipmentAliasInput]:
    seen: set[tuple[AliasType, str]] = set()
    for item in items:
        key = (item.alias_type, item.alias)
        if key in seen:
            raise ValueError("Không được trùng cặp (alias_type, alias) trong cùng yêu cầu")
        seen.add(key)
    return items


class EquipmentAliasResponse(BaseModel):
    """Alias đã lưu trong `catalog.equipment_aliases`."""

    id: int
    alias: str
    alias_type: AliasType


class EquipmentCreate(BaseModel):
    """Dữ liệu tạo thiết bị mới kèm danh sách alias tuỳ chọn."""

    code: str = Field(..., min_length=1, max_length=50, description="Mã thiết bị duy nhất (lower_snake_case)")
    name: str = Field(..., description="Tên thiết bị tiếng Việt (1–100 ký tự sau khi loại khoảng trắng thừa)")
    name_en: str | None = Field(None, max_length=100, description="Tên thiết bị tiếng Anh")
    category_id: int = Field(..., ge=1, le=_SMALLINT_MAX, description="ID nhóm thiết bị")
    description: str | None = Field(None, description="Mô tả công dụng thiết bị")
    image_media_id: uuid.UUID | None = Field(None, description="UUID ảnh minh hoạ (trạng thái available)")
    aliases: list[EquipmentAliasInput] = Field(
        default_factory=list, description="Danh sách từ đồng nghĩa và nhãn AI"
    )

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "code": "belt_squat",
                "name": "Máy Squat Đai",
                "name_en": "Belt Squat",
                "category_id": 2,
                "description": "Tập chân giảm tải lưng dưới.",
                "image_media_id": None,
                "aliases": [
                    {"alias": "máy squat đai", "alias_type": "synonym"},
                    {"alias": "belt_squat_machine", "alias_type": "ai_label"},
                ],
            }
        },
    )

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str) -> str:
        """Kiểm tra định dạng mã khớp `ck_equipment_code_format`."""
        return _validate_code(value)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Loại khoảng trắng đầu cuối và đảm bảo tên dài 1–100 ký tự."""
        return _validate_stripped_text(value, label="Tên thiết bị", max_len=100)

    @field_validator("aliases")
    @classmethod
    def validate_unique_aliases(cls, value: list[EquipmentAliasInput]) -> list[EquipmentAliasInput]:
        """Chặn trùng cặp `(alias_type, alias)` sau chuẩn hoá trong cùng request."""
        return _ensure_unique_aliases(value)


class EquipmentUpdate(BaseModel):
    """Dữ liệu cập nhật một phần thiết bị; nếu gửi `aliases` sẽ thay toàn bộ danh sách alias."""

    code: str | None = Field(None, min_length=1, max_length=50, description="Mã thiết bị duy nhất")
    name: str | None = Field(None, description="Tên thiết bị tiếng Việt (1–100 ký tự)")
    name_en: str | None = Field(None, max_length=100, description="Tên thiết bị tiếng Anh; gửi null để xoá")
    category_id: int | None = Field(None, ge=1, le=_SMALLINT_MAX, description="ID nhóm thiết bị")
    description: str | None = Field(None, description="Mô tả công dụng; gửi null để xoá")
    image_media_id: uuid.UUID | None = Field(None, description="UUID ảnh minh hoạ; gửi null để xoá")
    aliases: list[EquipmentAliasInput] | None = Field(None, description="Thay cả tập alias; [] để xoá hết")

    model_config = ConfigDict(extra="forbid")

    @field_validator("code", "name", "category_id", "aliases", mode="before")
    @classmethod
    def reject_explicit_null(cls, value: Any) -> Any:
        """Từ chối giá trị null với cột NOT NULL và `aliases` khi có mặt trong body."""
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
        return _validate_stripped_text(value, label="Tên thiết bị", max_len=100) if value is not None else None

    @field_validator("aliases")
    @classmethod
    def validate_unique_aliases(cls, value: list[EquipmentAliasInput] | None) -> list[EquipmentAliasInput] | None:
        return _ensure_unique_aliases(value) if value is not None else None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "EquipmentUpdate":
        """Từ chối body rỗng `{}` không chứa trường nào."""
        if not self.model_fields_set:
            raise ValueError("Cần gửi ít nhất một trường để cập nhật")
        return self


class EquipmentListQuery(EquipmentQuery):
    """Query param của `GET /equipment`, bổ sung `include_aliases` cho người có quyền `equipment:manage`."""

    include_aliases: bool = Field(
        False,
        description="Kèm đủ `aliases` (`synonym` và `ai_label`) và dấu thời gian; yêu cầu quyền `equipment:manage`",
    )


class EquipmentAdminResponse(EquipmentResponse):
    """Chi tiết thiết bị cho biên tập viên và quản trị viên (gồm đủ `aliases` và dấu thời gian UTC)."""

    aliases: list[EquipmentAliasResponse] = Field(
        description="Toàn bộ alias (synonym và ai_label), sắp theo alias_type, alias"
    )
    created_at: datetime = Field(description="Thời điểm tạo bản ghi (UTC ISO-8601)")
    updated_at: datetime = Field(description="Thời điểm cập nhật gần nhất (UTC ISO-8601)")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": 9,
                "code": "cable_crossover",
                "name": "Máy kéo cáp đôi",
                "name_en": "Cable Crossover Machine",
                "description": "Hai tháp cáp điều chỉnh độ cao, tập ép ngực, kéo cáp, face pull...",
                "category": {"id": 3, "code": "cable", "name": "Hệ thống cáp"},
                "image_media_id": None,
                "synonyms": ["máy cáp", "tạ cáp"],
                "aliases": [
                    {"id": 14, "alias": "máy cáp", "alias_type": "synonym"},
                    {"id": 15, "alias": "tạ cáp", "alias_type": "synonym"},
                    {"id": 13, "alias": "cable_crossover_machine", "alias_type": "ai_label"},
                ],
                "created_at": "2026-11-30T10:00:00Z",
                "updated_at": "2026-11-30T10:00:00Z",
            }
        }
    )

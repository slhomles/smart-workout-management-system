"""Schema Pydantic cho /users (quản trị người dùng, doc 04 §4.10; spec auth-users quyết định 8)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    DevicePlatform,
    LoginFailureReason,
    RoleCode,
    UnitSystem,
    UserStatus,
)
from app.schemas.auth import DisplayName


class UserListQuery(BaseModel):
    """Query param của `GET /users`: tìm kiếm `q`, lọc `role`/`status` và phân trang cursor."""

    q: str | None = Field(
        None,
        max_length=100,
        description=(
            "Từ khoá tìm theo email hoặc tên hiển thị (không dấu, không phân biệt hoa thường); "
            "rỗng sau khi bỏ khoảng trắng = không lọc"
        ),
    )
    role: RoleCode | None = Field(
        None,
        description="Lọc theo vai trò còn hiệu lực (`admin`, `content_editor`, `user`)",
    )
    status: UserStatus | None = Field(
        None, description="Lọc theo trạng thái tài khoản"
    )
    limit: int = Field(20, ge=1, le=100, description="Số phần tử mỗi trang (1–100)")
    cursor: str | None = Field(None, description="`next_cursor` của trang trước")

    @field_validator("q")
    @classmethod
    def _strip_q(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UpdateUserRolesRequest(BaseModel):
    """
    Body `PUT /users/{user_id}/roles`: tập role mới thay thế toàn bộ tập cũ (doc 04 §4.10).
    Không rỗng, bắt buộc có `user`, mã trùng được bỏ (giữ thứ tự xuất hiện đầu tiên).
    """

    roles: list[RoleCode] = Field(
        ...,
        min_length=1,
        description="Mã role (`user`, `content_editor`, `admin`); bắt buộc có `user`",
    )

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"example": {"roles": ["user", "content_editor"]}},
    )

    @field_validator("roles")
    @classmethod
    def _require_user_role(cls, roles: list[RoleCode]) -> list[RoleCode]:
        # field_validator (không phải model_validator) để lỗi gắn `field="roles"`.
        if RoleCode.USER not in roles:
            raise ValueError("Tập role phải luôn có `user`")
        return list(dict.fromkeys(roles))


class UpdateUserAdminRequest(BaseModel):
    """
    Body `PATCH /users/{user_id}` (spec be-admin-users §2.1b): sửa hồ sơ hiển thị và/hoặc
    chuyển trạng thái `active` ↔ `disabled`. Bắt buộc gửi ít nhất 1 field; không nhận field lạ.
    """

    display_name: DisplayName | None = Field(
        None,
        description="1–50 ký tự, không rỗng sau khi bỏ khoảng trắng hai đầu; không nhận null",
    )
    full_name: str | None = Field(
        None,
        max_length=100,
        description="Tối đa 100 ký tự; gửi null để xoá họ tên",
    )
    status: Literal[UserStatus.ACTIVE, UserStatus.DISABLED] | None = Field(
        None,
        description="Trạng thái đích (`active` hoặc `disabled`); không nhận null",
    )

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "display_name": "Mai Mới",
                "full_name": "Đỗ Mai Mới",
                "status": "active",
            }
        },
    )

    @field_validator("display_name", "status", mode="before")
    @classmethod
    def _reject_null(cls, value: object) -> object:
        # Chỉ chạy khi field xuất hiện trong body (Pydantic không validate giá trị mặc định).
        if value is None:
            raise ValueError("Giá trị không được là null")
        return value

    @model_validator(mode="after")
    def _require_non_empty(self) -> "UpdateUserAdminRequest":
        if not self.model_fields_set:
            raise ValueError("Phải gửi ít nhất một trường cần cập nhật")
        return self


class UserAdminOut(BaseModel):
    """
    Người dùng nhìn từ phía quản trị: tài khoản (`auth.users`) + hồ sơ (`auth.user_profiles`) + role còn hiệu lực.
    Field hồ sơ là null nếu user chưa có `user_profiles`. Không trả `password_hash`, `phone_number`.
    """

    id: uuid.UUID
    email: str
    status: UserStatus
    email_verified_at: datetime | None
    locked_until: datetime | None
    display_name: str | None
    full_name: str | None
    locale: str | None
    timezone: str | None
    unit_system: UnitSystem | None
    roles: list[str] = Field(
        ..., description="Mã role còn hiệu lực (bỏ role hết hạn), sắp xếp tăng dần"
    )
    created_at: datetime

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": "5eed0000-0000-4000-8000-000000000003",
                "email": "demo@smartworkout.local",
                "status": "active",
                "email_verified_at": "2026-09-28T08:40:00Z",
                "locked_until": None,
                "display_name": "An",
                "full_name": "Nguyễn Văn An",
                "locale": "vi-VN",
                "timezone": "Asia/Ho_Chi_Minh",
                "unit_system": "metric",
                "roles": ["user"],
                "created_at": "2026-09-28T08:30:00Z",
            }
        }
    )


class UserDeviceAdminOut(BaseModel):
    """
    Thiết bị của người dùng nhìn từ phía quản trị (`GET /users/{user_id}/devices`, spec be-admin-users §2.1d).
    Không trả `push_token` hay `push_token_updated_at`.
    """

    id: uuid.UUID
    platform: DevicePlatform
    device_name: str | None
    os_version: str | None
    app_version: str | None
    last_seen_at: datetime
    revoked_at: datetime | None
    created_at: datetime

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": "5eed3000-0000-4000-8000-000000000004",
                "platform": "ios",
                "device_name": "iPhone 15 Pro",
                "os_version": "18.0",
                "app_version": "1.0.0",
                "last_seen_at": "2026-11-30T08:00:00Z",
                "revoked_at": None,
                "created_at": "2026-08-01T08:00:00Z",
            }
        },
    )


class LoginAttemptOut(BaseModel):
    """
    Lịch sử thử đăng nhập của người dùng (`GET /users/{user_id}/login-attempts`, spec be-admin-users §2.1f).
    `id` là số nguyên (`bigint` theo DB); `is_succeeded` ánh xạ từ cột `succeeded`.
    """

    id: int
    email_attempted: str
    ip_address: str | None
    user_agent: str | None
    is_succeeded: bool
    failure_reason: LoginFailureReason | None
    attempted_at: datetime

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": 1024,
                "email_attempted": "power@smartworkout.local",
                "ip_address": "27.72.88.10",
                "user_agent": "SmartWorkout/1.0 (ios)",
                "is_succeeded": True,
                "failure_reason": None,
                "attempted_at": "2026-11-30T07:00:00Z",
            }
        }
    )

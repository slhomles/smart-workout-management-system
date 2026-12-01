"""Truy vấn quản trị người dùng mở rộng cho `/users` (spec docs/features/be-admin-users.md)."""

import uuid
from datetime import datetime

from sqlalchemy import exists, func, literal, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.crud.auth import is_role_active
from app.models.auth import (
    LoginAttempt,
    RefreshToken,
    Role,
    User,
    UserDevice,
    UserRole,
)
from app.models.enums import RoleCode, TokenRevokeReason, UserStatus


async def has_other_active_status_admin(db: AsyncSession, user_id: uuid.UUID) -> bool:
    """TRUE nếu còn user khác (`deleted_at IS NULL`, `status='active'`) giữ role `admin` còn hiệu lực."""
    found = await db.scalar(
        select(
            exists().where(
                UserRole.role_id == Role.id,
                Role.code == RoleCode.ADMIN.value,
                UserRole.user_id == User.id,
                UserRole.user_id != user_id,
                User.deleted_at.is_(None),
                User.status == UserStatus.ACTIVE,
                is_role_active(),
            )
        )
    )
    return bool(found)


async def soft_delete_user(db: AsyncSession, user: User) -> None:
    """Đánh dấu xoá mềm user (`deleted_at = now()`) và flush."""
    await db.execute(
        update(User).where(User.id == user.id).values(deleted_at=func.now())
    )
    await db.flush()


async def list_user_devices(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    after: tuple[datetime, uuid.UUID] | None,
    limit: int,
) -> list[UserDevice]:
    """Thiết bị của user (kể cả đã thu hồi), sắp `(last_seen_at DESC, id DESC)`, sau vị trí keyset `after`."""
    stmt = select(UserDevice).where(UserDevice.user_id == user_id)
    if after is not None:
        stmt = stmt.where(
            tuple_(UserDevice.last_seen_at, UserDevice.id)
            < tuple_(literal(after[0]), literal(after[1]))
        )
    stmt = stmt.order_by(UserDevice.last_seen_at.desc(), UserDevice.id.desc()).limit(limit)
    return list(await db.scalars(stmt))


async def get_user_device_for_update(
    db: AsyncSession, user_id: uuid.UUID, device_id: uuid.UUID
) -> UserDevice | None:
    """Khoá dòng thiết bị thuộc `user_id` (kể cả đã thu hồi) để kiểm tra và thu hồi an toàn."""
    return await db.scalar(
        select(UserDevice)
        .where(UserDevice.id == device_id, UserDevice.user_id == user_id)
        .with_for_update()
    )


async def revoke_device(db: AsyncSession, device: UserDevice) -> None:
    """
    Thu hồi thiết bị: đặt `revoked_at = now()` và xoá đồng thời `push_token`,
    `push_token_updated_at` (bắt buộc theo `ck_user_devices_push_token`).
    """
    await db.execute(
        update(UserDevice)
        .where(UserDevice.id == device.id)
        .values(revoked_at=func.now(), push_token=None, push_token_updated_at=None)
    )
    await db.flush()


async def revoke_device_tokens(
    db: AsyncSession, device_id: uuid.UUID, reason: TokenRevokeReason
) -> int:
    """
    Thu hồi mọi refresh token chưa thu hồi của `device_id`; gán `revoked_at` và
    `revoke_reason` cùng lúc (`ck_refresh_tokens_revoke`), trả số token bị thu hồi.
    """
    result = await db.execute(
        update(RefreshToken)
        .where(RefreshToken.device_id == device_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=func.now(), revoke_reason=reason)
    )
    return result.rowcount


async def list_login_attempts(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    after: tuple[datetime, int] | None,
    limit: int,
) -> list[LoginAttempt]:
    """Lịch sử đăng nhập của user, sắp `(attempted_at DESC, id DESC)`, sau vị trí keyset `after`."""
    stmt = select(LoginAttempt).where(LoginAttempt.user_id == user_id)
    if after is not None:
        stmt = stmt.where(
            tuple_(LoginAttempt.attempted_at, LoginAttempt.id)
            < tuple_(literal(after[0]), literal(after[1]))
        )
    stmt = stmt.order_by(
        LoginAttempt.attempted_at.desc(), LoginAttempt.id.desc()
    ).limit(limit)
    return list(await db.scalars(stmt))

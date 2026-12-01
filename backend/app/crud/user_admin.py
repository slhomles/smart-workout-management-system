"""Truy vấn quản trị người dùng mở rộng cho `/users` (spec docs/features/be-admin-users.md)."""

import uuid

from sqlalchemy import exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.crud.auth import is_role_active
from app.models.auth import Role, User, UserRole
from app.models.enums import RoleCode, UserStatus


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

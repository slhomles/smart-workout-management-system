"""Truy vấn quản trị người dùng mở rộng cho `/users` (spec docs/features/be-admin-users.md)."""

import uuid

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import Role, User, UserRole
from app.models.enums import RoleCode, UserStatus


def _is_role_active():
    # Role còn hiệu lực: vô thời hạn hoặc chưa tới hạn (doc 04 §2.1); so với now() của DB.
    return or_(UserRole.expires_at.is_(None), UserRole.expires_at > func.now())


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
                _is_role_active(),
            )
        )
    )
    return bool(found)

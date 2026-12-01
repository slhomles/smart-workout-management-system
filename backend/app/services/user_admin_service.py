"""Nghiệp vụ quản trị người dùng mở rộng `/users` (spec docs/features/be-admin-users.md)."""

import logging
import uuid
from typing import Any, NamedTuple

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.exceptions import ConflictError, NotFoundError
from app.crud import auth as auth_crud
from app.crud import user_admin as admin_crud
from app.models.auth import User, UserProfile
from app.models.enums import RoleCode, TokenRevokeReason, UserStatus
from app.schemas.user import UpdateUserAdminRequest, UserAdminOut
from app.services import audit_service, permission_service
from app.services.user_service import to_admin_out

logger = logging.getLogger("app.users")

_PROFILE_FIELDS = frozenset({"display_name", "full_name"})
# Chỉ chuyển active ↔ disabled trên tài khoản đang active/disabled (spec §6 quyết định 8).
_STATUS_MANAGEABLE = frozenset({UserStatus.ACTIVE, UserStatus.DISABLED})


class AdminContext(NamedTuple):
    """Ngữ cảnh thao tác quản trị (actor thực hiện + HTTP request để ghi audit)."""

    actor_id: uuid.UUID
    request: Request | None = None


class AuditEntry(NamedTuple):
    """Thông tin một dòng audit thao tác quản trị lên `resource_type='user'`."""

    action: str
    user_id: uuid.UUID
    changes: dict[str, Any]


async def get_user_row(
    db: AsyncSession, user_id: uuid.UUID
) -> tuple[User, UserProfile | None]:
    """Lấy user chưa xoá mềm kèm hồ sơ; không có hoặc đã xoá mềm → 404 `user_not_found`."""
    row = await auth_crud.get_user_with_profile(db, user_id)
    if row is None:
        raise NotFoundError("user_not_found", "Người dùng không tồn tại")
    return row


async def _ensure_not_self_or_last_admin(
    db: AsyncSession, user_id: uuid.UUID, actor_id: uuid.UUID, *, verb: str
) -> list[str]:
    if user_id == actor_id:
        raise ConflictError("conflict", f"Không thể tự {verb} tài khoản của chính mình")
    roles = await permission_service.get_role_codes(db, user_id)
    if RoleCode.ADMIN.value in roles and not await admin_crud.has_other_active_status_admin(
        db, user_id
    ):
        raise ConflictError(
            "conflict", f"Không thể {verb} quản trị viên hoạt động cuối cùng"
        )
    return roles


async def _ensure_status_change_allowed(
    db: AsyncSession,
    user: User,
    target_status: UserStatus,
    actor_id: uuid.UUID,
) -> list[str] | None:
    if user.status not in _STATUS_MANAGEABLE:
        raise ConflictError(
            "conflict",
            "Chỉ bật hoặc vô hiệu hoá được tài khoản đang hoạt động hoặc đang bị vô hiệu hoá",
        )
    if target_status == UserStatus.DISABLED:
        return await _ensure_not_self_or_last_admin(
            db, user.id, actor_id, verb="vô hiệu hoá"
        )
    return None


def _build_update_changes(
    user: User, profile: UserProfile | None, body: UpdateUserAdminRequest
) -> dict[str, dict[str, Any]]:
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    fields = body.model_fields_set
    if body.status is not None:
        before["status"] = user.status.value
        after["status"] = body.status.value
    if profile is not None and "display_name" in fields:
        before["display_name"] = profile.display_name
        after["display_name"] = body.display_name
    if profile is not None and "full_name" in fields:
        before["full_name"] = profile.full_name
        after["full_name"] = body.full_name
    return {"before": before, "after": after}


async def _apply_status(
    db: AsyncSession, user: User, target_status: UserStatus
) -> None:
    if target_status == UserStatus.DISABLED:
        await auth_crud.set_user_status(db, user, UserStatus.DISABLED)
        await auth_crud.revoke_user_tokens(db, user.id, TokenRevokeReason.ADMIN_REVOKED)
    else:
        await auth_crud.set_user_status(
            db, user, UserStatus.ACTIVE, clear_locked_until=True
        )


async def _apply_profile(
    db: AsyncSession, profile: UserProfile, body: UpdateUserAdminRequest
) -> None:
    if "display_name" in body.model_fields_set and body.display_name is not None:
        profile.display_name = body.display_name
    if "full_name" in body.model_fields_set:
        profile.full_name = body.full_name
    await db.flush()


async def _apply_user_updates(
    db: AsyncSession,
    user: User,
    profile: UserProfile | None,
    body: UpdateUserAdminRequest,
) -> None:
    if body.status is not None:
        await _apply_status(db, user, body.status)
    if profile is not None and (body.model_fields_set & _PROFILE_FIELDS):
        await _apply_profile(db, profile, body)


async def record_and_commit(
    db: AsyncSession, entry: AuditEntry, ctx: AdminContext
) -> None:
    """Ghi một dòng audit vào `auth.audit_logs` rồi commit trong cùng transaction."""
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action=entry.action,
        resource_type="user",
        resource_id=str(entry.user_id),
        changes=entry.changes,
        request=ctx.request,
    )
    await db.commit()


async def update_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    body: UpdateUserAdminRequest,
    ctx: AdminContext,
) -> UserAdminOut:
    """
    Cập nhật hồ sơ hiển thị và/hoặc trạng thái `active` ↔ `disabled` (`PATCH /users/{user_id}`).
    Kiểm tra mọi điều kiện lỗi trước khi ghi; ghi audit `user.update` cùng transaction;
    xoá cache quyền `perm:{user_id}` sau commit khi request có `status`.
    """
    user, profile = await get_user_row(db, user_id)
    if (body.model_fields_set & _PROFILE_FIELDS) and profile is None:
        raise NotFoundError("user_not_found", "Người dùng không tồn tại")

    roles = (
        await _ensure_status_change_allowed(db, user, body.status, ctx.actor_id)
        if body.status is not None
        else None
    )
    changes = _build_update_changes(user, profile, body)
    await _apply_user_updates(db, user, profile, body)

    active_roles = (
        roles if roles is not None else await permission_service.get_role_codes(db, user_id)
    )
    result = to_admin_out(user, profile, active_roles)
    await record_and_commit(db, AuditEntry("user.update", user_id, changes), ctx)
    if body.status is not None:
        await permission_service.invalidate_permissions(user_id)
    logger.info(
        "admin_action action=update actor_id=%s target_id=%s fields=%s",
        ctx.actor_id,
        user_id,
        ",".join(sorted(body.model_fields_set)),
    )
    return result


async def delete_user(
    db: AsyncSession, user_id: uuid.UUID, ctx: AdminContext
) -> None:
    """
    Xoá mềm tài khoản người dùng (`DELETE /users/{user_id}`): đặt `deleted_at = now()`,
    thu hồi mọi refresh token (`admin_revoked`), ghi audit `user.delete` cùng transaction,
    rồi xoá cache quyền `perm:{user_id}` sau commit.
    """
    user, _ = await get_user_row(db, user_id)
    await _ensure_not_self_or_last_admin(db, user.id, ctx.actor_id, verb="xoá")
    status_val = user.status.value
    changes: dict[str, Any] = {
        "before": {"status": status_val, "is_deleted": False},
        "after": {"status": status_val, "is_deleted": True},
    }
    await admin_crud.soft_delete_user(db, user)
    await auth_crud.revoke_user_tokens(db, user.id, TokenRevokeReason.ADMIN_REVOKED)
    await record_and_commit(db, AuditEntry("user.delete", user_id, changes), ctx)
    await permission_service.invalidate_permissions(user_id)
    logger.info(
        "admin_action action=delete actor_id=%s target_id=%s",
        ctx.actor_id,
        user_id,
    )

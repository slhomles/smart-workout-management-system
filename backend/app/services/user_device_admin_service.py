"""Nghiệp vụ quản trị thiết bị người dùng cho `/users/{user_id}/devices` (spec be-admin-users §2.1d, e)."""

import logging
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.crud import user_admin as admin_crud
from app.models.enums import TokenRevokeReason
from app.schemas.base import Page, build_page, decode_keyset_cursor
from app.schemas.user import UserDeviceAdminOut
from app.services.user_admin_service import (
    AdminContext,
    AuditEntry,
    get_user_row,
    record_and_commit,
)

logger = logging.getLogger("app.users")


async def list_user_devices(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    limit: int = 20,
    cursor: str | None = None,
) -> Page[UserDeviceAdminOut]:
    """
    Danh sách thiết bị của user (kể cả đã thu hồi), sắp `(last_seen_at DESC, id DESC)`,
    phân trang keyset cursor (`limit + 1`, không `COUNT(*)`).
    User không tồn tại hoặc đã xoá mềm → 404 `user_not_found`; cursor hỏng → 422 `validation_error`.
    """
    await get_user_row(db, user_id)
    after = decode_keyset_cursor(cursor, "last_seen_at")
    rows = await admin_crud.list_user_devices(db, user_id, after=after, limit=limit + 1)
    return build_page(
        rows,
        limit,
        to_item=UserDeviceAdminOut.model_validate,
        cursor_of=lambda device: {
            "last_seen_at": device.last_seen_at.isoformat(),
            "id": str(device.id),
        },
    )


async def revoke_user_device(
    db: AsyncSession,
    user_id: uuid.UUID,
    device_id: uuid.UUID,
    ctx: AdminContext,
) -> None:
    """
    Thu hồi một thiết bị của user (`DELETE /users/{user_id}/devices/{device_id}`):
    xoá `push_token` + `push_token_updated_at`, đặt `revoked_at = now()`, thu hồi refresh token
    của thiết bị đó (`device_revoked`) và ghi audit `user.device_revoke` trong cùng transaction.
    """
    await get_user_row(db, user_id)
    device = await admin_crud.get_user_device_for_update(db, user_id, device_id)
    if device is None:
        raise NotFoundError("not_found", "Thiết bị không tồn tại")
    if device.revoked_at is not None:
        raise ConflictError("conflict", "Thiết bị đã bị thu hồi trước đó")

    # Chụp thông tin nghiệp vụ trước khi sửa; tuyệt đối không ghi push_token hay refresh token.
    changes: dict[str, Any] = {
        "device_id": str(device.id),
        "platform": device.platform.value,
        "device_name": device.device_name,
        "before": {"is_revoked": False},
        "after": {"is_revoked": True},
    }
    await admin_crud.revoke_device(db, device)
    await admin_crud.revoke_device_tokens(
        db, device.id, TokenRevokeReason.DEVICE_REVOKED
    )
    await record_and_commit(db, AuditEntry("user.device_revoke", user_id, changes), ctx)
    logger.info(
        "admin_action action=device_revoke actor_id=%s target_id=%s device_id=%s",
        ctx.actor_id,
        user_id,
        device_id,
    )

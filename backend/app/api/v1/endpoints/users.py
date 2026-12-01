"""Endpoint /users: quản trị người dùng (doc 04 §4.10). Chỉ nhận request, gọi service, trả kết quả."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.users_responses import (
    DELETE_USER_RESPONSES,
    GET_USER_RESPONSES,
    LIST_LOGIN_ATTEMPTS_RESPONSES,
    LIST_USER_DEVICES_RESPONSES,
    LIST_USERS_RESPONSES,
    LOCK_USER_RESPONSES,
    REPLACE_ROLES_RESPONSES,
    REVOKE_USER_DEVICE_RESPONSES,
    UPDATE_USER_RESPONSES,
)
from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import Page
from app.schemas.user import (
    LoginAttemptOut,
    UpdateUserAdminRequest,
    UpdateUserRolesRequest,
    UserAdminOut,
    UserDeviceAdminOut,
    UserListQuery,
)
from app.services import user_admin_service, user_device_admin_service, user_service

router = APIRouter(prefix="/users", tags=["Users"])

READ_USERS = require_permission("user", "read")
UPDATE_USERS = require_permission("user", "update")
DELETE_USERS = require_permission("user", "delete")
ASSIGN_ROLES = require_permission("role", "assign")
LOCK_USERS = require_permission("user", "lock")


@router.get(
    "",
    response_model=Page[UserAdminOut],
    status_code=200,
    responses=LIST_USERS_RESPONSES,
    summary="Danh sách người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:read`**. Chỉ gồm user chưa xoá mềm, sắp xếp `created_at` giảm dần; "
        "phân trang cursor (`limit` 1–100, mặc định 20; `cursor` lấy từ `next_cursor`). "
        "Lọc tuỳ chọn `q` (tìm theo `email`/`display_name`, không phân biệt hoa thường và dấu tiếng Việt), "
        "`role` (`admin`, `content_editor`, `user` — chỉ tính vai trò còn hiệu lực), "
        "`status` (`pending_verification`, `active`, `locked`, `disabled`). "
        "`roles` trong kết quả chỉ gồm role còn hiệu lực."
    ),
)
async def list_users(
    query: Annotated[UserListQuery, Query()],
    _: CurrentUser = Depends(READ_USERS),
    db: AsyncSession = Depends(get_db),
) -> Page[UserAdminOut]:
    return await user_service.list_users(db, query=query)


@router.get(
    "/{user_id}",
    response_model=UserAdminOut,
    status_code=200,
    responses=GET_USER_RESPONSES,
    summary="Chi tiết người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:read`**. Trả tài khoản, hồ sơ và role còn hiệu lực của user; "
        "user không tồn tại hoặc đã xoá mềm → 404 `user_not_found`."
    ),
)
async def get_user(
    user_id: uuid.UUID,
    _: CurrentUser = Depends(READ_USERS),
    db: AsyncSession = Depends(get_db),
) -> UserAdminOut:
    return await user_service.get_user(db, user_id)


@router.patch(
    "/{user_id}",
    response_model=UserAdminOut,
    status_code=200,
    responses=UPDATE_USER_RESPONSES,
    summary="Cập nhật hồ sơ hoặc trạng thái người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:update`**. Sửa `display_name`, `full_name` (`null` để xoá) "
        "và/hoặc chuyển `status` giữa `active` và `disabled`. Khi chuyển sang `disabled`: "
        "chặn tự vô hiệu hoá và chặn vô hiệu hoá quản trị viên hoạt động cuối cùng (409 `conflict`), "
        "thu hồi mọi refresh token (`admin_revoked`) và xoá cache quyền `perm:{user_id}`. "
        "Đổi `status` trên user đang `locked`/`pending_verification` → 409 `conflict`. "
        "Ghi nhật ký audit `user.update` trong cùng transaction."
    ),
)
async def update_user(
    user_id: uuid.UUID,
    body: UpdateUserAdminRequest,
    request: Request,
    current: CurrentUser = Depends(UPDATE_USERS),
    db: AsyncSession = Depends(get_db),
) -> UserAdminOut:
    ctx = user_admin_service.AdminContext(actor_id=current.id, request=request)
    return await user_admin_service.update_user(db, user_id, body, ctx)


@router.delete(
    "/{user_id}",
    status_code=204,
    responses=DELETE_USER_RESPONSES,
    summary="Xoá mềm tài khoản người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:delete`**. Xoá mềm tài khoản (`deleted_at = now()`), "
        "thu hồi mọi refresh token chưa thu hồi (`admin_revoked`) và xoá cache quyền `perm:{user_id}`. "
        "Chặn tự xoá chính mình và chặn xoá quản trị viên hoạt động cuối cùng (409 `conflict`). "
        "Ghi nhật ký audit `user.delete` trong cùng transaction. Trả `204` không có body."
    ),
)
async def delete_user(
    user_id: uuid.UUID,
    request: Request,
    current: CurrentUser = Depends(DELETE_USERS),
    db: AsyncSession = Depends(get_db),
) -> Response:
    ctx = user_admin_service.AdminContext(actor_id=current.id, request=request)
    await user_admin_service.delete_user(db, user_id, ctx)
    return Response(status_code=204)


@router.put(
    "/{user_id}/roles",
    response_model=UserAdminOut,
    status_code=200,
    responses=REPLACE_ROLES_RESPONSES,
    summary="Thay thế tập role của người dùng (quản trị)",
    description=(
        "Quyền: permission **`role:assign`**. Thay thế toàn bộ tập role của user bằng `roles` "
        "(không rỗng, bắt buộc có `user`, mã trùng được bỏ); role mới ghi `granted_by` = admin đang gọi, "
        "role đã hết hạn được cấp lại, role không còn trong tập bị xoá. "
        "Không được tự gỡ `admin` của chính mình khi là admin hiệu lực cuối cùng (409 `conflict`). "
        "Xoá cache quyền `perm:{user_id}`. Trả user sau cập nhật, `roles` chỉ gồm role còn hiệu lực."
    ),
)
async def replace_user_roles(
    user_id: uuid.UUID,
    body: UpdateUserRolesRequest,
    request: Request,
    current: CurrentUser = Depends(ASSIGN_ROLES),
    db: AsyncSession = Depends(get_db),
) -> UserAdminOut:
    return await user_service.replace_roles(
        db, user_id, body.roles, actor_id=current.id, request=request
    )


@router.post(
    "/{user_id}/lock",
    response_model=UserAdminOut,
    status_code=200,
    responses=LOCK_USER_RESPONSES,
    summary="Khoá tài khoản người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:lock`**. Đặt `status='locked'` (gọi lại trên user đã khoá vẫn `200`) "
        "và thu hồi mọi refresh token chưa thu hồi của user (`revoke_reason='admin_revoked'`); "
        "access token đã cấp bị từ chối ngay. Chỉ áp dụng cho user `active`/`locked`: "
        "user `disabled`/`pending_verification` hoặc admin tự khoá chính mình → 409 `conflict`. "
        "Trả user sau cập nhật."
    ),
)
async def lock_user(
    user_id: uuid.UUID,
    request: Request,
    current: CurrentUser = Depends(LOCK_USERS),
    db: AsyncSession = Depends(get_db),
) -> UserAdminOut:
    return await user_service.lock_user(
        db, user_id, actor_id=current.id, request=request
    )


@router.post(
    "/{user_id}/unlock",
    response_model=UserAdminOut,
    status_code=200,
    responses=LOCK_USER_RESPONSES,
    summary="Mở khoá tài khoản người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:lock`**. Đặt `status='active'` và `locked_until=NULL` "
        "(gỡ cả khoá tạm do đăng nhập sai nhiều lần; gọi trên user đã `active` vẫn `200`). "
        "User `disabled`/`pending_verification` → 409 `conflict`, không đổi gì. "
        "Trả user sau cập nhật."
    ),
)
async def unlock_user(
    user_id: uuid.UUID,
    request: Request,
    current: CurrentUser = Depends(LOCK_USERS),
    db: AsyncSession = Depends(get_db),
) -> UserAdminOut:
    return await user_service.unlock_user(
        db, user_id, actor_id=current.id, request=request
    )


@router.get(
    "/{user_id}/devices",
    response_model=Page[UserDeviceAdminOut],
    status_code=200,
    responses=LIST_USER_DEVICES_RESPONSES,
    summary="Danh sách thiết bị của người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:read`**. Trả mọi thiết bị của user (kể cả đã thu hồi), "
        "sắp xếp `(last_seen_at DESC, id DESC)`, phân trang cursor (`limit` 1–100, mặc định 20). "
        "Không trả `push_token`. User không tồn tại hoặc đã xoá mềm → 404 `user_not_found`."
    ),
)
async def list_user_devices(
    user_id: uuid.UUID,
    limit: int = Query(20, ge=1, le=100, description="Số phần tử mỗi trang (1–100)"),
    cursor: str | None = Query(None, description="`next_cursor` của trang trước"),
    _: CurrentUser = Depends(READ_USERS),
    db: AsyncSession = Depends(get_db),
) -> Page[UserDeviceAdminOut]:
    return await user_device_admin_service.list_user_devices(
        db, user_id, limit=limit, cursor=cursor
    )


@router.delete(
    "/{user_id}/devices/{device_id}",
    status_code=204,
    responses=REVOKE_USER_DEVICE_RESPONSES,
    summary="Thu hồi thiết bị của người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:update`**. Đánh dấu thiết bị đã thu hồi (`revoked_at = now()`), "
        "xoá `push_token` và `push_token_updated_at`, thu hồi mọi refresh token chưa thu hồi "
        "của thiết bị đó (`device_revoked`) và ghi audit `user.device_revoke` trong cùng transaction. "
        "Thiết bị không thuộc user → 404 `not_found`; đã thu hồi → 409 `conflict`. Trả `204` không body."
    ),
)
async def revoke_user_device(
    user_id: uuid.UUID,
    device_id: uuid.UUID,
    request: Request,
    current: CurrentUser = Depends(UPDATE_USERS),
    db: AsyncSession = Depends(get_db),
) -> Response:
    ctx = user_admin_service.AdminContext(actor_id=current.id, request=request)
    await user_device_admin_service.revoke_user_device(db, user_id, device_id, ctx)
    return Response(status_code=204)


@router.get(
    "/{user_id}/login-attempts",
    response_model=Page[LoginAttemptOut],
    status_code=200,
    responses=LIST_LOGIN_ATTEMPTS_RESPONSES,
    summary="Lịch sử đăng nhập của người dùng (quản trị)",
    description=(
        "Quyền: permission **`user:read`**. Trả lịch sử thử đăng nhập từ `auth.login_attempts`, "
        "sắp xếp `(attempted_at DESC, id DESC)`, phân trang cursor (`limit` 1–100, mặc định 20). "
        "User không tồn tại hoặc đã xoá mềm → 404 `user_not_found`."
    ),
)
async def list_login_attempts(
    user_id: uuid.UUID,
    limit: int = Query(20, ge=1, le=100, description="Số phần tử mỗi trang (1–100)"),
    cursor: str | None = Query(None, description="`next_cursor` của trang trước"),
    _: CurrentUser = Depends(READ_USERS),
    db: AsyncSession = Depends(get_db),
) -> Page[LoginAttemptOut]:
    return await user_device_admin_service.list_login_attempts(
        db, user_id, limit=limit, cursor=cursor
    )

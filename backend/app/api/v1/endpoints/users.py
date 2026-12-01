"""Endpoint /users: quản trị người dùng (doc 04 §4.10). Chỉ nhận request, gọi service, trả kết quả."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES, ErrorResponse, Page
from app.schemas.user import UpdateUserRolesRequest, UserAdminOut, UserListQuery
from app.services import user_service

router = APIRouter(prefix="/users", tags=["Users"])

READ_USERS = require_permission("user", "read")
ASSIGN_ROLES = require_permission("role", "assign")
LOCK_USERS = require_permission("user", "lock")

USER_READ_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: {
        "model": ErrorResponse,
        "description": "token_invalid | token_expired (chưa đăng nhập/token không hợp lệ)",
    },
    403: {
        "model": ErrorResponse,
        "description": "permission_denied (thiếu quyền `user:read`)",
    },
}

GET_USER_RESPONSES: dict[int | str, dict[str, Any]] = {
    **USER_READ_RESPONSES,
    404: {
        "model": ErrorResponse,
        "description": "user_not_found (không có hoặc đã xoá mềm)",
    },
    422: {
        "model": ErrorResponse,
        "description": "validation_error (`user_id` không phải UUID)",
    },
}

LIST_USERS_RESPONSES: dict[int | str, dict[str, Any]] = {
    **USER_READ_RESPONSES,
    422: {
        "model": ErrorResponse,
        "description": (
            "validation_error (`limit` ngoài 1–100, `cursor` hỏng, "
            "`status` hoặc `role` sai, `q` dài quá 100 ký tự)"
        ),
    },
}

REPLACE_ROLES_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: USER_READ_RESPONSES[401],
    403: {
        "model": ErrorResponse,
        "description": "permission_denied (thiếu quyền `role:assign`)",
    },
    404: GET_USER_RESPONSES[404],
    409: {
        "model": ErrorResponse,
        "description": "conflict (tự gỡ role `admin` khi là admin hiệu lực cuối cùng)",
    },
    422: {
        "model": ErrorResponse,
        "description": (
            "validation_error (`roles` rỗng, thiếu `user`, mã role không hợp lệ, "
            "field lạ, `user_id` không phải UUID)"
        ),
    },
}

LOCK_USER_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: USER_READ_RESPONSES[401],
    403: {
        "model": ErrorResponse,
        "description": "permission_denied (thiếu quyền `user:lock`)",
    },
    404: GET_USER_RESPONSES[404],
    409: {
        "model": ErrorResponse,
        "description": (
            "conflict (admin tự khoá chính mình; user đang `disabled` "
            "hoặc `pending_verification`)"
        ),
    },
    422: GET_USER_RESPONSES[422],
}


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

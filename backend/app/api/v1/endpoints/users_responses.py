"""Mô tả response lỗi Swagger cho các endpoint `/users` (Claude_api_respone.md §8)."""

from typing import Any

from app.schemas.base import ERROR_RESPONSES, ErrorResponse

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

UPDATE_USER_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: USER_READ_RESPONSES[401],
    403: {
        "model": ErrorResponse,
        "description": "permission_denied (thiếu quyền `user:update`)",
    },
    404: GET_USER_RESPONSES[404],
    409: {
        "model": ErrorResponse,
        "description": (
            "conflict (tự vô hiệu hoá chính mình; vô hiệu hoá admin hoạt động cuối cùng; "
            "đổi `status` của user đang `locked` hoặc `pending_verification`)"
        ),
    },
    422: {
        "model": ErrorResponse,
        "description": (
            "validation_error (body rỗng, `display_name`/`status` là null hoặc sai quy tắc, "
            "field lạ, `user_id` không phải UUID)"
        ),
    },
}

DELETE_USER_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: USER_READ_RESPONSES[401],
    403: {
        "model": ErrorResponse,
        "description": "permission_denied (thiếu quyền `user:delete`)",
    },
    404: GET_USER_RESPONSES[404],
    409: {
        "model": ErrorResponse,
        "description": "conflict (tự xoá chính mình; xoá admin hoạt động cuối cùng)",
    },
    422: GET_USER_RESPONSES[422],
}

LIST_USER_DEVICES_RESPONSES: dict[int | str, dict[str, Any]] = {
    **USER_READ_RESPONSES,
    404: GET_USER_RESPONSES[404],
    422: {
        "model": ErrorResponse,
        "description": (
            "validation_error (`user_id` không phải UUID, `limit` ngoài 1–100, `cursor` hỏng)"
        ),
    },
}

LIST_LOGIN_ATTEMPTS_RESPONSES = LIST_USER_DEVICES_RESPONSES

REVOKE_USER_DEVICE_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: USER_READ_RESPONSES[401],
    403: UPDATE_USER_RESPONSES[403],
    404: {
        "model": ErrorResponse,
        "description": (
            "user_not_found (user không tồn tại/đã xoá mềm) | "
            "not_found (thiết bị không tồn tại hoặc không thuộc user)"
        ),
    },
    409: {
        "model": ErrorResponse,
        "description": "conflict (thiết bị đã bị thu hồi trước đó)",
    },
    422: {
        "model": ErrorResponse,
        "description": "validation_error (`user_id` hoặc `device_id` không phải UUID)",
    },
}

"""Endpoint /audit-logs: tra cứu nhật ký thao tác quản trị (spec be-audit-log §2.3)."""

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.audit_log import AuditLogOut, AuditLogQuery, get_audit_log_query
from app.schemas.base import ERROR_RESPONSES, ErrorResponse, Page
from app.services import audit_service

router = APIRouter(prefix="/audit-logs", tags=["Audit logs"])

READ_AUDIT_LOGS = require_permission("audit_log", "read")

LIST_AUDIT_LOGS_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    401: {
        "model": ErrorResponse,
        "description": "token_invalid | token_expired (chưa đăng nhập/token không hợp lệ)",
    },
    403: {
        "model": ErrorResponse,
        "description": "permission_denied (thiếu quyền `audit_log:read`)",
    },
    422: {
        "model": ErrorResponse,
        "description": (
            "validation_error (`limit` ngoài 1–100, `cursor` hỏng, `sort` khác `-created_at`, "
            "`actor_user_id` không phải UUID, `from`/`to` sai định dạng hoặc `from >= to`)"
        ),
    },
}


@router.get(
    "",
    response_model=Page[AuditLogOut],
    status_code=200,
    responses=LIST_AUDIT_LOGS_RESPONSES,
    summary="Danh sách nhật ký audit (quản trị)",
    description=(
        "Quyền: permission **`audit_log:read`**. Trả danh sách nhật ký thao tác quản trị sắp xếp "
        "`created_at` giảm dần (hoà theo `id` giảm dần), phân trang cursor (`limit` 1–100, mặc định 20; "
        "`cursor` lấy từ `next_cursor`). Hỗ trợ lọc tuỳ chọn theo `actor_user_id`, `action`, "
        "`resource_type`, `resource_id`, và khoảng thời gian nửa mở `[from, to)`."
    ),
)
async def list_audit_logs(
    query: AuditLogQuery = Depends(get_audit_log_query),
    _: CurrentUser = Depends(READ_AUDIT_LOGS),
    db: AsyncSession = Depends(get_db),
) -> Page[AuditLogOut]:
    return await audit_service.list_audit_logs(db, query)

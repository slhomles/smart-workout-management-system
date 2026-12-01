"""Endpoint quản trị giáo án mẫu (`/plan-templates`, module `be-admin-catalog-refs`).

Tách khỏi `catalog_refs_admin.py` để giữ mỗi file ứng dụng ≤ 300 dòng (coding-standards §1).
"""

import uuid

from fastapi import APIRouter, Depends, Path, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES
from app.schemas.plan_template_admin import PlanTemplateCreate, PlanTemplateDetailResponse, PlanTemplateUpdate
from app.services import plan_template_admin_service, plan_template_admin_write_service
from app.services.equipment_admin_service import ActionContext

plan_templates_router = APIRouter(prefix="/plan-templates", tags=["Workouts"])


@plan_templates_router.post(
    "",
    response_model=PlanTemplateDetailResponse,
    status_code=201,
    responses=ERROR_RESPONSES,
    summary="Tạo giáo án mẫu mới kèm các buổi và bài tập",
    description=(
        "Quyền: `plan_template:manage`. Tạo giáo án mẫu hệ thống (`owner_user_id = NULL`, mặc định "
        "`status = draft`) kèm danh sách buổi (`day_no` từ 1) và bài tập (`order_no` từ 1), ghi audit "
        "`plan_template.create`. Trả `201` kèm header `Location: /api/v1/plan-templates/{id}`. "
        "Bài tập không tồn tại, chưa xuất bản hoặc đã xoá mềm → 404 `exercise_not_found`; "
        "tham chiếu mục tiêu/độ khó hoặc dữ liệu sai → 422 `validation_error`."
    ),
)
async def create_plan_template(
    body: PlanTemplateCreate,
    request: Request,
    response: Response,
    current: CurrentUser = Depends(require_permission("plan_template", "manage")),
    db: AsyncSession = Depends(get_db),
) -> PlanTemplateDetailResponse:
    """Tạo giáo án mẫu mới, ghi audit và gán header `Location`."""
    result = await plan_template_admin_service.create_plan_template(
        db, body, ActionContext(current.id, request)
    )
    response.headers["Location"] = f"/api/v1/plan-templates/{result.id}"
    return result


@plan_templates_router.get(
    "/{template_id}",
    response_model=PlanTemplateDetailResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Xem chi tiết giáo án mẫu kèm buổi và bài tập",
    description=(
        "Quyền: `plan_template:manage`. Trả chi tiết giáo án mẫu hệ thống (`owner_user_id IS NULL`, "
        "chưa xoá mềm, mọi trạng thái `draft`/`active`/`archived`) kèm danh sách buổi sắp theo `day_no` "
        "và bài tập sắp theo `order_no`. Không tìm thấy, đã xoá mềm hoặc là giáo án cá nhân → 404 `not_found`; "
        "UUID không hợp lệ → 422 `validation_error`."
    ),
)
async def get_plan_template(
    template_id: uuid.UUID = Path(..., description="UUID giáo án mẫu"),
    _: CurrentUser = Depends(require_permission("plan_template", "manage")),
    db: AsyncSession = Depends(get_db),
) -> PlanTemplateDetailResponse:
    """Chi tiết giáo án mẫu quản trị kèm đầy đủ buổi và bài tập."""
    return await plan_template_admin_service.get_plan_template(db, template_id)


@plan_templates_router.patch(
    "/{template_id}",
    response_model=PlanTemplateDetailResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Cập nhật một phần giáo án mẫu, trạng thái và các buổi tập",
    description=(
        "Quyền: `plan_template:manage`. Sửa một phần metadata, `status` và/hoặc `days` của giáo án mẫu hệ thống "
        "(`owner_user_id IS NULL`, chưa xoá mềm) và ghi audit `plan_template.update`. Khi gửi `days`, cập nhật tại chỗ "
        "theo `day_no` để giữ nguyên `workout_plan_days.id` cho lịch tập đang tham chiếu. Không tìm thấy hoặc là giáo án "
        "cá nhân → 404 `not_found`; bài tập chưa xuất bản/không tồn tại → 404 `exercise_not_found`; cắt bớt ngày đang "
        "được `scheduled_workouts` tham chiếu → 409 `conflict`; body rỗng hoặc dữ liệu sai → 422 `validation_error`."
    ),
)
async def update_plan_template(
    body: PlanTemplateUpdate,
    request: Request,
    template_id: uuid.UUID = Path(..., description="UUID giáo án mẫu"),
    current: CurrentUser = Depends(require_permission("plan_template", "manage")),
    db: AsyncSession = Depends(get_db),
) -> PlanTemplateDetailResponse:
    """Cập nhật một phần giáo án mẫu và trả chi tiết đầy đủ sau khi ghi."""
    return await plan_template_admin_write_service.update_plan_template(
        db, template_id, body, ActionContext(current.id, request)
    )


@plan_templates_router.delete(
    "/{template_id}",
    status_code=204,
    response_class=Response,
    responses=ERROR_RESPONSES,
    summary="Xoá mềm giáo án mẫu",
    description=(
        "Quyền: `plan_template:manage`. Đánh dấu xoá mềm giáo án mẫu hệ thống (`owner_user_id IS NULL`, "
        "`deleted_at = now()`) và ghi audit `plan_template.delete`. Trả `204` không có body. "
        "Không tìm thấy, đã xoá mềm hoặc là giáo án cá nhân → 404 `not_found`; UUID sai → 422 `validation_error`."
    ),
)
async def delete_plan_template(
    request: Request,
    template_id: uuid.UUID = Path(..., description="UUID giáo án mẫu"),
    current: CurrentUser = Depends(require_permission("plan_template", "manage")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Xoá mềm giáo án mẫu chưa xoá và trả `204` không có body."""
    await plan_template_admin_write_service.delete_plan_template(
        db, template_id, ActionContext(current.id, request)
    )
    return Response(status_code=204)

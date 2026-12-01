"""Endpoint biên tập danh mục tham chiếu: /equipment, /muscle-groups, /plan-templates."""

from fastapi import APIRouter, Depends, Path, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES
from app.schemas.catalog_refs_admin import EquipmentAdminResponse, EquipmentCreate
from app.services import equipment_admin_service
from app.services.equipment_admin_service import ActionContext

_INTEGER_MAX = 2147483647

router = APIRouter()
equipment_router = APIRouter(prefix="/equipment", tags=["Equipment"])
muscle_groups_router = APIRouter(prefix="/muscle-groups", tags=["Exercises"])
plan_templates_router = APIRouter(prefix="/plan-templates", tags=["Workouts"])


# --- Thiết bị ---
@equipment_router.post(
    "",
    response_model=EquipmentAdminResponse,
    status_code=201,
    responses=ERROR_RESPONSES,
    summary="Tạo thiết bị mới kèm danh sách alias",
    description=(
        "Quyền: `equipment:manage`. Tạo thiết bị phòng tập mới kèm danh sách từ đồng nghĩa (`synonym`) "
        "và nhãn AI (`ai_label`). Trả `201` kèm header `Location: /api/v1/equipment/{id}`. "
        "Trùng `code` hoặc `ai_label` toàn bảng → 409 `conflict`; nhóm thiết bị hoặc ảnh không hợp lệ → 422 `validation_error`."
    ),
)
async def create_equipment(
    body: EquipmentCreate,
    request: Request,
    response: Response,
    current: CurrentUser = Depends(require_permission("equipment", "manage")),
    db: AsyncSession = Depends(get_db),
) -> EquipmentAdminResponse:
    """Tạo thiết bị mới kèm alias, ghi audit và gán header `Location`."""
    result = await equipment_admin_service.create_equipment(db, body, ActionContext(current.id, request))
    response.headers["Location"] = f"/api/v1/equipment/{result.id}"
    return result


@equipment_router.get(
    "/{equipment_id}",
    response_model=EquipmentAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Xem chi tiết thiết bị kèm toàn bộ alias",
    description=(
        "Quyền: `equipment:manage`. Trả chi tiết thiết bị chưa xoá mềm kèm đủ `aliases` (`synonym` và `ai_label`). "
        "Không tìm thấy hoặc đã xoá mềm → 404 `not_found`; ID không hợp lệ → 422 `validation_error`."
    ),
)
async def get_equipment(
    equipment_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID thiết bị"),
    _: CurrentUser = Depends(require_permission("equipment", "manage")),
    db: AsyncSession = Depends(get_db),
) -> EquipmentAdminResponse:
    """Chi tiết thiết bị quản trị kèm danh sách alias đầy đủ."""
    return await equipment_admin_service.get_equipment(db, equipment_id)


# include_router chép route tại thời điểm gọi, nên phải đặt ở cuối file sau khi router con khai báo đủ route.
router.include_router(equipment_router)
router.include_router(muscle_groups_router)
router.include_router(plan_templates_router)

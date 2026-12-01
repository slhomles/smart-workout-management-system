"""Endpoint biên tập danh mục tham chiếu: /equipment, /muscle-groups, /plan-templates."""

from fastapi import APIRouter, Depends, Path, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES
from app.schemas.catalog_refs_admin import EquipmentAdminResponse, EquipmentCreate, EquipmentUpdate
from app.schemas.muscle_group_admin import MuscleGroupAdminResponse, MuscleGroupCreate, MuscleGroupUpdate
from app.services import equipment_admin_service, muscle_group_admin_service
from app.services.equipment_admin_service import ActionContext

_SMALLINT_MAX = 32767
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


@equipment_router.patch(
    "/{equipment_id}",
    response_model=EquipmentAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Cập nhật một phần thiết bị và danh sách alias",
    description=(
        "Quyền: `equipment:manage`. Sửa một phần trường của thiết bị chưa xoá mềm; nếu gửi `aliases` sẽ thay "
        "toàn bộ tập alias hiện có (`aliases=[]` để xoá hết) và ghi audit `equipment.update`. "
        "Không tìm thấy hoặc đã xoá mềm → 404 `not_found`; trùng `code` hoặc `ai_label` thiết bị khác → 409 `conflict`; "
        "body rỗng hoặc dữ liệu không hợp lệ → 422 `validation_error`."
    ),
)
async def update_equipment(
    body: EquipmentUpdate,
    request: Request,
    equipment_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID thiết bị"),
    current: CurrentUser = Depends(require_permission("equipment", "manage")),
    db: AsyncSession = Depends(get_db),
) -> EquipmentAdminResponse:
    """Cập nhật một phần thiết bị và trả chi tiết quản trị sau khi ghi."""
    return await equipment_admin_service.update_equipment(
        db, equipment_id, body, ActionContext(current.id, request)
    )


@equipment_router.delete(
    "/{equipment_id}",
    status_code=204,
    response_class=Response,
    responses=ERROR_RESPONSES,
    summary="Xoá mềm thiết bị",
    description=(
        "Quyền: `equipment:manage`. Đánh dấu xoá mềm thiết bị (`deleted_at = now()`, `updated_by = current.id`), "
        "giữ nguyên alias và ghi audit `equipment.delete`. Trả `204` không có body. "
        "Không tìm thấy hoặc đã xoá mềm → 404 `not_found`; ID không hợp lệ → 422 `validation_error`."
    ),
)
async def delete_equipment(
    request: Request,
    equipment_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID thiết bị"),
    current: CurrentUser = Depends(require_permission("equipment", "manage")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Xoá mềm thiết bị chưa xoá và trả `204` không có body."""
    await equipment_admin_service.delete_equipment(db, equipment_id, ActionContext(current.id, request))
    return Response(status_code=204)


# --- Nhóm cơ ---
@muscle_groups_router.post(
    "",
    response_model=MuscleGroupAdminResponse,
    status_code=201,
    responses=ERROR_RESPONSES,
    summary="Tạo nhóm cơ mới",
    description=(
        "Quyền: `muscle_group:manage`. Tạo nút gốc (gắn `body_region_id`) hoặc nút con (gắn `parent_id`) "
        "trong cây nhóm cơ và ghi audit `muscle_group.create`. Trả `201` kèm header "
        "`Location: /api/v1/muscle-groups/{id}`. Trùng `code` hoặc `heatmap_region_key` → 409 `conflict`; "
        "thiếu hoặc gửi cả hai `parent_id`/`body_region_id`, tham chiếu không tồn tại hoặc dữ liệu sai → 422 `validation_error`."
    ),
)
async def create_muscle_group(
    body: MuscleGroupCreate,
    request: Request,
    response: Response,
    current: CurrentUser = Depends(require_permission("muscle_group", "manage")),
    db: AsyncSession = Depends(get_db),
) -> MuscleGroupAdminResponse:
    """Tạo nhóm cơ mới, ghi audit và gán header `Location`."""
    result = await muscle_group_admin_service.create_muscle_group(db, body, ActionContext(current.id, request))
    response.headers["Location"] = f"/api/v1/muscle-groups/{result.id}"
    return result


@muscle_groups_router.get(
    "/{muscle_group_id}",
    response_model=MuscleGroupAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Xem chi tiết nhóm cơ",
    description=(
        "Quyền: `muscle_group:manage`. Trả chi tiết một nhóm cơ kèm vùng cơ thể (nếu là nút gốc) và dấu thời gian UTC. "
        "Không tìm thấy → 404 `not_found`; ID không hợp lệ hoặc vượt smallint → 422 `validation_error`."
    ),
)
async def get_muscle_group(
    muscle_group_id: int = Path(..., ge=1, le=_SMALLINT_MAX, description="ID nhóm cơ"),
    _: CurrentUser = Depends(require_permission("muscle_group", "manage")),
    db: AsyncSession = Depends(get_db),
) -> MuscleGroupAdminResponse:
    """Chi tiết nhóm cơ cho màn hình quản trị."""
    return await muscle_group_admin_service.get_muscle_group(db, muscle_group_id)


@muscle_groups_router.patch(
    "/{muscle_group_id}",
    response_model=MuscleGroupAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Cập nhật một phần nhóm cơ",
    description=(
        "Quyền: `muscle_group:manage`. Sửa một phần thông tin nhóm cơ, kiểm tra ràng buộc nút gốc/con và chống chu trình "
        "trên cây, ghi audit `muscle_group.update`. Không tìm thấy → 404 `not_found`; "
        "trùng `code` hoặc `heatmap_region_key` → 409 `conflict`; "
        "body rỗng, tự làm cha, tạo chu trình hoặc dữ liệu sai → 422 `validation_error`."
    ),
)
async def update_muscle_group(
    body: MuscleGroupUpdate,
    request: Request,
    muscle_group_id: int = Path(..., ge=1, le=_SMALLINT_MAX, description="ID nhóm cơ"),
    current: CurrentUser = Depends(require_permission("muscle_group", "manage")),
    db: AsyncSession = Depends(get_db),
) -> MuscleGroupAdminResponse:
    """Cập nhật một phần nhóm cơ và trả chi tiết sau khi ghi."""
    return await muscle_group_admin_service.update_muscle_group(
        db, muscle_group_id, body, ActionContext(current.id, request)
    )


@muscle_groups_router.delete(
    "/{muscle_group_id}",
    status_code=204,
    response_class=Response,
    responses=ERROR_RESPONSES,
    summary="Xoá cứng nhóm cơ",
    description=(
        "Quyền: `muscle_group:manage`. Xoá cứng nhóm cơ chưa bị tham chiếu và ghi audit `muscle_group.delete`. "
        "Trả `204` không có body. Không tìm thấy → 404 `not_found`; đang có nhóm cơ con hoặc bị tham chiếu bởi "
        "bài tập/dự đoán phục hồi/báo cáo đau cơ → 409 `conflict`; ID không hợp lệ → 422 `validation_error`."
    ),
)
async def delete_muscle_group(
    request: Request,
    muscle_group_id: int = Path(..., ge=1, le=_SMALLINT_MAX, description="ID nhóm cơ"),
    current: CurrentUser = Depends(require_permission("muscle_group", "manage")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Xoá cứng nhóm cơ chưa bị tham chiếu và trả `204` không có body."""
    await muscle_group_admin_service.delete_muscle_group(db, muscle_group_id, ActionContext(current.id, request))
    return Response(status_code=204)


# include_router chép route tại thời điểm gọi, nên phải đặt ở cuối file sau khi router con khai báo đủ route.
router.include_router(equipment_router)
router.include_router(muscle_groups_router)
router.include_router(plan_templates_router)

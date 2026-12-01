"""Nghiệp vụ biên tập cây nhóm cơ cho biên tập viên và quản trị viên (`be-admin-catalog-refs`)."""

import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, DataValidationError, NotFoundError
from app.crud import muscle_group_admin as crud
from app.schemas.base import ErrorDetail
from app.schemas.catalog import BodyRegionSchema
from app.schemas.muscle_group_admin import MuscleGroupAdminResponse, MuscleGroupCreate, MuscleGroupUpdate
from app.services import audit_service
from app.services.equipment_admin_service import ActionContext

logger = logging.getLogger("app.muscle_group_admin")
_MUSCLE_GROUP_FIELDS = (
    "code",
    "name",
    "name_en",
    "parent_id",
    "body_region_id",
    "heatmap_region_key",
    "base_recovery_hours",
    "display_order",
    "description",
)


def _build_response(row: Any) -> MuscleGroupAdminResponse:
    body_region = None
    if row["body_region_id"] is not None:
        body_region = BodyRegionSchema(
            id=row["body_region_id"], code=row["body_region_code"], name=row["body_region_name"]
        )
    return MuscleGroupAdminResponse(
        id=row["id"],
        code=row["code"],
        name=row["name"],
        name_en=row["name_en"],
        parent_id=row["parent_id"],
        body_region=body_region,
        heatmap_region_key=row["heatmap_region_key"],
        base_recovery_hours=row["base_recovery_hours"],
        display_order=row["display_order"],
        description=row["description"],
        created_at=audit_service.ensure_utc(row["created_at"]),
        updated_at=audit_service.ensure_utc(row["updated_at"]),
    )


async def _validate_references(
    db: AsyncSession, parent_id: int | None, body_region_id: int | None
) -> None:
    details: list[ErrorDetail] = []
    if parent_id is not None and not await crud.muscle_group_exists(db, parent_id):
        details.append(ErrorDetail(field="parent_id", message="Nhóm cơ cha không tồn tại", code="invalid_reference"))
    if body_region_id is not None and not await crud.body_region_exists(db, body_region_id):
        details.append(
            ErrorDetail(field="body_region_id", message="Vùng cơ thể không tồn tại", code="invalid_reference")
        )
    if details:
        raise DataValidationError(details)


async def _validate_conflicts(
    db: AsyncSession,
    code: str | None,
    heatmap_region_key: str | None,
    *,
    exclude_id: int | None = None,
) -> None:
    if code is not None and await crud.muscle_group_code_exists(db, code, exclude_id=exclude_id):
        raise ConflictError("conflict", "Mã nhóm cơ đã tồn tại")
    if heatmap_region_key is not None and await crud.muscle_group_heatmap_key_exists(
        db, heatmap_region_key, exclude_id=exclude_id
    ):
        raise ConflictError("conflict", "Khoá vùng heatmap đã thuộc nhóm cơ khác")


async def _validate_hierarchy(
    db: AsyncSession, muscle_group_id: int, current: Any, body: MuscleGroupUpdate
) -> None:
    fields = body.model_fields_set
    final_parent_id = body.parent_id if "parent_id" in fields else current["parent_id"]
    final_region_id = body.body_region_id if "body_region_id" in fields else current["body_region_id"]

    if (final_parent_id is None) == (final_region_id is None):
        error_field = "body_region_id" if final_parent_id is not None else "parent_id"
        raise DataValidationError(
            [
                ErrorDetail(
                    field=error_field,
                    message="Phải có đúng một trong hai: body_region_id (nút gốc) hoặc parent_id (nút con)",
                    code="invalid_hierarchy",
                )
            ]
        )
    if final_parent_id == muscle_group_id:
        raise DataValidationError(
            [ErrorDetail(field="parent_id", message="Nhóm cơ không thể tự làm cha của chính nó", code="self_parent")]
        )
    if final_parent_id is not None and "parent_id" in fields and final_parent_id != current["parent_id"]:
        if await crud.has_ancestor(db, final_parent_id, muscle_group_id):
            raise DataValidationError(
                [ErrorDetail(field="parent_id", message="Không được tạo chu trình trong cây nhóm cơ", code="cycle")]
            )


def _diff_fields(
    current: Any, body: MuscleGroupUpdate
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    params: dict[str, Any] = {}
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    for key in _MUSCLE_GROUP_FIELDS:
        if key not in body.model_fields_set:
            continue
        new_val = getattr(body, key)
        old_val = current[key]
        params[key] = new_val
        if old_val != new_val:
            before[key] = old_val
            after[key] = new_val
    return params, before, after


async def get_muscle_group(db: AsyncSession, muscle_group_id: int) -> MuscleGroupAdminResponse:
    """Lấy chi tiết một nhóm cơ theo `id`; không tồn tại → 404 `not_found`."""
    row = await crud.get_muscle_group_by_id(db, muscle_group_id)
    if row is None:
        raise NotFoundError("not_found", "Không tìm thấy nhóm cơ")
    return _build_response(row)


async def create_muscle_group(
    db: AsyncSession, body: MuscleGroupCreate, ctx: ActionContext
) -> MuscleGroupAdminResponse:
    """Tạo nhóm cơ mới (nút gốc hoặc nút con), ghi audit `muscle_group.create` và trả chi tiết."""
    await _validate_references(db, body.parent_id, body.body_region_id)
    await _validate_conflicts(db, body.code, body.heatmap_region_key)

    data = {key: getattr(body, key) for key in _MUSCLE_GROUP_FIELDS}
    muscle_group_id = await crud.insert_muscle_group(db, data)
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="muscle_group.create",
        resource_type="muscle_group",
        resource_id=str(muscle_group_id),
        changes={
            "after": {
                "code": body.code,
                "name": body.name,
                "parent_id": body.parent_id,
                "body_region_id": body.body_region_id,
                "heatmap_region_key": body.heatmap_region_key,
                "base_recovery_hours": body.base_recovery_hours,
                "display_order": body.display_order,
            }
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("muscle_group_create actor_id=%s target_id=%s", ctx.actor_id, muscle_group_id)
    return await get_muscle_group(db, muscle_group_id)


async def update_muscle_group(
    db: AsyncSession, muscle_group_id: int, body: MuscleGroupUpdate, ctx: ActionContext
) -> MuscleGroupAdminResponse:
    """Cập nhật một phần nhóm cơ (kiểm gốc/con, chống chu trình, xung đột) và ghi audit `muscle_group.update`."""
    current = await crud.get_muscle_group_by_id(db, muscle_group_id)
    if current is None:
        raise NotFoundError("not_found", "Không tìm thấy nhóm cơ")

    await _validate_hierarchy(db, muscle_group_id, current, body)
    fields = body.model_fields_set
    await _validate_references(
        db,
        body.parent_id if "parent_id" in fields else None,
        body.body_region_id if "body_region_id" in fields else None,
    )
    check_code = body.code if "code" in fields and body.code != current["code"] else None
    check_heatmap = (
        body.heatmap_region_key
        if "heatmap_region_key" in fields and body.heatmap_region_key != current["heatmap_region_key"]
        else None
    )
    await _validate_conflicts(db, check_code, check_heatmap, exclude_id=muscle_group_id)

    params, before, after = _diff_fields(current, body)
    await crud.update_muscle_group_fields(db, muscle_group_id, params)
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="muscle_group.update",
        resource_type="muscle_group",
        resource_id=str(muscle_group_id),
        changes={"before": before, "after": after},
        request=ctx.request,
    )
    await db.commit()
    logger.info("muscle_group_update actor_id=%s target_id=%s", ctx.actor_id, muscle_group_id)
    return await get_muscle_group(db, muscle_group_id)


async def delete_muscle_group(db: AsyncSession, muscle_group_id: int, ctx: ActionContext) -> None:
    """Xoá cứng nhóm cơ chưa bị tham chiếu và ghi audit `muscle_group.delete`; đang tham chiếu → 409 `conflict`."""
    current = await crud.get_muscle_group_by_id(db, muscle_group_id)
    if current is None:
        raise NotFoundError("not_found", "Không tìm thấy nhóm cơ")
    if await crud.muscle_group_is_referenced(db, muscle_group_id):
        raise ConflictError("conflict", "Nhóm cơ đang được tham chiếu, không thể xoá")

    # Handler IntegrityError toàn cục vẫn là lớp bảo vệ cuối nếu có tham chiếu đồng thời ngay lúc xoá.
    if not await crud.delete_muscle_group(db, muscle_group_id):
        raise NotFoundError("not_found", "Không tìm thấy nhóm cơ")

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="muscle_group.delete",
        resource_type="muscle_group",
        resource_id=str(muscle_group_id),
        changes={
            "before": {
                "code": current["code"],
                "name": current["name"],
                "parent_id": current["parent_id"],
                "body_region_id": current["body_region_id"],
            }
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("muscle_group_delete actor_id=%s target_id=%s", ctx.actor_id, muscle_group_id)

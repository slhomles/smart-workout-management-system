"""Nghiệp vụ biên tập thiết bị phòng tập cho biên tập viên và quản trị viên (`be-admin-catalog-refs`)."""

import logging
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.exceptions import ConflictError, DataValidationError, NotFoundError
from app.crud import catalog_refs_admin as crud
from app.schemas.base import ErrorDetail
from app.schemas.catalog import EquipmentCategorySchema
from app.schemas.catalog_refs_admin import (
    EquipmentAdminResponse,
    EquipmentAliasInput,
    EquipmentAliasResponse,
    EquipmentCreate,
)
from app.services import audit_service

logger = logging.getLogger("app.equipment_admin")


@dataclass(frozen=True)
class ActionContext:
    """Ngữ cảnh người thao tác và request dùng để ghi `created_by`/`updated_by` và `auth.audit_logs`."""

    actor_id: uuid.UUID
    request: Request


def build_equipment_admin_response(row: Any, alias_rows: list[Any]) -> EquipmentAdminResponse:
    """Dựng `EquipmentAdminResponse` từ bản ghi thiết bị và danh sách alias đã sắp xếp."""
    aliases = [
        EquipmentAliasResponse(id=item["id"], alias=item["alias"], alias_type=item["alias_type"])
        for item in alias_rows
    ]
    synonyms = sorted(item.alias for item in aliases if item.alias_type == "synonym")
    return EquipmentAdminResponse(
        id=row["id"],
        code=row["code"],
        name=row["name"],
        name_en=row["name_en"],
        description=row["description"],
        category=EquipmentCategorySchema(
            id=row["category_id"], code=row["category_code"], name=row["category_name"]
        ),
        image_media_id=row["image_media_id"],
        synonyms=synonyms,
        aliases=aliases,
        created_at=audit_service.ensure_utc(row["created_at"]),
        updated_at=audit_service.ensure_utc(row["updated_at"]),
    )


async def _validate_references(
    db: AsyncSession, category_id: int, image_media_id: uuid.UUID | None
) -> None:
    details: list[ErrorDetail] = []
    if not await crud.equipment_category_exists(db, category_id):
        details.append(
            ErrorDetail(field="category_id", message="Nhóm thiết bị không tồn tại", code="invalid_reference")
        )
    if image_media_id is not None and not await crud.media_file_available(db, image_media_id):
        details.append(
            ErrorDetail(
                field="image_media_id",
                message="Ảnh minh hoạ không tồn tại hoặc chưa sẵn sàng",
                code="invalid_reference",
            )
        )
    if details:
        raise DataValidationError(details)


async def _validate_conflicts(
    db: AsyncSession, code: str, aliases: list[EquipmentAliasInput], *, exclude_id: int | None = None
) -> None:
    if await crud.equipment_code_exists(db, code, exclude_id=exclude_id):
        raise ConflictError("conflict", "Mã thiết bị đã tồn tại")
    ai_labels = [item.alias for item in aliases if item.alias_type == "ai_label"]
    if ai_labels and await crud.equipment_ai_label_exists(db, ai_labels, exclude_equipment_id=exclude_id):
        raise ConflictError("conflict", "Nhãn AI đã thuộc một thiết bị khác")


async def get_equipment(db: AsyncSession, equipment_id: int) -> EquipmentAdminResponse:
    """Lấy chi tiết thiết bị chưa xoá mềm kèm toàn bộ alias; không tồn tại → 404 `not_found`."""
    row = await crud.get_equipment_by_id(db, equipment_id)
    if row is None:
        raise NotFoundError("not_found", "Không tìm thấy thiết bị")
    alias_rows = await crud.list_equipment_aliases(db, equipment_id)
    return build_equipment_admin_response(row, alias_rows)


async def create_equipment(
    db: AsyncSession, body: EquipmentCreate, ctx: ActionContext
) -> EquipmentAdminResponse:
    """Tạo thiết bị mới kèm alias, ghi audit `equipment.create` trong cùng transaction và trả chi tiết."""
    await _validate_references(db, body.category_id, body.image_media_id)
    await _validate_conflicts(db, body.code, body.aliases)

    data = {
        "code": body.code,
        "name": body.name,
        "name_en": body.name_en,
        "category_id": body.category_id,
        "description": body.description,
        "image_media_id": body.image_media_id,
    }
    equipment_id = await crud.insert_equipment(db, data, actor_id=ctx.actor_id)
    alias_items = [{"alias": item.alias, "alias_type": item.alias_type} for item in body.aliases]
    await crud.insert_equipment_aliases(db, equipment_id, alias_items)

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="equipment.create",
        resource_type="equipment",
        resource_id=str(equipment_id),
        changes={
            "after": {
                "code": body.code,
                "name": body.name,
                "category_id": body.category_id,
                "aliases": alias_items,
            }
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("equipment_create actor_id=%s target_id=%s", ctx.actor_id, equipment_id)
    return await get_equipment(db, equipment_id)

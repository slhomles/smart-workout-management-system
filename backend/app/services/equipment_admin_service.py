"""Nghiệp vụ biên tập thiết bị phòng tập cho biên tập viên và quản trị viên (`be-admin-catalog-refs`)."""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.dependencies import CurrentUser
from app.core.exceptions import ConflictError, DataValidationError, NotFoundError, PermissionDeniedError
from app.crud import catalog_refs_admin as crud
from app.schemas.base import ErrorDetail, Page, build_page, decode_cursor
from app.schemas.catalog import EquipmentCategorySchema, EquipmentQuery, EquipmentResponse
from app.schemas.catalog_refs_admin import (
    EquipmentAdminResponse,
    EquipmentAliasInput,
    EquipmentAliasResponse,
    EquipmentCreate,
    EquipmentListQuery,
    EquipmentUpdate,
)
from app.services import audit_service, catalog_service, permission_service

logger = logging.getLogger("app.equipment_admin")
_INT4_MAX = 2147483647
_EQUIPMENT_SCALAR_FIELDS = ("code", "name", "name_en", "category_id", "description", "image_media_id")
AuditDiff = tuple[dict[str, Any], dict[str, Any]]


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
    db: AsyncSession, category_id: int | None, image_media_id: uuid.UUID | None
) -> None:
    details: list[ErrorDetail] = []
    if category_id is not None and not await crud.equipment_category_exists(db, category_id):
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
    db: AsyncSession,
    code: str | None,
    aliases: list[EquipmentAliasInput] | None,
    *,
    exclude_id: int | None = None,
) -> None:
    if code is not None and await crud.equipment_code_exists(db, code, exclude_id=exclude_id):
        raise ConflictError("conflict", "Mã thiết bị đã tồn tại")
    if not aliases:
        return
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


def _iso_utc(dt: datetime) -> str:
    return audit_service.ensure_utc(dt).isoformat().replace("+00:00", "Z")


def _json_value(value: Any) -> Any:
    return str(value) if isinstance(value, uuid.UUID) else value


def _diff_equipment_scalars(
    current: Any, body: EquipmentUpdate
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    params: dict[str, Any] = {}
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    for key in _EQUIPMENT_SCALAR_FIELDS:
        if key not in body.model_fields_set:
            continue
        new_val = getattr(body, key)
        old_val = current[key]
        params[key] = new_val
        if old_val != new_val:
            before[key] = _json_value(old_val)
            after[key] = _json_value(new_val)
    return params, before, after


async def _replace_equipment_aliases(
    db: AsyncSession, equipment_id: int, aliases: list[EquipmentAliasInput], diff: AuditDiff
) -> None:
    before, after = diff
    old_rows = await crud.list_equipment_aliases(db, equipment_id)
    old_aliases = sorted(
        ({"alias": str(r["alias"]), "alias_type": str(r["alias_type"])} for r in old_rows),
        key=lambda item: (item["alias_type"], item["alias"]),
    )
    new_aliases = sorted(
        ({"alias": item.alias, "alias_type": item.alias_type} for item in aliases),
        key=lambda item: (item["alias_type"], item["alias"]),
    )
    if old_aliases != new_aliases:
        before["aliases"] = old_aliases
        after["aliases"] = new_aliases
    # Xoá alias cũ trước khi chèn lại trong cùng transaction để giữ `ai_label` của chính thiết bị không đụng unique.
    await crud.delete_equipment_aliases(db, equipment_id)
    await crud.insert_equipment_aliases(db, equipment_id, new_aliases)


async def update_equipment(
    db: AsyncSession, equipment_id: int, body: EquipmentUpdate, ctx: ActionContext
) -> EquipmentAdminResponse:
    """Cập nhật một phần thiết bị, thay cả tập alias khi gửi `aliases` và ghi audit `equipment.update`."""
    current = await crud.get_equipment_by_id(db, equipment_id)
    if current is None:
        raise NotFoundError("not_found", "Không tìm thấy thiết bị")

    fields = body.model_fields_set
    await _validate_references(
        db,
        body.category_id if "category_id" in fields else None,
        body.image_media_id if "image_media_id" in fields else None,
    )
    check_code = body.code if "code" in fields and body.code != current["code"] else None
    await _validate_conflicts(db, check_code, body.aliases if "aliases" in fields else None, exclude_id=equipment_id)

    scalar_params, before, after = _diff_equipment_scalars(current, body)
    await crud.update_equipment_fields(db, equipment_id, scalar_params, actor_id=ctx.actor_id)
    if "aliases" in fields and body.aliases is not None:
        await _replace_equipment_aliases(db, equipment_id, body.aliases, (before, after))

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="equipment.update",
        resource_type="equipment",
        resource_id=str(equipment_id),
        changes={"before": before, "after": after},
        request=ctx.request,
    )
    await db.commit()
    logger.info("equipment_update actor_id=%s target_id=%s", ctx.actor_id, equipment_id)
    return await get_equipment(db, equipment_id)


async def delete_equipment(db: AsyncSession, equipment_id: int, ctx: ActionContext) -> None:
    """Xoá mềm thiết bị chưa xoá (giữ nguyên alias) và ghi audit `equipment.delete` trong cùng transaction."""
    deleted_at = await crud.soft_delete_equipment(db, equipment_id, actor_id=ctx.actor_id)
    if deleted_at is None:
        raise NotFoundError("not_found", "Không tìm thấy thiết bị")

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="equipment.delete",
        resource_type="equipment",
        resource_id=str(equipment_id),
        changes={"before": {"deleted_at": None}, "after": {"deleted_at": _iso_utc(deleted_at)}},
        request=ctx.request,
    )
    await db.commit()
    logger.info("equipment_delete actor_id=%s target_id=%s", ctx.actor_id, equipment_id)


def _id_from_cursor(cursor: str) -> int:
    value = decode_cursor(cursor).get("id")
    # bool là lớp con của int trong Python: {"id": true} không phải vị trí hợp lệ.
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= _INT4_MAX:
        raise DataValidationError([ErrorDetail(field="cursor", message="Cursor không hợp lệ", code="invalid_cursor")])
    return value


async def _list_equipment_with_aliases(db: AsyncSession, query: EquipmentQuery) -> Page[EquipmentAdminResponse]:
    after_id = _id_from_cursor(query.cursor) if query.cursor is not None else None
    rows = await crud.list_equipment_for_admin(
        db, category_id=query.category_id, after_id=after_id, limit=query.limit + 1
    )
    page_ids = [int(row["id"]) for row in rows[: query.limit]]
    aliases_by_eq: dict[int, list[Any]] = {}
    for alias_row in await crud.list_equipment_aliases_by_ids(db, page_ids):
        aliases_by_eq.setdefault(int(alias_row["equipment_id"]), []).append(alias_row)
    return build_page(
        rows,
        query.limit,
        lambda row: build_equipment_admin_response(row, aliases_by_eq.get(int(row["id"]), [])),
        lambda row: {"id": row["id"]},
    )


async def list_equipment(
    db: AsyncSession, current: CurrentUser, query: EquipmentListQuery
) -> Page[EquipmentAdminResponse] | Page[EquipmentResponse]:
    """Liệt kê thiết bị: mặc định đi luồng Wiki công khai; `include_aliases=true` yêu cầu `equipment:manage`."""
    if not query.include_aliases:
        return await catalog_service.list_equipment(db, query)
    if "equipment:manage" not in await permission_service.get_permissions(db, current.id):
        raise PermissionDeniedError()
    return await _list_equipment_with_aliases(db, query)

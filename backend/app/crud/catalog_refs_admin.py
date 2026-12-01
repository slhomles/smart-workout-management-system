"""Truy vấn đọc/ghi cho module biên tập danh mục tham chiếu (`be-admin-catalog-refs`).

Dùng `sqlalchemy.text()` đồng nhất với `app/crud/catalog.py`; không commit trong tầng CRUD.
"""

import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_EQUIPMENT_ADMIN_SELECT = """
SELECT e.id, e.code, e.name, e.name_en, e.description, e.image_media_id,
       e.created_at, e.updated_at,
       c.id AS category_id, c.code AS category_code, c.name AS category_name
FROM catalog.equipment e
JOIN catalog.equipment_categories c ON c.id = e.category_id
WHERE e.deleted_at IS NULL
"""


# --- Thiết bị ---
async def equipment_code_exists(db: AsyncSession, code: str, *, exclude_id: int | None = None) -> bool:
    """Kiểm tra `code` đã tồn tại trong `catalog.equipment` (kể cả thiết bị đã xoá mềm)."""
    sql = "SELECT 1 FROM catalog.equipment WHERE code = :code"
    params: dict[str, Any] = {"code": code}
    if exclude_id is not None:
        sql += " AND id <> :exclude_id"
        params["exclude_id"] = exclude_id
    sql += " LIMIT 1"
    return (await db.execute(text(sql), params)).scalar() is not None


async def equipment_ai_label_exists(
    db: AsyncSession, ai_labels: list[str], *, exclude_equipment_id: int | None = None
) -> bool:
    """Kiểm tra có nhãn `ai_label` nào đã tồn tại toàn bảng (kể cả thiết bị đã xoá mềm)."""
    if not ai_labels:
        return False
    sql = """
    SELECT 1 FROM catalog.equipment_aliases
    WHERE alias_type = 'ai_label' AND alias = ANY(CAST(:labels AS text[]))
    """
    params: dict[str, Any] = {"labels": ai_labels}
    if exclude_equipment_id is not None:
        sql += " AND equipment_id <> :exclude_equipment_id"
        params["exclude_equipment_id"] = exclude_equipment_id
    sql += " LIMIT 1"
    return (await db.execute(text(sql), params)).scalar() is not None


async def equipment_category_exists(db: AsyncSession, category_id: int) -> bool:
    """Kiểm tra `category_id` có tồn tại trong `catalog.equipment_categories` hay không."""
    sql = "SELECT 1 FROM catalog.equipment_categories WHERE id = :id LIMIT 1"
    return (await db.execute(text(sql), {"id": category_id})).scalar() is not None


async def media_file_available(db: AsyncSession, media_id: uuid.UUID) -> bool:
    """Kiểm tra file media tồn tại, ở trạng thái `available` và chưa bị xoá mềm."""
    sql = """
    SELECT 1 FROM media.media_files
    WHERE id = :id AND status = 'available' AND deleted_at IS NULL
    LIMIT 1
    """
    return (await db.execute(text(sql), {"id": media_id})).scalar() is not None


async def insert_equipment(db: AsyncSession, data: dict[str, Any], *, actor_id: uuid.UUID) -> int:
    """Chèn thiết bị mới vào `catalog.equipment` và trả về `id` vừa sinh."""
    sql = """
    INSERT INTO catalog.equipment (
        code, name, name_en, category_id, description, image_media_id, created_by, updated_by
    )
    VALUES (
        :code, :name, :name_en, :category_id, :description, :image_media_id, :actor_id, :actor_id
    )
    RETURNING id
    """
    equipment_id = (await db.execute(text(sql), {**data, "actor_id": actor_id})).scalar_one()
    return int(equipment_id)


async def insert_equipment_aliases(
    db: AsyncSession, equipment_id: int, aliases: list[dict[str, str]]
) -> None:
    """Chèn danh sách alias cho thiết bị vào `catalog.equipment_aliases`."""
    if not aliases:
        return
    sql = """
    INSERT INTO catalog.equipment_aliases (equipment_id, alias, alias_type)
    VALUES (:equipment_id, :alias, CAST(:alias_type AS catalog.alias_type))
    """
    await db.execute(text(sql), [{"equipment_id": equipment_id, **item} for item in aliases])


async def get_equipment_by_id(db: AsyncSession, equipment_id: int) -> Any | None:
    """Lấy thiết bị chưa xoá mềm theo `id` kèm thông tin nhóm thiết bị; `None` nếu không có."""
    sql = _EQUIPMENT_ADMIN_SELECT + " AND e.id = :equipment_id"
    return (await db.execute(text(sql), {"equipment_id": equipment_id})).mappings().first()


async def list_equipment_aliases(db: AsyncSession, equipment_id: int) -> list[Any]:
    """Lấy toàn bộ alias của thiết bị, sắp theo `alias_type, alias, id`."""
    sql = """
    SELECT id, alias, alias_type
    FROM catalog.equipment_aliases
    WHERE equipment_id = :equipment_id
    ORDER BY alias_type, alias, id
    """
    return list((await db.execute(text(sql), {"equipment_id": equipment_id})).mappings().all())

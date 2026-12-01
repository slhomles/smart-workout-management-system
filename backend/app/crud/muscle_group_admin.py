"""Truy vấn đọc/ghi cho biên tập nhóm cơ (`catalog.muscle_groups`, module `be-admin-catalog-refs`).

Tách riêng khỏi `crud/catalog_refs_admin.py` để giữ mỗi file ứng dụng ≤ 300 dòng (coding-standards §1).
Dùng `sqlalchemy.text()` đồng nhất với `app/crud/catalog.py`; không commit trong tầng CRUD.
"""

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_MUSCLE_GROUP_ADMIN_SELECT = """
SELECT mg.id, mg.code, mg.name, mg.name_en, mg.parent_id, mg.body_region_id,
       mg.heatmap_region_key, mg.base_recovery_hours, mg.display_order, mg.description,
       mg.created_at, mg.updated_at,
       br.code AS body_region_code, br.name AS body_region_name
FROM catalog.muscle_groups mg
LEFT JOIN catalog.body_regions br ON br.id = mg.body_region_id
"""

# Danh sách trắng biểu thức SET cho các cột của `catalog.muscle_groups` (tránh nội suy tên cột tự do).
_MUSCLE_GROUP_SET_CLAUSES: dict[str, str] = {
    "code": "code = :code",
    "name": "name = :name",
    "name_en": "name_en = :name_en",
    "parent_id": "parent_id = :parent_id",
    "body_region_id": "body_region_id = :body_region_id",
    "heatmap_region_key": "heatmap_region_key = :heatmap_region_key",
    "base_recovery_hours": "base_recovery_hours = :base_recovery_hours",
    "display_order": "display_order = :display_order",
    "description": "description = :description",
}


async def get_muscle_group_by_id(db: AsyncSession, muscle_group_id: int) -> Any | None:
    """Lấy chi tiết nhóm cơ theo `id` kèm thông tin `body_region`; `None` nếu không tồn tại."""
    sql = _MUSCLE_GROUP_ADMIN_SELECT + " WHERE mg.id = :muscle_group_id"
    return (await db.execute(text(sql), {"muscle_group_id": muscle_group_id})).mappings().first()


async def muscle_group_exists(db: AsyncSession, muscle_group_id: int) -> bool:
    """Kiểm tra `id` có tồn tại trong `catalog.muscle_groups` hay không."""
    sql = "SELECT 1 FROM catalog.muscle_groups WHERE id = :id LIMIT 1"
    return (await db.execute(text(sql), {"id": muscle_group_id})).scalar() is not None


async def body_region_exists(db: AsyncSession, body_region_id: int) -> bool:
    """Kiểm tra `id` có tồn tại trong `catalog.body_regions` hay không."""
    sql = "SELECT 1 FROM catalog.body_regions WHERE id = :id LIMIT 1"
    return (await db.execute(text(sql), {"id": body_region_id})).scalar() is not None


async def muscle_group_code_exists(db: AsyncSession, code: str, *, exclude_id: int | None = None) -> bool:
    """Kiểm tra `code` đã tồn tại trong `catalog.muscle_groups` (tuỳ chọn loại trừ `exclude_id`)."""
    sql = "SELECT 1 FROM catalog.muscle_groups WHERE code = :code"
    params: dict[str, Any] = {"code": code}
    if exclude_id is not None:
        sql += " AND id <> :exclude_id"
        params["exclude_id"] = exclude_id
    sql += " LIMIT 1"
    return (await db.execute(text(sql), params)).scalar() is not None


async def muscle_group_heatmap_key_exists(
    db: AsyncSession, heatmap_region_key: str, *, exclude_id: int | None = None
) -> bool:
    """Kiểm tra `heatmap_region_key` đã tồn tại trong `catalog.muscle_groups` (tuỳ chọn loại trừ `exclude_id`)."""
    sql = "SELECT 1 FROM catalog.muscle_groups WHERE heatmap_region_key = :heatmap_region_key"
    params: dict[str, Any] = {"heatmap_region_key": heatmap_region_key}
    if exclude_id is not None:
        sql += " AND id <> :exclude_id"
        params["exclude_id"] = exclude_id
    sql += " LIMIT 1"
    return (await db.execute(text(sql), params)).scalar() is not None


async def has_ancestor(db: AsyncSession, start_id: int, target_ancestor_id: int) -> bool:
    """Duyệt ngược chuỗi tổ tiên từ `start_id`; trả `True` nếu gặp `target_ancestor_id` (sẽ tạo chu trình)."""
    sql = """
    WITH RECURSIVE ancestors AS (
        SELECT id, parent_id
        FROM catalog.muscle_groups
        WHERE id = :start_id
        UNION ALL
        SELECT mg.id, mg.parent_id
        FROM catalog.muscle_groups mg
        JOIN ancestors a ON mg.id = a.parent_id
    )
    SELECT 1 FROM ancestors WHERE id = :target_ancestor_id LIMIT 1
    """
    result = await db.execute(text(sql), {"start_id": start_id, "target_ancestor_id": target_ancestor_id})
    return result.scalar() is not None


async def insert_muscle_group(db: AsyncSession, data: dict[str, Any]) -> int:
    """Chèn nhóm cơ mới vào `catalog.muscle_groups` và trả về `id` vừa sinh."""
    sql = """
    INSERT INTO catalog.muscle_groups (
        code, name, name_en, parent_id, body_region_id, heatmap_region_key,
        base_recovery_hours, display_order, description
    )
    VALUES (
        :code, :name, :name_en, :parent_id, :body_region_id, :heatmap_region_key,
        :base_recovery_hours, :display_order, :description
    )
    RETURNING id
    """
    muscle_group_id = (await db.execute(text(sql), data)).scalar_one()
    return int(muscle_group_id)


async def update_muscle_group_fields(
    db: AsyncSession, muscle_group_id: int, fields: dict[str, Any]
) -> None:
    """Cập nhật các cột được chọn của nhóm cơ theo danh sách trắng, luôn cập nhật `updated_at = now()`."""
    clauses = [_MUSCLE_GROUP_SET_CLAUSES[key] for key in fields]
    clauses.append("updated_at = now()")
    sql = f"UPDATE catalog.muscle_groups SET {', '.join(clauses)} WHERE id = :muscle_group_id"
    await db.execute(text(sql), {**fields, "muscle_group_id": muscle_group_id})


async def muscle_group_is_referenced(db: AsyncSession, muscle_group_id: int) -> bool:
    """Kiểm tra nhóm cơ có đang bị tham chiếu ở 4 bảng FK `ON DELETE RESTRICT` hay không."""
    sql = """
    SELECT (
        EXISTS (SELECT 1 FROM catalog.muscle_groups WHERE parent_id = :id)
        OR EXISTS (SELECT 1 FROM catalog.exercise_muscles WHERE muscle_group_id = :id)
        OR EXISTS (SELECT 1 FROM training.recovery_predictions WHERE muscle_group_id = :id)
        OR EXISTS (SELECT 1 FROM training.muscle_soreness_reports WHERE muscle_group_id = :id)
    )
    """
    return bool((await db.execute(text(sql), {"id": muscle_group_id})).scalar())


async def delete_muscle_group(db: AsyncSession, muscle_group_id: int) -> bool:
    """Xoá cứng một nhóm cơ trong `catalog.muscle_groups`; trả `True` nếu có dòng bị xoá."""
    sql = "DELETE FROM catalog.muscle_groups WHERE id = :muscle_group_id RETURNING id"
    return (await db.execute(text(sql), {"muscle_group_id": muscle_group_id})).scalar_one_or_none() is not None

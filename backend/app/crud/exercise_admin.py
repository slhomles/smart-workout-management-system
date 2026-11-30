"""Truy vấn đọc/ghi bảng bài tập cho module biên tập (`catalog.exercises`, `catalog.exercise_alternatives`).

Dùng `sqlalchemy.text()` đồng nhất với `app/crud/catalog.py`; không commit trong tầng CRUD.
"""

import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_ADMIN_EXERCISE_SELECT = """
SELECT e.id, e.slug, e.name, e.name_en, e.description, e.category, e.mechanic, e.force_type,
       e.is_unilateral, e.met_value, e.supports_ai_tracking,
       e.status, e.published_at, e.created_at, e.updated_at,
       d.id AS difficulty_id, d.code AS difficulty_code, d.name AS difficulty_name, d.rank AS difficulty_rank
FROM catalog.exercises e
JOIN catalog.difficulty_levels d ON d.id = e.difficulty_level_id
WHERE e.deleted_at IS NULL
"""


async def slug_exists(db: AsyncSession, slug: str) -> bool:
    """Kiểm tra `slug` đã tồn tại trong `catalog.exercises` hay chưa (kể cả bài đã xoá mềm)."""
    sql = "SELECT 1 FROM catalog.exercises WHERE slug = :slug LIMIT 1"
    return (await db.execute(text(sql), {"slug": slug})).scalar() is not None


async def difficulty_exists(db: AsyncSession, difficulty_level_id: int) -> bool:
    """Kiểm tra `difficulty_level_id` có tồn tại trong `catalog.difficulty_levels` hay không."""
    sql = "SELECT 1 FROM catalog.difficulty_levels WHERE id = :id LIMIT 1"
    return (await db.execute(text(sql), {"id": difficulty_level_id})).scalar() is not None


async def insert_exercise(db: AsyncSession, data: dict[str, Any], *, actor_id: uuid.UUID) -> int:
    """Chèn bài tập mới ở trạng thái `draft` và trả về `id` vừa tạo."""
    sql = """
    INSERT INTO catalog.exercises (
        slug, name, name_en, description, difficulty_level_id, category, mechanic,
        force_type, is_unilateral, met_value, supports_ai_tracking, status,
        published_at, created_by, updated_by
    )
    VALUES (
        :slug, :name, :name_en, :description, :difficulty_level_id,
        CAST(:category AS catalog.exercise_category),
        CAST(:mechanic AS catalog.mechanic_type),
        CAST(:force_type AS catalog.force_type),
        :is_unilateral, :met_value, :supports_ai_tracking, 'draft',
        NULL, :actor_id, :actor_id
    )
    RETURNING id
    """
    params = {**data, "actor_id": actor_id}
    exercise_id = (await db.execute(text(sql), params)).scalar_one()
    return int(exercise_id)


async def get_exercise_for_admin_by_id(db: AsyncSession, exercise_id: int) -> Any | None:
    """Lấy bài tập chưa xoá mềm theo `id` (mọi trạng thái) kèm thông tin độ khó."""
    sql = _ADMIN_EXERCISE_SELECT + " AND e.id = :exercise_id"
    return (await db.execute(text(sql), {"exercise_id": exercise_id})).mappings().first()


async def get_exercise_for_admin_by_slug(db: AsyncSession, slug: str) -> Any | None:
    """Lấy bài tập chưa xoá mềm theo `slug` (mọi trạng thái) kèm thông tin độ khó."""
    sql = _ADMIN_EXERCISE_SELECT + " AND e.slug = :slug"
    return (await db.execute(text(sql), {"slug": slug})).mappings().first()


async def list_curated_alternatives(db: AsyncSession, exercise_id: int) -> list[Any]:
    """Danh sách bài thay thế do biên tập viên chọn (chưa xoá mềm), sắp theo `slug, id`."""
    sql = """
    SELECT a.alternative_exercise_id AS exercise_id, e.slug, e.name, a.note
    FROM catalog.exercise_alternatives a
    JOIN catalog.exercises e ON e.id = a.alternative_exercise_id
    WHERE a.exercise_id = :exercise_id AND e.deleted_at IS NULL
    ORDER BY e.slug, e.id
    """
    return list((await db.execute(text(sql), {"exercise_id": exercise_id})).mappings().all())

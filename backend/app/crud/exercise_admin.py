"""Truy vấn đọc/ghi bảng bài tập cho module biên tập (`catalog.exercises`, `catalog.exercise_alternatives`).

Dùng `sqlalchemy.text()` đồng nhất với `app/crud/catalog.py`; không commit trong tầng CRUD.
"""

import uuid
from datetime import datetime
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


async def find_existing_muscle_group_ids(db: AsyncSession, ids: list[int]) -> set[int]:
    """Trả tập ID nhóm cơ tồn tại trong `catalog.muscle_groups` từ danh sách `ids`."""
    if not ids:
        return set()
    sql = "SELECT id FROM catalog.muscle_groups WHERE id = ANY(CAST(:ids AS smallint[]))"
    return {int(row) for row in (await db.execute(text(sql), {"ids": ids})).scalars().all()}


async def find_existing_equipment_ids(db: AsyncSession, ids: list[int]) -> set[int]:
    """Trả tập ID thiết bị tồn tại và chưa xoá mềm từ danh sách `ids`."""
    if not ids:
        return set()
    sql = "SELECT id FROM catalog.equipment WHERE deleted_at IS NULL AND id = ANY(CAST(:ids AS integer[]))"
    return {int(row) for row in (await db.execute(text(sql), {"ids": ids})).scalars().all()}


async def find_existing_exercise_ids(db: AsyncSession, ids: list[int]) -> set[int]:
    """Trả tập ID bài tập tồn tại và chưa xoá mềm từ danh sách `ids`."""
    if not ids:
        return set()
    sql = "SELECT id FROM catalog.exercises WHERE deleted_at IS NULL AND id = ANY(CAST(:ids AS integer[]))"
    return {int(row) for row in (await db.execute(text(sql), {"ids": ids})).scalars().all()}


async def has_conflicting_mistake_codes(db: AsyncSession, exercise_id: int, codes: list[str]) -> bool:
    """Kiểm tra có mã lỗi nào trong `codes` đang thuộc bài tập khác hay không."""
    if not codes:
        return False
    sql = """
    SELECT 1 FROM catalog.exercise_mistakes
    WHERE code = ANY(CAST(:codes AS text[])) AND exercise_id <> :exercise_id
    LIMIT 1
    """
    return (await db.execute(text(sql), {"codes": codes, "exercise_id": exercise_id})).scalar() is not None


# Danh sách trắng biểu thức SET cho các cột scalar của `catalog.exercises` (tránh nội suy tên cột tự do).
_SCALAR_SET_CLAUSES: dict[str, str] = {
    "slug": "slug = :slug",
    "name": "name = :name",
    "name_en": "name_en = :name_en",
    "description": "description = :description",
    "difficulty_level_id": "difficulty_level_id = :difficulty_level_id",
    "category": "category = CAST(:category AS catalog.exercise_category)",
    "mechanic": "mechanic = CAST(:mechanic AS catalog.mechanic_type)",
    "force_type": "force_type = CAST(:force_type AS catalog.force_type)",
    "is_unilateral": "is_unilateral = :is_unilateral",
    "met_value": "met_value = :met_value",
    "supports_ai_tracking": "supports_ai_tracking = :supports_ai_tracking",
}


async def update_exercise_fields(
    db: AsyncSession, exercise_id: int, fields: dict[str, Any], *, actor_id: uuid.UUID
) -> None:
    """Cập nhật các trường scalar đã chọn của bài tập, luôn cập nhật `updated_by` và `updated_at`."""
    clauses = [_SCALAR_SET_CLAUSES[key] for key in fields]
    clauses.extend(["updated_by = :actor_id", "updated_at = now()"])
    sql = f"UPDATE catalog.exercises SET {', '.join(clauses)} WHERE id = :exercise_id"
    await db.execute(text(sql), {**fields, "actor_id": actor_id, "exercise_id": exercise_id})


async def replace_exercise_muscles(db: AsyncSession, exercise_id: int, items: list[dict[str, Any]]) -> None:
    """Xoá toàn bộ nhóm cơ cũ của bài và chèn tập mới."""
    await db.execute(text("DELETE FROM catalog.exercise_muscles WHERE exercise_id = :eid"), {"eid": exercise_id})
    if not items:
        return
    sql = """
    INSERT INTO catalog.exercise_muscles (exercise_id, muscle_group_id, role, activation_ratio)
    VALUES (:exercise_id, :muscle_group_id, CAST(:role AS catalog.muscle_role), :activation_ratio)
    """
    await db.execute(text(sql), [{"exercise_id": exercise_id, **item} for item in items])


async def replace_exercise_equipment(db: AsyncSession, exercise_id: int, items: list[dict[str, Any]]) -> None:
    """Xoá toàn bộ thiết bị cũ của bài và chèn tập mới."""
    await db.execute(text("DELETE FROM catalog.exercise_equipment WHERE exercise_id = :eid"), {"eid": exercise_id})
    if not items:
        return
    sql = """
    INSERT INTO catalog.exercise_equipment (exercise_id, equipment_id, is_optional)
    VALUES (:exercise_id, :equipment_id, :is_optional)
    """
    await db.execute(text(sql), [{"exercise_id": exercise_id, **item} for item in items])


async def replace_exercise_instructions(db: AsyncSession, exercise_id: int, contents: list[str]) -> None:
    """Xoá toàn bộ bước hướng dẫn cũ của bài và chèn lại theo `step_no` bắt đầu từ 1."""
    await db.execute(text("DELETE FROM catalog.exercise_instructions WHERE exercise_id = :eid"), {"eid": exercise_id})
    if not contents:
        return
    sql = """
    INSERT INTO catalog.exercise_instructions (exercise_id, step_no, content)
    VALUES (:exercise_id, :step_no, :content)
    """
    rows = [{"exercise_id": exercise_id, "step_no": idx, "content": step} for idx, step in enumerate(contents, start=1)]
    await db.execute(text(sql), rows)


async def replace_exercise_alternatives(db: AsyncSession, exercise_id: int, items: list[dict[str, Any]]) -> None:
    """Xoá toàn bộ bài thay thế cũ do biên tập viên chọn và chèn tập mới."""
    await db.execute(text("DELETE FROM catalog.exercise_alternatives WHERE exercise_id = :eid"), {"eid": exercise_id})
    if not items:
        return
    sql = """
    INSERT INTO catalog.exercise_alternatives (exercise_id, alternative_exercise_id, note)
    VALUES (:exercise_id, :alternative_exercise_id, :note)
    """
    await db.execute(text(sql), [{"exercise_id": exercise_id, **item} for item in items])


async def _update_existing_mistakes(db: AsyncSession, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    sql = """
    UPDATE catalog.exercise_mistakes
    SET title = :title, description = :description, correction_cue = :correction_cue,
        at_risk_joint = CAST(:at_risk_joint AS catalog.joint_type),
        ai_detectable = :ai_detectable, display_order = :display_order, updated_at = now()
    WHERE id = :id AND exercise_id = :exercise_id
    """
    await db.execute(text(sql), rows)


async def _insert_new_mistakes(db: AsyncSession, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    sql = """
    INSERT INTO catalog.exercise_mistakes (
        exercise_id, code, title, description, correction_cue, at_risk_joint, ai_detectable, display_order
    )
    VALUES (
        :exercise_id, :code, :title, :description, :correction_cue,
        CAST(:at_risk_joint AS catalog.joint_type), :ai_detectable, :display_order
    )
    """
    await db.execute(text(sql), rows)


async def sync_exercise_mistakes(
    db: AsyncSession, exercise_id: int, existing_by_code: dict[str, int], items: list[dict[str, Any]]
) -> None:
    """Đồng bộ `catalog.exercise_mistakes` theo `code`: xoá mã bỏ đi, cập nhật tại chỗ giữ nguyên `id`, chèn mã mới."""
    new_codes = {item["code"] for item in items}
    delete_ids = [row_id for code, row_id in existing_by_code.items() if code not in new_codes]
    if delete_ids:
        del_sql = """
        DELETE FROM catalog.exercise_mistakes
        WHERE exercise_id = :exercise_id AND id = ANY(CAST(:ids AS integer[]))
        """
        await db.execute(text(del_sql), {"exercise_id": exercise_id, "ids": delete_ids})

    to_update: list[dict[str, Any]] = []
    to_insert: list[dict[str, Any]] = []
    for item in items:
        row_id = existing_by_code.get(item["code"])
        if row_id is not None:
            to_update.append({**item, "id": row_id, "exercise_id": exercise_id})
        else:
            to_insert.append({**item, "exercise_id": exercise_id})

    await _update_existing_mistakes(db, to_update)
    await _insert_new_mistakes(db, to_insert)


async def soft_delete_exercise(db: AsyncSession, exercise_id: int, *, actor_id: uuid.UUID) -> datetime | None:
    """Đánh dấu xoá mềm bài tập chưa bị xoá và trả `deleted_at`; `None` nếu không tìm thấy."""
    sql = """
    UPDATE catalog.exercises
    SET deleted_at = now(), updated_by = :actor_id, updated_at = now()
    WHERE id = :exercise_id AND deleted_at IS NULL
    RETURNING deleted_at
    """
    value = (await db.execute(text(sql), {"exercise_id": exercise_id, "actor_id": actor_id})).scalar_one_or_none()
    return value if isinstance(value, datetime) else None


async def has_publish_prerequisites(db: AsyncSession, exercise_id: int) -> tuple[bool, bool]:
    """Kiểm tra bài tập có ≥ 1 nhóm cơ `primary` và ≥ 1 bước hướng dẫn trước khi xuất bản."""
    sql = """
    SELECT
        EXISTS(
            SELECT 1 FROM catalog.exercise_muscles WHERE exercise_id = :exercise_id AND role = 'primary'
        ) AS has_primary_muscle,
        EXISTS(
            SELECT 1 FROM catalog.exercise_instructions WHERE exercise_id = :exercise_id
        ) AS has_instruction
    """
    row = (await db.execute(text(sql), {"exercise_id": exercise_id})).mappings().one()
    return bool(row["has_primary_muscle"]), bool(row["has_instruction"])


async def set_exercise_status(
    db: AsyncSession, exercise_id: int, status: str, *, actor_id: uuid.UUID
) -> datetime | None:
    """Cập nhật trạng thái bài tập (`published`/`archived`); nếu `published` thì điền `published_at` khi đang NULL."""
    published_clause = "published_at = COALESCE(published_at, now()), " if status == "published" else ""
    sql = f"""
    UPDATE catalog.exercises
    SET status = CAST(:status AS catalog.content_status),
        {published_clause}updated_by = :actor_id,
        updated_at = now()
    WHERE id = :exercise_id AND deleted_at IS NULL
    RETURNING published_at
    """
    params = {"exercise_id": exercise_id, "status": status, "actor_id": actor_id}
    value = (await db.execute(text(sql), params)).scalar_one_or_none()
    return value if isinstance(value, datetime) else None

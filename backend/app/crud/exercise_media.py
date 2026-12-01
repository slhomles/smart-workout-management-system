"""Truy vấn đọc/ghi liên kết media bài tập (`catalog.exercise_media`) và `media.media_files`.

Dùng `sqlalchemy.text()` đồng nhất với `app/crud/exercise_admin.py`; không commit trong tầng CRUD.
"""

import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.media import MediaFile


async def add_media_file(db: AsyncSession, media: MediaFile) -> None:
    """Thêm bản ghi `media.media_files` và flush để sẵn sàng cho khoá ngoại `catalog.exercise_media`."""
    db.add(media)
    await db.flush()


async def clear_primary(db: AsyncSession, exercise_id: int, media_role: str) -> None:
    """Bỏ cờ `is_primary` của media cùng vai trò trong bài trước khi chèn media chính mới."""
    sql = """
    UPDATE catalog.exercise_media
    SET is_primary = false
    WHERE exercise_id = :exercise_id
      AND media_role = CAST(:media_role AS catalog.media_role)
      AND is_primary
    """
    await db.execute(text(sql), {"exercise_id": exercise_id, "media_role": media_role})


async def next_display_order(db: AsyncSession, exercise_id: int) -> int:
    """Tính `display_order` kế tiếp cho bài tập (`0` nếu bài chưa có media)."""
    sql = "SELECT COALESCE(MAX(display_order), -1) + 1 FROM catalog.exercise_media WHERE exercise_id = :exercise_id"
    value = (await db.execute(text(sql), {"exercise_id": exercise_id})).scalar_one()
    return int(value)


async def insert_exercise_media(db: AsyncSession, row: dict[str, Any]) -> None:
    """Chèn một liên kết `catalog.exercise_media`."""
    sql = """
    INSERT INTO catalog.exercise_media (
        exercise_id, media_id, media_role, is_primary, display_order, caption
    )
    VALUES (
        :exercise_id, :media_id, CAST(:media_role AS catalog.media_role),
        :is_primary, :display_order, :caption
    )
    """
    await db.execute(text(sql), row)


async def get_exercise_media_link(
    db: AsyncSession, exercise_id: int, media_id: uuid.UUID
) -> Any | None:
    """Lấy thông tin liên kết `(exercise_id, media_id)` kèm kiểm tra tồn tại trong `media.media_files`."""
    sql = """
    SELECT em.exercise_id, em.media_id, em.media_role, em.is_primary
    FROM catalog.exercise_media em
    JOIN media.media_files f ON f.id = em.media_id
    WHERE em.exercise_id = :exercise_id AND em.media_id = :media_id
    """
    return (await db.execute(text(sql), {"exercise_id": exercise_id, "media_id": media_id})).mappings().first()


async def delete_exercise_media_link(db: AsyncSession, exercise_id: int, media_id: uuid.UUID) -> None:
    """Xoá dòng liên kết media khỏi `catalog.exercise_media`."""
    sql = "DELETE FROM catalog.exercise_media WHERE exercise_id = :exercise_id AND media_id = :media_id"
    await db.execute(text(sql), {"exercise_id": exercise_id, "media_id": media_id})


async def soft_delete_media_if_orphan(db: AsyncSession, media_id: uuid.UUID) -> None:
    """Xoá mềm `media.media_files` nếu không còn bài tập nào tham chiếu tới `media_id`."""
    sql = """
    UPDATE media.media_files
    SET deleted_at = now(), updated_at = now()
    WHERE id = :media_id
      AND deleted_at IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM catalog.exercise_media WHERE media_id = :media_id
      )
    """
    await db.execute(text(sql), {"media_id": media_id})

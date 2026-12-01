"""Truy vấn đọc bài tập mở rộng theo quyền `exercise:update` (be-admin-exercises)."""

import re
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import CurrentUser
from app.core.exceptions import DataValidationError, NotFoundError, PermissionDeniedError
from app.crud import catalog as catalog_crud
from app.crud import exercise_admin as admin_crud
from app.models.enums import ContentStatus
from app.schemas.base import ErrorDetail, Page, build_page, decode_cursor
from app.schemas.catalog import ExerciseDetailResponse, ExerciseSearchQuery, ExerciseSummaryResponse
from app.schemas.exercise_admin import ExerciseAdminResponse
from app.schemas.exercise_admin_list import ExerciseAdminSummaryResponse, ExerciseListQuery
from app.services import catalog_service, exercise_admin_service, permission_service

_INT4_MAX = 2147483647
# `[0-9]` thay cho `\d` vì `\d` của Python khớp cả chữ số Unicode; `fullmatch` không nhận "10\n".
_DIGITS = re.compile(r"[0-9]+")
# Khớp ràng buộc `ck_exercises_slug_format` của DB.
_SLUG_FORMAT = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


def _ensure_utc(dt: datetime) -> datetime:
    """Đảm bảo datetime mang múi giờ UTC để Pydantic serialize hậu tố `Z`."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


async def _can_update_exercises(db: AsyncSession, user_id: uuid.UUID) -> bool:
    """Kiểm tra người dùng có quyền `exercise:update` qua module `permission_service`."""
    return "exercise:update" in await permission_service.get_permissions(db, user_id)


def _id_from_cursor(cursor: str) -> int:
    """Giải mã cursor keyset `{"id": <int>}`; sai kiểu hoặc tràn `integer` → 422 field `cursor`."""
    value = decode_cursor(cursor).get("id")
    # bool là lớp con của int trong Python: {"id": true} không phải vị trí hợp lệ.
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= _INT4_MAX:
        raise DataValidationError([ErrorDetail(field="cursor", message="Cursor không hợp lệ", code="invalid_cursor")])
    return value


def _has_search_filters(query: ExerciseSearchQuery) -> bool:
    """Kiểm tra có bộ lọc tìm kiếm Wiki nào đi kèm `status` hay không."""
    return bool(
        query.q is not None
        or query.muscle_group_id
        or query.available_equipment_id
        or query.max_difficulty_rank is not None
        or query.is_primary_only
    )


def _to_admin_summary(row: Any) -> ExerciseAdminSummaryResponse:
    published_at = _ensure_utc(row["published_at"]) if row["published_at"] is not None else None
    return ExerciseAdminSummaryResponse(
        id=row["id"],
        slug=row["slug"],
        name=row["name"],
        name_en=row["name_en"],
        category=row["category"],
        status=row["status"],
        difficulty_code=row["difficulty_code"],
        difficulty_name=row["difficulty_name"],
        difficulty_rank=row["difficulty_rank"],
        thumbnail_media_id=row["thumbnail_media_id"],
        published_at=published_at,
        updated_at=_ensure_utc(row["updated_at"]),
    )


async def list_exercises_by_status(
    db: AsyncSession, status: ContentStatus, query: ExerciseSearchQuery
) -> Page[ExerciseAdminSummaryResponse]:
    """Liệt kê bài tập chưa xoá mềm theo `status`, keyset `id DESC`, không kết hợp bộ lọc tìm kiếm."""
    if _has_search_filters(query):
        raise DataValidationError(
            [ErrorDetail(field="status", message="Không dùng `status` cùng bộ lọc tìm kiếm", code="invalid_combination")]
        )
    after_id = _id_from_cursor(query.cursor) if query.cursor is not None else None
    rows = await catalog_crud.list_exercises_by_status(db, status.value, after_id=after_id, limit=query.limit + 1)
    return build_page(rows, query.limit, _to_admin_summary, lambda row: {"id": row["id"]})


async def search_or_list_exercises(
    db: AsyncSession, current: CurrentUser, query: ExerciseListQuery
) -> Page[ExerciseAdminSummaryResponse] | Page[ExerciseSummaryResponse]:
    """Không có `status` → tìm kiếm Wiki như cũ; có `status` → kiểm quyền `exercise:update` rồi liệt kê."""
    if query.status is None:
        return await catalog_service.search_exercises(db, query)
    if not await _can_update_exercises(db, current.id):
        raise PermissionDeniedError()
    return await list_exercises_by_status(db, query.status, query)


def _exercise_id_in_range(digits: str) -> int | None:
    significant = digits.lstrip("0") or "0"
    if len(significant) > len(str(_INT4_MAX)):
        return None
    exercise_id = int(significant)
    return exercise_id if exercise_id <= _INT4_MAX else None


async def get_exercise_detail_for_editor(db: AsyncSession, id_or_slug: str) -> ExerciseAdminResponse:
    """Chi tiết bài tập mọi trạng thái (chưa xoá mềm) cho biên tập viên; không có hoặc sai dạng → 404."""
    row = None
    if _DIGITS.fullmatch(id_or_slug):
        exercise_id = _exercise_id_in_range(id_or_slug)
        if exercise_id is not None:
            row = await admin_crud.get_exercise_for_admin_by_id(db, exercise_id)
    elif _SLUG_FORMAT.fullmatch(id_or_slug):
        row = await admin_crud.get_exercise_for_admin_by_slug(db, id_or_slug)
    if row is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")
    return await exercise_admin_service.build_admin_response_from_row(db, row)


async def get_exercise_detail(
    db: AsyncSession, current: CurrentUser, id_or_slug: str
) -> ExerciseAdminResponse | ExerciseDetailResponse:
    """Biên tập viên (`exercise:update`) xem mọi trạng thái chưa xoá; người khác đi đường công khai."""
    if await _can_update_exercises(db, current.id):
        return await get_exercise_detail_for_editor(db, id_or_slug)
    return await catalog_service.get_exercise_detail(db, id_or_slug)

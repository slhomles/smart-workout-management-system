"""Truy vấn đọc/ghi quản trị giáo án mẫu (`training.workout_plans` với `owner_user_id IS NULL`).

Tầng CRUD chỉ truy vấn và flush; không commit.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import Base
from app.models.enums import PlanStatus
from app.models.training import WorkoutPlan, WorkoutPlanDay, WorkoutPlanExercise
from app.schemas.plan_template_admin import PlanTemplateCreate
from app.schemas.workout_routine import WorkoutPlanDaySchema


@dataclass(frozen=True)
class PlanTemplateAdminFilter:
    """Bộ lọc danh sách giáo án mẫu quản trị theo trạng thái, mục tiêu và độ khó."""

    status: PlanStatus
    goal_type_id: int | None
    difficulty_level_id: int | None


_PLAN_TEMPLATE_ADMIN_DETAIL_SQL = """
SELECT p.id, p.name, p.description, p.goal_type_id, p.difficulty_level_id, p.duration_weeks, p.status,
       p.created_at, p.updated_at,
       d.id AS difficulty_id, d.code AS difficulty_code, d.name AS difficulty_name, d.rank AS difficulty_rank
FROM training.workout_plans p
LEFT JOIN catalog.difficulty_levels d ON d.id = p.difficulty_level_id
WHERE p.id = :template_id AND p.owner_user_id IS NULL AND p.deleted_at IS NULL
"""

_PLAN_TEMPLATE_ADMIN_LIST_SQL = """
SELECT p.id, p.name, p.description, p.goal_type_id, p.duration_weeks, p.status,
       p.created_at, p.updated_at,
       d.id AS difficulty_id, d.code AS difficulty_code, d.name AS difficulty_name, d.rank AS difficulty_rank,
       (SELECT count(*) FROM training.workout_plan_days pd WHERE pd.plan_id = p.id) AS day_count
FROM training.workout_plans p
LEFT JOIN catalog.difficulty_levels d ON d.id = p.difficulty_level_id
WHERE p.owner_user_id IS NULL AND p.deleted_at IS NULL
  AND p.status = CAST(:status AS training.plan_status)
"""


async def get_plan_template_by_id(db: AsyncSession, template_id: uuid.UUID) -> Any | None:
    """Lấy giáo án mẫu chưa xoá mềm (`owner_user_id IS NULL`) theo UUID, mọi trạng thái; `None` nếu không có."""
    return (
        await db.execute(text(_PLAN_TEMPLATE_ADMIN_DETAIL_SQL), {"template_id": template_id})
    ).mappings().first()


async def list_plan_templates_for_admin(
    db: AsyncSession,
    template_filter: PlanTemplateAdminFilter,
    *,
    after: tuple[datetime, uuid.UUID] | None,
    limit: int,
) -> list[Any]:
    """Liệt kê giáo án mẫu theo `status`, keyset `(created_at DESC, id DESC)` sau vị trí `after`."""
    sql = _PLAN_TEMPLATE_ADMIN_LIST_SQL
    params: dict[str, Any] = {"status": template_filter.status.value, "limit": limit}
    if template_filter.goal_type_id is not None:
        sql += " AND p.goal_type_id = :goal_type_id"
        params["goal_type_id"] = template_filter.goal_type_id
    if template_filter.difficulty_level_id is not None:
        sql += " AND p.difficulty_level_id = :difficulty_level_id"
        params["difficulty_level_id"] = template_filter.difficulty_level_id
    if after is not None:
        sql += " AND (p.created_at, p.id) < (:after_created_at, :after_id)"
        params["after_created_at"], params["after_id"] = after
    sql += " ORDER BY p.created_at DESC, p.id DESC LIMIT :limit"
    return list((await db.execute(text(sql), params)).mappings().all())


def _exercise_rows_for_day(plan_day_id: uuid.UUID, day: WorkoutPlanDaySchema) -> list[Base]:
    """Tạo các dòng bài tập của một buổi với `order_no` đánh số từ 1."""
    return [
        WorkoutPlanExercise(plan_day_id=plan_day_id, order_no=order_no, **exercise.model_dump())
        for order_no, exercise in enumerate(day.exercises, start=1)
    ]


def _build_day_rows(plan_id: uuid.UUID, day_no: int, day: WorkoutPlanDaySchema) -> list[Base]:
    """Tạo dòng buổi và các dòng bài tập với `day_no`/`order_no` đánh số từ 1."""
    day_row = WorkoutPlanDay(id=uuid.uuid4(), plan_id=plan_id, day_no=day_no, name=day.name, notes=day.notes)
    return [day_row, *_exercise_rows_for_day(day_row.id, day)]


async def insert_plan_template(db: AsyncSession, body: PlanTemplateCreate) -> uuid.UUID:
    """Chèn giáo án mẫu (`owner_user_id = NULL`, `source_plan_id = NULL`) kèm buổi và bài; chỉ flush."""
    plan = WorkoutPlan(
        id=uuid.uuid4(),
        owner_user_id=None,
        source_plan_id=None,
        name=body.name,
        description=body.description,
        goal_type_id=body.goal_type_id,
        difficulty_level_id=body.difficulty_level_id,
        duration_weeks=body.duration_weeks,
        status=body.status,
    )
    rows: list[Base] = [plan]
    for day_no, day in enumerate(body.days, start=1):
        rows.extend(_build_day_rows(plan.id, day_no, day))
    db.add_all(rows)
    await db.flush()
    return plan.id


# Danh sách trắng biểu thức SET cho các cột scalar của `training.workout_plans` (tránh nội suy tên cột tự do).
_PLAN_TEMPLATE_SET_CLAUSES: dict[str, str] = {
    "name": "name = :name",
    "description": "description = :description",
    "goal_type_id": "goal_type_id = :goal_type_id",
    "difficulty_level_id": "difficulty_level_id = :difficulty_level_id",
    "duration_weeks": "duration_weeks = :duration_weeks",
    "status": "status = CAST(:status AS training.plan_status)",
}


async def has_scheduled_workouts_for_plan_days(db: AsyncSession, plan_day_ids: list[uuid.UUID]) -> bool:
    """Kiểm tra có lịch tập nào trong `training.scheduled_workouts` đang trỏ vào các buổi này hay không."""
    if not plan_day_ids:
        return False
    sql = "SELECT 1 FROM training.scheduled_workouts WHERE plan_day_id = ANY(:day_ids) LIMIT 1"
    return (await db.execute(text(sql), {"day_ids": plan_day_ids})).scalar() is not None


async def update_plan_template_fields(
    db: AsyncSession, template_id: uuid.UUID, fields: dict[str, Any]
) -> None:
    """Cập nhật các cột scalar đã chọn của giáo án mẫu và luôn làm mới `updated_at`."""
    clauses = [_PLAN_TEMPLATE_SET_CLAUSES[key] for key in fields]
    clauses.append("updated_at = now()")
    sql = (
        f"UPDATE training.workout_plans SET {', '.join(clauses)} "
        "WHERE id = :template_id AND owner_user_id IS NULL AND deleted_at IS NULL"
    )
    await db.execute(text(sql), {**fields, "template_id": template_id})


async def replace_plan_template_days(
    db: AsyncSession,
    plan_id: uuid.UUID,
    existing_days: list[WorkoutPlanDay],
    days: list[WorkoutPlanDaySchema],
) -> None:
    """Cập nhật tại chỗ các buổi theo `day_no` để giữ nguyên `workout_plan_days.id`, chỉ flush."""
    existing_by_no = {day.day_no: day for day in existing_days}
    kept_day_ids = [day.id for day in existing_days if day.day_no <= len(days)]
    for cut_day in existing_days:
        if cut_day.day_no > len(days):
            await db.delete(cut_day)
    if kept_day_ids:
        await db.execute(
            text("DELETE FROM training.workout_plan_exercises WHERE plan_day_id = ANY(:day_ids)"),
            {"day_ids": kept_day_ids},
        )

    now_utc = datetime.now(timezone.utc)
    new_rows: list[Base] = []
    for day_no, day in enumerate(days, start=1):
        existing = existing_by_no.get(day_no)
        if existing is not None:
            existing.name = day.name
            existing.notes = day.notes
            existing.updated_at = now_utc
            new_rows.extend(_exercise_rows_for_day(existing.id, day))
        else:
            new_rows.extend(_build_day_rows(plan_id, day_no, day))
    db.add_all(new_rows)
    await db.flush()


async def soft_delete_plan_template(db: AsyncSession, template_id: uuid.UUID) -> datetime | None:
    """Đánh dấu xoá mềm giáo án mẫu (`owner_user_id IS NULL`) chưa xoá và trả `deleted_at`; `None` nếu không có."""
    sql = """
    UPDATE training.workout_plans
    SET deleted_at = now(), updated_at = now()
    WHERE id = :template_id AND owner_user_id IS NULL AND deleted_at IS NULL
    RETURNING deleted_at
    """
    value = (await db.execute(text(sql), {"template_id": template_id})).scalar_one_or_none()
    return value if isinstance(value, datetime) else None

"""Truy vấn đọc/ghi quản trị giáo án mẫu (`training.workout_plans` với `owner_user_id IS NULL`).

Tầng CRUD chỉ truy vấn và flush; không commit.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime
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
SELECT p.id, p.name, p.description, p.goal_type_id, p.duration_weeks, p.status,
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


def _build_day_rows(plan_id: uuid.UUID, day_no: int, day: WorkoutPlanDaySchema) -> list[Base]:
    """Tạo dòng buổi và các dòng bài tập với `day_no`/`order_no` đánh số từ 1."""
    day_row = WorkoutPlanDay(id=uuid.uuid4(), plan_id=plan_id, day_no=day_no, name=day.name, notes=day.notes)
    exercise_rows: list[Base] = [
        WorkoutPlanExercise(plan_day_id=day_row.id, order_no=order_no, **exercise.model_dump())
        for order_no, exercise in enumerate(day.exercises, start=1)
    ]
    return [day_row, *exercise_rows]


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

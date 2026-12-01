"""Nghiệp vụ quản trị giáo án mẫu (`/plan-templates`, module `be-admin-catalog-refs`)."""

import logging
import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import CurrentUser
from app.core.exceptions import DataValidationError, NotFoundError, PermissionDeniedError
from app.crud import body as body_crud
from app.crud import plan_template_admin as crud
from app.crud import workout as workout_crud
from app.crud import workout_plan as workout_plan_crud
from app.models.enums import PlanStatus
from app.schemas.base import ErrorDetail, Page, build_page, decode_keyset_cursor
from app.schemas.catalog import DifficultySchema, PlanTemplateSummaryResponse
from app.schemas.plan_template_admin import (
    PlanTemplateAdminSummaryResponse,
    PlanTemplateCreate,
    PlanTemplateDetailResponse,
    PlanTemplateListQuery,
)
from app.schemas.workout import ExerciseRefSchema
from app.schemas.workout_routine import (
    WorkoutPlanDayResponse,
    WorkoutPlanDaySchema,
    WorkoutPlanExerciseResponse,
)
from app.services import audit_service, permission_service, plan_template_service
from app.services.equipment_admin_service import ActionContext

logger = logging.getLogger("app.plan_template_admin")

_PLAN_EXERCISE_FIELDS = (
    "id",
    "order_no",
    "target_sets",
    "target_reps_min",
    "target_reps_max",
    "target_duration_seconds",
    "target_weight_kg",
    "target_rpe",
    "rest_seconds",
    "tempo_eccentric_s",
    "tempo_pause_bottom_s",
    "tempo_concentric_s",
    "tempo_pause_top_s",
    "notes",
)


def _difficulty(row: Any) -> DifficultySchema | None:
    if row["difficulty_id"] is None:
        return None
    return DifficultySchema(
        id=row["difficulty_id"],
        code=row["difficulty_code"],
        name=row["difficulty_name"],
        rank=row["difficulty_rank"],
    )


def _plan_exercise_response(row: Any) -> WorkoutPlanExerciseResponse:
    exercise = ExerciseRefSchema(
        id=row["exercise_id"],
        slug=row["slug"],
        name=row["name"],
        supports_ai_tracking=row["supports_ai_tracking"],
    )
    return WorkoutPlanExerciseResponse(exercise=exercise, **{name: row[name] for name in _PLAN_EXERCISE_FIELDS})


async def _load_template_days(db: AsyncSession, template_id: uuid.UUID) -> list[WorkoutPlanDayResponse]:
    days = await workout_plan_crud.list_plan_days(db, [template_id])
    exercises_by_day: dict[uuid.UUID, list[WorkoutPlanExerciseResponse]] = defaultdict(list)
    for row in await workout_plan_crud.list_plan_exercise_rows(db, [day.id for day in days]):
        exercises_by_day[row["plan_day_id"]].append(_plan_exercise_response(row))
    return [
        WorkoutPlanDayResponse(
            id=day.id,
            day_no=day.day_no,
            name=day.name,
            notes=day.notes,
            exercises=exercises_by_day[day.id],
        )
        for day in days
    ]


async def get_plan_template(db: AsyncSession, template_id: uuid.UUID) -> PlanTemplateDetailResponse:
    """Lấy chi tiết giáo án mẫu chưa xoá mềm (mọi trạng thái); không tồn tại hoặc là giáo án cá nhân → 404."""
    row = await crud.get_plan_template_by_id(db, template_id)
    if row is None:
        raise NotFoundError("not_found", "Không tìm thấy giáo án mẫu")
    days = await _load_template_days(db, template_id)
    return PlanTemplateDetailResponse(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        goal_type_id=row["goal_type_id"],
        difficulty=_difficulty(row),
        duration_weeks=row["duration_weeks"],
        status=PlanStatus(row["status"]),
        days=days,
        created_at=audit_service.ensure_utc(row["created_at"]),
        updated_at=audit_service.ensure_utc(row["updated_at"]),
    )


async def validate_references(
    db: AsyncSession, goal_type_id: int | None, difficulty_level_id: int | None
) -> None:
    """Kiểm tra `goal_type_id` và `difficulty_level_id` tồn tại trong bảng tra cứu; thiếu → 422."""
    checks = (
        ("goal_type_id", goal_type_id, "body.fitness_goal_types", "Loại mục tiêu không tồn tại"),
        ("difficulty_level_id", difficulty_level_id, "catalog.difficulty_levels", "Độ khó không tồn tại"),
    )
    details: list[ErrorDetail] = []
    for field, value, table, message in checks:
        if value is not None and not await body_crud.existing_ids(db, table, {value}):
            details.append(ErrorDetail(field=field, message=message, code="invalid_reference"))
    if details:
        raise DataValidationError(details)


async def ensure_published_exercises(db: AsyncSession, days: list[WorkoutPlanDaySchema]) -> None:
    """Đảm bảo mọi `exercise_id` trong `days` đều tồn tại, `published` và chưa xoá mềm; vi phạm → 404."""
    exercise_ids = sorted({exercise.exercise_id for day in days for exercise in day.exercises})
    for exercise_id in exercise_ids:
        if await workout_crud.get_published_exercise(db, exercise_id) is None:
            raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")


async def create_plan_template(
    db: AsyncSession, body: PlanTemplateCreate, ctx: ActionContext
) -> PlanTemplateDetailResponse:
    """Tạo giáo án mẫu hệ thống kèm các buổi và bài tập, ghi audit `plan_template.create` rồi commit."""
    await validate_references(db, body.goal_type_id, body.difficulty_level_id)
    await ensure_published_exercises(db, body.days)

    plan_id = await crud.insert_plan_template(db, body)
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="plan_template.create",
        resource_type="plan_template",
        resource_id=str(plan_id),
        changes={
            "after": {
                "name": body.name,
                "status": body.status.value,
                "goal_type_id": body.goal_type_id,
                "difficulty_level_id": body.difficulty_level_id,
                "duration_weeks": body.duration_weeks,
                "day_count": len(body.days),
            }
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("plan_template_create actor_id=%s target_id=%s", ctx.actor_id, plan_id)
    return await get_plan_template(db, plan_id)


def _admin_summary_item(row: Any) -> PlanTemplateAdminSummaryResponse:
    return PlanTemplateAdminSummaryResponse(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        goal_type_id=row["goal_type_id"],
        difficulty=_difficulty(row),
        duration_weeks=row["duration_weeks"],
        day_count=row["day_count"],
        status=PlanStatus(row["status"]),
        created_at=audit_service.ensure_utc(row["created_at"]),
        updated_at=audit_service.ensure_utc(row["updated_at"]),
    )


def _cursor_of(row: Any) -> dict[str, Any]:
    return {"created_at": audit_service.ensure_utc(row["created_at"]).isoformat(), "id": str(row["id"])}


async def _list_plan_templates_by_status(
    db: AsyncSession, query: PlanTemplateListQuery, status: PlanStatus
) -> Page[PlanTemplateAdminSummaryResponse]:
    after = decode_keyset_cursor(query.cursor, "created_at")
    template_filter = crud.PlanTemplateAdminFilter(
        status=status,
        goal_type_id=query.goal_type_id,
        difficulty_level_id=query.difficulty_level_id,
    )
    rows = await crud.list_plan_templates_for_admin(
        db, template_filter, after=after, limit=query.limit + 1
    )
    return build_page(rows, query.limit, _admin_summary_item, _cursor_of)


async def list_plan_templates(
    db: AsyncSession, current: CurrentUser, query: PlanTemplateListQuery
) -> Page[PlanTemplateAdminSummaryResponse] | Page[PlanTemplateSummaryResponse]:
    """Liệt kê giáo án mẫu: không có `status` đi luồng công khai; có `status` yêu cầu `plan_template:manage`."""
    if query.status is None:
        return await plan_template_service.list_plan_templates(db, query)
    if "plan_template:manage" not in await permission_service.get_permissions(db, current.id):
        raise PermissionDeniedError()
    return await _list_plan_templates_by_status(db, query, query.status)

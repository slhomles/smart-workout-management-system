"""Nghiệp vụ cập nhật và xoá mềm giáo án mẫu (`/plan-templates`, module `be-admin-catalog-refs`).

Tách khỏi `plan_template_admin_service.py` để giữ mỗi file ứng dụng ≤ 300 dòng (coding-standards §1).
"""

import logging
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.crud import plan_template_admin as crud
from app.crud import workout_plan as workout_plan_crud
from app.models.enums import PlanStatus
from app.models.training import WorkoutPlanDay
from app.schemas.plan_template_admin import PlanTemplateDetailResponse, PlanTemplateUpdate
from app.schemas.workout_routine import WorkoutPlanDaySchema
from app.services import audit_service, plan_template_admin_service
from app.services.equipment_admin_service import ActionContext

logger = logging.getLogger("app.plan_template_admin")
_PLAN_SCALAR_FIELDS = ("name", "description", "goal_type_id", "difficulty_level_id", "duration_weeks", "status")


def _iso_utc(dt: datetime) -> str:
    return audit_service.ensure_utc(dt).isoformat().replace("+00:00", "Z")


def _diff_plan_scalars(
    current: Any, body: PlanTemplateUpdate
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    params: dict[str, Any] = {}
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    for key in _PLAN_SCALAR_FIELDS:
        if key not in body.model_fields_set:
            continue
        raw_new = getattr(body, key)
        new_val = raw_new.value if isinstance(raw_new, PlanStatus) else raw_new
        old_val = current[key]
        params[key] = new_val
        if old_val != new_val:
            before[key] = old_val
            after[key] = new_val
    return params, before, after


async def _prepare_days_update(
    db: AsyncSession, template_id: uuid.UUID, days: list[WorkoutPlanDaySchema]
) -> list[WorkoutPlanDay]:
    await plan_template_admin_service.ensure_published_exercises(db, days)
    existing_days = await workout_plan_crud.list_plan_days(db, [template_id])
    cut_day_ids = [day.id for day in existing_days if day.day_no > len(days)]
    if cut_day_ids and await crud.has_scheduled_workouts_for_plan_days(db, cut_day_ids):
        raise ConflictError("conflict", "Không thể cắt bớt buổi đang được người dùng xếp lịch")
    return existing_days


async def update_plan_template(
    db: AsyncSession, template_id: uuid.UUID, body: PlanTemplateUpdate, ctx: ActionContext
) -> PlanTemplateDetailResponse:
    """Cập nhật một phần giáo án mẫu (giữ id buổi theo `day_no`) và ghi audit `plan_template.update`."""
    current = await crud.get_plan_template_by_id(db, template_id)
    if current is None:
        raise NotFoundError("not_found", "Không tìm thấy giáo án mẫu")

    fields = body.model_fields_set
    await plan_template_admin_service.validate_references(
        db,
        body.goal_type_id if "goal_type_id" in fields else None,
        body.difficulty_level_id if "difficulty_level_id" in fields else None,
    )
    existing_days: list[WorkoutPlanDay] | None = None
    if "days" in fields and body.days is not None:
        existing_days = await _prepare_days_update(db, template_id, body.days)

    scalar_params, before, after = _diff_plan_scalars(current, body)
    await crud.update_plan_template_fields(db, template_id, scalar_params)
    if existing_days is not None and body.days is not None:
        before["day_count"] = len(existing_days)
        after["day_count"] = len(body.days)
        await crud.replace_plan_template_days(db, template_id, existing_days, body.days)

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="plan_template.update",
        resource_type="plan_template",
        resource_id=str(template_id),
        changes={"before": before, "after": after},
        request=ctx.request,
    )
    await db.commit()
    logger.info("plan_template_update actor_id=%s target_id=%s", ctx.actor_id, template_id)
    return await plan_template_admin_service.get_plan_template(db, template_id)


async def delete_plan_template(db: AsyncSession, template_id: uuid.UUID, ctx: ActionContext) -> None:
    """Xoá mềm giáo án mẫu (`owner_user_id IS NULL`) chưa xoá và ghi audit `plan_template.delete`."""
    deleted_at = await crud.soft_delete_plan_template(db, template_id)
    if deleted_at is None:
        raise NotFoundError("not_found", "Không tìm thấy giáo án mẫu")

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="plan_template.delete",
        resource_type="plan_template",
        resource_id=str(template_id),
        changes={"before": {"deleted_at": None}, "after": {"deleted_at": _iso_utc(deleted_at)}},
        request=ctx.request,
    )
    await db.commit()
    logger.info("plan_template_delete actor_id=%s target_id=%s", ctx.actor_id, template_id)

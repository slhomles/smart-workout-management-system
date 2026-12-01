"""Nghiệp vụ biên tập bài tập cho quản trị viên và biên tập viên (be-admin-exercises)."""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, TypeVar

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.exceptions import ConflictError, DataValidationError, NotFoundError
from app.crud import catalog as catalog_crud
from app.crud import exercise_admin as crud
from app.models.enums import ContentStatus
from app.schemas.base import ErrorDetail
from app.schemas.catalog import (
    DifficultySchema,
    ExerciseEquipmentSchema,
    ExerciseInstructionSchema,
    ExerciseMediaSchema,
    ExerciseMistakeSchema,
    ExerciseMuscleSchema,
)
from app.schemas.exercise_admin import (
    ExerciseAdminResponse,
    ExerciseAlternativeItem,
    ExerciseCreate,
    ExerciseUpdate,
)
from app.services import audit_service
from app.services import exercise_admin_patch as patch_helper

logger = logging.getLogger("app.exercise_admin")
_SchemaT = TypeVar("_SchemaT", bound=BaseModel)


@dataclass(frozen=True)
class ActionContext:
    """Ngữ cảnh người thao tác và request dùng để ghi nhận `updated_by` và `auth.audit_logs`."""

    actor_id: uuid.UUID
    request: Request


def _ensure_utc(dt: datetime) -> datetime:
    """Đảm bảo datetime mang múi giờ UTC để Pydantic serialize hậu tố `Z`."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _models(schema: type[_SchemaT], rows: list[Any]) -> list[_SchemaT]:
    return [schema.model_validate(dict(row)) for row in rows]


def _difficulty(row: Any) -> DifficultySchema:
    return DifficultySchema(
        id=row["difficulty_id"],
        code=row["difficulty_code"],
        name=row["difficulty_name"],
        rank=row["difficulty_rank"],
    )


async def build_admin_response_from_row(db: AsyncSession, row: Any) -> ExerciseAdminResponse:
    """Dựng `ExerciseAdminResponse` đầy đủ từ một dòng bài tập kèm toàn bộ bảng con."""
    exercise_id = row["id"]
    published_at = _ensure_utc(row["published_at"]) if row["published_at"] is not None else None
    return ExerciseAdminResponse(
        id=exercise_id,
        slug=row["slug"],
        name=row["name"],
        name_en=row["name_en"],
        description=row["description"],
        category=row["category"],
        mechanic=row["mechanic"],
        force_type=row["force_type"],
        is_unilateral=row["is_unilateral"],
        met_value=row["met_value"],
        supports_ai_tracking=row["supports_ai_tracking"],
        difficulty=_difficulty(row),
        muscles=_models(ExerciseMuscleSchema, await catalog_crud.list_exercise_muscles(db, exercise_id)),
        equipment=_models(ExerciseEquipmentSchema, await catalog_crud.list_exercise_equipment(db, exercise_id)),
        instructions=_models(
            ExerciseInstructionSchema, await catalog_crud.list_exercise_instructions(db, exercise_id)
        ),
        mistakes=_models(ExerciseMistakeSchema, await catalog_crud.list_exercise_mistakes(db, exercise_id)),
        media=_models(ExerciseMediaSchema, await catalog_crud.list_exercise_media(db, exercise_id)),
        status=row["status"],
        published_at=published_at,
        created_at=_ensure_utc(row["created_at"]),
        updated_at=_ensure_utc(row["updated_at"]),
        alternatives=_models(ExerciseAlternativeItem, await crud.list_curated_alternatives(db, exercise_id)),
    )


async def build_admin_response(db: AsyncSession, exercise_id: int) -> ExerciseAdminResponse:
    """Đọc bài tập chưa xoá mềm theo `exercise_id` và trả `ExerciseAdminResponse`; thiếu → 404."""
    row = await crud.get_exercise_for_admin_by_id(db, exercise_id)
    if row is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")
    return await build_admin_response_from_row(db, row)


def _create_params(body: ExerciseCreate) -> dict[str, Any]:
    return {
        "slug": body.slug,
        "name": body.name,
        "name_en": body.name_en,
        "description": body.description,
        "difficulty_level_id": body.difficulty_level_id,
        "category": body.category.value,
        "mechanic": body.mechanic.value if body.mechanic is not None else None,
        "force_type": body.force_type.value if body.force_type is not None else None,
        "is_unilateral": body.is_unilateral,
        "met_value": body.met_value,
        "supports_ai_tracking": body.supports_ai_tracking,
    }


async def create_exercise(
    db: AsyncSession, body: ExerciseCreate, actor_id: uuid.UUID, request: Request
) -> ExerciseAdminResponse:
    """Tạo bài tập mới ở trạng thái `draft`, ghi audit trong cùng transaction và trả chi tiết quản trị."""
    if not await crud.difficulty_exists(db, body.difficulty_level_id):
        raise DataValidationError(
            [ErrorDetail(field="difficulty_level_id", message="Mức độ khó không tồn tại", code="invalid_reference")]
        )
    if await crud.slug_exists(db, body.slug):
        raise ConflictError(message="Slug bài tập đã tồn tại")

    exercise_id = await crud.insert_exercise(db, _create_params(body), actor_id=actor_id)
    await audit_service.record(
        db,
        actor=actor_id,
        action="exercise.create",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={
            "after": {
                "slug": body.slug,
                "name": body.name,
                "status": ContentStatus.DRAFT.value,
                "difficulty_level_id": body.difficulty_level_id,
                "category": body.category.value,
            }
        },
        request=request,
    )
    await db.commit()
    logger.info("exercise_create actor_id=%s target_id=%s", actor_id, exercise_id)
    return await build_admin_response(db, exercise_id)


async def update_exercise(
    db: AsyncSession, exercise_id: int, body: ExerciseUpdate, ctx: ActionContext
) -> ExerciseAdminResponse:
    """Cập nhật một phần bài tập, thay các bảng con có mặt, ghi audit diff và trả chi tiết quản trị."""
    current = await crud.get_exercise_for_admin_by_id(db, exercise_id)
    if current is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")

    await patch_helper.validate_update_references(db, exercise_id, body)
    await patch_helper.validate_update_conflicts(db, current, body)

    scalar_params, before, after = patch_helper.diff_scalars(current, body)
    await crud.update_exercise_fields(db, exercise_id, scalar_params, actor_id=ctx.actor_id)

    diff = (before, after)
    await patch_helper.apply_muscles_and_equipment(db, exercise_id, body, diff)
    await patch_helper.apply_instructions_and_alternatives(db, exercise_id, body, diff)
    if "mistakes" in body.model_fields_set and body.mistakes is not None:
        await patch_helper.apply_mistakes(db, exercise_id, body.mistakes, diff)

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="exercise.update",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={"before": before, "after": after},
        request=ctx.request,
    )
    await db.commit()
    logger.info("exercise_update actor_id=%s target_id=%s", ctx.actor_id, exercise_id)
    return await build_admin_response(db, exercise_id)


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return _ensure_utc(dt).isoformat().replace("+00:00", "Z")


async def _ensure_publish_prerequisites(db: AsyncSession, exercise_id: int) -> None:
    has_primary_muscle, has_instruction = await crud.has_publish_prerequisites(db, exercise_id)
    details: list[ErrorDetail] = []
    if not has_primary_muscle:
        details.append(
            ErrorDetail(
                field="muscles",
                message="Bài tập cần có ít nhất 1 nhóm cơ chính (primary) trước khi xuất bản",
                code="publish_requirement",
            )
        )
    if not has_instruction:
        details.append(
            ErrorDetail(
                field="instructions",
                message="Bài tập cần có ít nhất 1 bước hướng dẫn trước khi xuất bản",
                code="publish_requirement",
            )
        )
    if details:
        raise DataValidationError(details)


async def delete_exercise(db: AsyncSession, exercise_id: int, ctx: ActionContext) -> None:
    """Xoá mềm bài tập chưa bị xoá và ghi audit `exercise.delete` trong cùng transaction."""
    deleted_at = await crud.soft_delete_exercise(db, exercise_id, actor_id=ctx.actor_id)
    if deleted_at is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")

    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="exercise.delete",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={"before": {"deleted_at": None}, "after": {"deleted_at": _iso_utc(deleted_at)}},
        request=ctx.request,
    )
    await db.commit()
    logger.info("exercise_delete actor_id=%s target_id=%s", ctx.actor_id, exercise_id)


async def publish_exercise(
    db: AsyncSession, exercise_id: int, ctx: ActionContext
) -> ExerciseAdminResponse:
    """Chuyển bài tập sang `published`, giữ mốc `published_at` lần đầu, ghi audit và trả chi tiết quản trị."""
    current = await crud.get_exercise_for_admin_by_id(db, exercise_id)
    if current is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")

    await _ensure_publish_prerequisites(db, exercise_id)
    new_published_at = await crud.set_exercise_status(
        db, exercise_id, ContentStatus.PUBLISHED.value, actor_id=ctx.actor_id
    )
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="exercise.publish",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={
            "before": {"status": str(current["status"]), "published_at": _iso_utc(current["published_at"])},
            "after": {"status": ContentStatus.PUBLISHED.value, "published_at": _iso_utc(new_published_at)},
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("exercise_publish actor_id=%s target_id=%s", ctx.actor_id, exercise_id)
    return await build_admin_response(db, exercise_id)


async def archive_exercise(
    db: AsyncSession, exercise_id: int, ctx: ActionContext
) -> ExerciseAdminResponse:
    """Chuyển bài tập sang `archived`, giữ nguyên `published_at`, ghi audit và trả chi tiết quản trị."""
    current = await crud.get_exercise_for_admin_by_id(db, exercise_id)
    if current is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")

    await crud.set_exercise_status(db, exercise_id, ContentStatus.ARCHIVED.value, actor_id=ctx.actor_id)
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="exercise.archive",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={
            "before": {"status": str(current["status"])},
            "after": {"status": ContentStatus.ARCHIVED.value},
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("exercise_archive actor_id=%s target_id=%s", ctx.actor_id, exercise_id)
    return await build_admin_response(db, exercise_id)

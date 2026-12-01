"""Helper nội bộ cho thao tác PATCH bài tập: kiểm tra tham chiếu/xung đột, ghi bảng con và tính diff audit."""

from decimal import Decimal
from enum import Enum
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, DataValidationError
from app.crud import catalog as catalog_crud
from app.crud import exercise_admin as crud
from app.schemas.base import ErrorDetail
from app.schemas.exercise_admin import ExerciseMistakeInput, ExerciseUpdate

_SCALAR_ROW_KEY: dict[str, str] = {
    "slug": "slug",
    "name": "name",
    "name_en": "name_en",
    "description": "description",
    "difficulty_level_id": "difficulty_id",
    "category": "category",
    "mechanic": "mechanic",
    "force_type": "force_type",
    "is_unilateral": "is_unilateral",
    "met_value": "met_value",
    "supports_ai_tracking": "supports_ai_tracking",
}

AuditDiff = tuple[dict[str, Any], dict[str, Any]]


def _invalid_ref(field: str, message: str) -> DataValidationError:
    return DataValidationError([ErrorDetail(field=field, message=message, code="invalid_reference")])


def _norm_scalar(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, Enum):
        return value.value
    return value


async def _validate_difficulty_ref(db: AsyncSession, body: ExerciseUpdate) -> None:
    if "difficulty_level_id" not in body.model_fields_set or body.difficulty_level_id is None:
        return
    if not await crud.difficulty_exists(db, body.difficulty_level_id):
        raise _invalid_ref("difficulty_level_id", "Mức độ khó không tồn tại")


async def _validate_muscle_refs(db: AsyncSession, body: ExerciseUpdate) -> None:
    if "muscles" not in body.model_fields_set or not body.muscles:
        return
    ids = [item.muscle_group_id for item in body.muscles]
    if len(await crud.find_existing_muscle_group_ids(db, ids)) != len(ids):
        raise _invalid_ref("muscles", "Có nhóm cơ không tồn tại")


async def _validate_equipment_refs(db: AsyncSession, body: ExerciseUpdate) -> None:
    if "equipment" not in body.model_fields_set or not body.equipment:
        return
    ids = [item.equipment_id for item in body.equipment]
    if len(await crud.find_existing_equipment_ids(db, ids)) != len(ids):
        raise _invalid_ref("equipment", "Có thiết bị không tồn tại hoặc đã bị xoá")


async def _validate_alternative_refs(db: AsyncSession, exercise_id: int, body: ExerciseUpdate) -> None:
    if "alternatives" not in body.model_fields_set or not body.alternatives:
        return
    alt_ids = [item.alternative_exercise_id for item in body.alternatives]
    if exercise_id in alt_ids:
        raise _invalid_ref("alternatives", "Bài tập không thể thay thế chính nó")
    if len(await crud.find_existing_exercise_ids(db, alt_ids)) != len(alt_ids):
        raise _invalid_ref("alternatives", "Bài tập thay thế không tồn tại hoặc đã bị xoá")


async def validate_update_references(db: AsyncSession, exercise_id: int, body: ExerciseUpdate) -> None:
    """Kiểm tra mọi khoá ngoại/tham chiếu trong payload PATCH tồn tại và chưa xoá mềm; sai → 422."""
    await _validate_difficulty_ref(db, body)
    await _validate_muscle_refs(db, body)
    await _validate_equipment_refs(db, body)
    await _validate_alternative_refs(db, exercise_id, body)


async def validate_update_conflicts(db: AsyncSession, current: Any, body: ExerciseUpdate) -> None:
    """Kiểm tra xung đột duy nhất (slug, mã lỗi thuộc bài khác); trùng → 409 `conflict`."""
    fields = body.model_fields_set
    if "slug" in fields and body.slug is not None and body.slug != current["slug"]:
        if await crud.slug_exists(db, body.slug):
            raise ConflictError(message="Slug bài tập đã tồn tại")

    if "mistakes" in fields and body.mistakes:
        codes = [item.code for item in body.mistakes]
        if await crud.has_conflicting_mistake_codes(db, int(current["id"]), codes):
            raise ConflictError(message="Mã lỗi sai đã thuộc về bài tập khác")


def diff_scalars(current: Any, body: ExerciseUpdate) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Tách tham số UPDATE scalar và cặp `(before, after)` chỉ gồm trường thực sự đổi."""
    params: dict[str, Any] = {}
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    for key in body.model_fields_set:
        row_key = _SCALAR_ROW_KEY.get(key)
        if row_key is None:
            continue
        new_val = _norm_scalar(getattr(body, key))
        old_val = _norm_scalar(current[row_key])
        params[key] = new_val
        if old_val != new_val:
            before[key] = old_val
            after[key] = new_val
    return params, before, after


async def _apply_muscles(db: AsyncSession, exercise_id: int, body: ExerciseUpdate, diff: AuditDiff) -> None:
    if "muscles" not in body.model_fields_set or body.muscles is None:
        return
    before, after = diff
    old_rows = await catalog_crud.list_exercise_muscles(db, exercise_id)
    old_val: list[dict[str, Any]] = [
        {
            "muscle_group_id": int(r["muscle_group_id"]),
            "role": str(r["role"]),
            "activation_ratio": float(r["activation_ratio"]),
        }
        for r in old_rows
    ]
    new_val: list[dict[str, Any]] = [
        {
            "muscle_group_id": m.muscle_group_id,
            "role": m.role.value,
            "activation_ratio": float(m.activation_ratio),
        }
        for m in body.muscles
    ]
    old_val.sort(key=lambda item: int(item["muscle_group_id"]))
    new_val.sort(key=lambda item: int(item["muscle_group_id"]))
    if old_val != new_val:
        before["muscles"], after["muscles"] = old_val, new_val
    await crud.replace_exercise_muscles(db, exercise_id, new_val)


async def _apply_equipment(db: AsyncSession, exercise_id: int, body: ExerciseUpdate, diff: AuditDiff) -> None:
    if "equipment" not in body.model_fields_set or body.equipment is None:
        return
    before, after = diff
    old_rows = await catalog_crud.list_exercise_equipment(db, exercise_id)
    old_val: list[dict[str, Any]] = [
        {"equipment_id": int(r["equipment_id"]), "is_optional": bool(r["is_optional"])} for r in old_rows
    ]
    new_val: list[dict[str, Any]] = [
        {"equipment_id": e.equipment_id, "is_optional": e.is_optional} for e in body.equipment
    ]
    old_val.sort(key=lambda item: int(item["equipment_id"]))
    new_val.sort(key=lambda item: int(item["equipment_id"]))
    if old_val != new_val:
        before["equipment"], after["equipment"] = old_val, new_val
    await crud.replace_exercise_equipment(db, exercise_id, new_val)


async def apply_muscles_and_equipment(
    db: AsyncSession, exercise_id: int, body: ExerciseUpdate, diff: AuditDiff
) -> None:
    """Cập nhật bảng con `muscles` và `equipment` (nếu có trong payload) và ghi diff audit khi đổi."""
    await _apply_muscles(db, exercise_id, body, diff)
    await _apply_equipment(db, exercise_id, body, diff)


async def _apply_instructions(db: AsyncSession, exercise_id: int, body: ExerciseUpdate, diff: AuditDiff) -> None:
    if "instructions" not in body.model_fields_set or body.instructions is None:
        return
    before, after = diff
    old_rows = await catalog_crud.list_exercise_instructions(db, exercise_id)
    old_val = [str(r["content"]) for r in old_rows]
    new_val = list(body.instructions)
    if old_val != new_val:
        before["instructions"], after["instructions"] = old_val, new_val
    await crud.replace_exercise_instructions(db, exercise_id, new_val)


async def _apply_alternatives(db: AsyncSession, exercise_id: int, body: ExerciseUpdate, diff: AuditDiff) -> None:
    if "alternatives" not in body.model_fields_set or body.alternatives is None:
        return
    before, after = diff
    old_rows = await crud.list_curated_alternatives(db, exercise_id)
    old_cmp = sorted((int(r["exercise_id"]), r["note"]) for r in old_rows)
    new_cmp = sorted((a.alternative_exercise_id, a.note) for a in body.alternatives)
    if old_cmp != new_cmp:
        before["alternatives"] = [int(r["exercise_id"]) for r in old_rows]
        after["alternatives"] = [a.alternative_exercise_id for a in body.alternatives]
    rows = [{"alternative_exercise_id": a.alternative_exercise_id, "note": a.note} for a in body.alternatives]
    await crud.replace_exercise_alternatives(db, exercise_id, rows)


async def apply_instructions_and_alternatives(
    db: AsyncSession, exercise_id: int, body: ExerciseUpdate, diff: AuditDiff
) -> None:
    """Cập nhật bảng con `instructions` và `alternatives` (nếu có trong payload) và ghi diff audit khi đổi."""
    await _apply_instructions(db, exercise_id, body, diff)
    await _apply_alternatives(db, exercise_id, body, diff)


def _mistake_to_payload(item: ExerciseMistakeInput) -> dict[str, Any]:
    return {
        "code": item.code,
        "title": item.title,
        "description": item.description,
        "correction_cue": item.correction_cue,
        "at_risk_joint": item.at_risk_joint.value if item.at_risk_joint is not None else None,
        "ai_detectable": item.is_ai_detectable,
        "display_order": item.display_order,
    }


async def apply_mistakes(
    db: AsyncSession, exercise_id: int, mistakes: list[ExerciseMistakeInput], diff: AuditDiff
) -> None:
    """Đồng bộ bảng `catalog.exercise_mistakes` theo `code` giữ nguyên `id` và ghi diff gọn khi có thay đổi."""
    before, after = diff
    old_rows = await catalog_crud.list_exercise_mistakes(db, exercise_id)
    old_cmp = sorted(
        (
            r["code"], r["title"], r["description"], r["correction_cue"],
            r["at_risk_joint"], bool(r["is_ai_detectable"]), int(r["display_order"]),
        )
        for r in old_rows
    )
    new_cmp = sorted(
        (
            m.code, m.title, m.description, m.correction_cue,
            m.at_risk_joint.value if m.at_risk_joint is not None else None,
            m.is_ai_detectable, m.display_order,
        )
        for m in mistakes
    )
    if old_cmp != new_cmp:
        before["mistakes"] = [{"code": r["code"], "title": r["title"]} for r in old_rows]
        after["mistakes"] = [{"code": m.code, "title": m.title} for m in mistakes]

    existing_by_code = {str(r["code"]): int(r["id"]) for r in old_rows}
    await crud.sync_exercise_mistakes(db, exercise_id, existing_by_code, [_mistake_to_payload(m) for m in mistakes])

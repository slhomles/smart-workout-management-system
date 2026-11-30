"""Integration test module biên tập bài tập (be-admin-exercises) trên PostgreSQL thật, rollback sau mỗi test."""

import uuid
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import persona_id

EXERCISES_URL = "/api/v1/exercises"
EDITOR_UUID = uuid.UUID(persona_id(2))


def _err(res: Response, status: int, code: str) -> dict[str, Any]:
    """Kiểm tra format lỗi chuẩn và trả về object `error`."""
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "details", "request_id"}
    assert body["error"]["code"] == code
    return body["error"]


async def _difficulty_id(db: AsyncSession, code: str) -> int:
    """Đọc ID mức độ khó từ `catalog.difficulty_levels` theo `code`."""
    value = await db.scalar(text("SELECT id FROM catalog.difficulty_levels WHERE code = :code"), {"code": code})
    assert value is not None, f"không có difficulty_levels.code='{code}' trong seed"
    return int(value)


async def _exercise_id(db: AsyncSession, slug: str) -> int:
    """Đọc ID bài tập từ `catalog.exercises` theo `slug` (kể cả bài đã xoá mềm)."""
    value = await db.scalar(text("SELECT id FROM catalog.exercises WHERE slug = :slug"), {"slug": slug})
    assert value is not None, f"không có exercises.slug='{slug}' trong seed"
    return int(value)


async def _count_exercises(db: AsyncSession) -> int:
    """Đếm tổng số dòng hiện có trong `catalog.exercises`."""
    value = await db.scalar(text("SELECT count(*) FROM catalog.exercises"))
    return int(value or 0)


async def _count_audit(
    db: AsyncSession, action: str | None = None, resource_id: str | None = None
) -> int:
    """Đếm số dòng `auth.audit_logs` với `resource_type='exercise'` theo bộ lọc tuỳ chọn."""
    sql = "SELECT count(*) FROM auth.audit_logs WHERE resource_type = 'exercise'"
    params: dict[str, Any] = {}
    if action is not None:
        sql += " AND action = :action"
        params["action"] = action
    if resource_id is not None:
        sql += " AND resource_id = :resource_id"
        params["resource_id"] = resource_id
    value = await db.scalar(text(sql), params)
    return int(value or 0)


async def _latest_audit(db: AsyncSession, resource_id: str) -> Any:
    """Lấy dòng `auth.audit_logs` mới nhất của bài tập theo `resource_id`."""
    sql = """
    SELECT id, actor_user_id, action, resource_type, resource_id, changes, created_at
    FROM auth.audit_logs
    WHERE resource_type = 'exercise' AND resource_id = :resource_id
    ORDER BY id DESC
    LIMIT 1
    """
    return (await db.execute(text(sql), {"resource_id": resource_id})).mappings().first()


def _valid_create_payload(beginner_id: int) -> dict[str, Any]:
    return {
        "slug": "test-new-exercise",
        "name": "[TEST] Bài mới",
        "difficulty_level_id": beginner_id,
        "mechanic": "compound",
        "met_value": 4.0,
    }


def _build_invalid_payload(beginner_id: int, overrides: dict[str, Any]) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "slug": "test-invalid-exercise",
        "name": "[TEST] Bài không hợp lệ",
        "difficulty_level_id": beginner_id,
    }
    omit_key = overrides.get("_omit")
    payload.update({key: value for key, value in overrides.items() if key != "_omit"})
    if omit_key is not None:
        payload.pop(omit_key, None)
    return payload


# --- POST /api/v1/exercises ---
@pytest.mark.tc("ADEX-01")
async def test_create_exercise_editor_valid_returns_201_and_draft_body(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    beginner_id = await _difficulty_id(db, "beginner")
    res = await client.post(
        EXERCISES_URL, json=_valid_create_payload(beginner_id), headers=await auth_headers("editor")
    )
    assert res.status_code == 201, res.text
    body = res.json()

    exercise_id = body["id"]
    assert type(exercise_id) is int
    assert res.headers["Location"] == f"/api/v1/exercises/{exercise_id}"
    expected = {
        "slug": "test-new-exercise",
        "name": "[TEST] Bài mới",
        "status": "draft",
        "published_at": None,
        "category": "strength",
        "mechanic": "compound",
        "is_unilateral": False,
        "met_value": 4.0,
        "muscles": [],
        "equipment": [],
        "instructions": [],
        "mistakes": [],
        "media": [],
        "alternatives": [],
    }
    assert {key: body[key] for key in expected} == expected
    assert body["difficulty"]["code"] == "beginner"
    assert (body["created_at"].endswith("Z"), body["updated_at"].endswith("Z")) == (True, True)


@pytest.mark.tc("ADEX-01")
async def test_create_exercise_editor_valid_persists_db_columns_and_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    beginner_id = await _difficulty_id(db, "beginner")
    audit_before = await _count_audit(db, action="exercise.create")
    res = await client.post(
        EXERCISES_URL, json=_valid_create_payload(beginner_id), headers=await auth_headers("editor")
    )
    assert res.status_code == 201, res.text
    exercise_id = res.json()["id"]

    row = (
        await db.execute(
            text("SELECT created_by, updated_by, deleted_at FROM catalog.exercises WHERE id = :id"),
            {"id": exercise_id},
        )
    ).mappings().first()
    assert dict(row) == {"created_by": EDITOR_UUID, "updated_by": EDITOR_UUID, "deleted_at": None}

    assert await _count_audit(db, action="exercise.create") == audit_before + 1
    assert await _count_audit(db, action="exercise.create", resource_id=str(exercise_id)) == 1
    audit = await _latest_audit(db, str(exercise_id))
    assert (audit["action"], audit["actor_user_id"]) == ("exercise.create", EDITOR_UUID)
    assert (audit["changes"]["after"]["slug"], audit["changes"]["after"]["status"]) == (
        "test-new-exercise",
        "draft",
    )


@pytest.mark.tc("ADEX-02")
@pytest.mark.parametrize("duplicate_slug", ["dumbbell-row", "test-deleted-exercise"])
async def test_create_exercise_duplicate_slug_returns_409_conflict(
    client: AsyncClient, db: AsyncSession, auth_headers, duplicate_slug: str
):
    beginner_id = await _difficulty_id(db, "beginner")
    count_before = await _count_exercises(db)
    audit_before = await _count_audit(db, action="exercise.create")

    res = await client.post(
        EXERCISES_URL,
        json={"slug": duplicate_slug, "name": "[TEST] Trùng slug", "difficulty_level_id": beginner_id},
        headers=await auth_headers("editor"),
    )
    _err(res, 409, "conflict")
    assert await _count_exercises(db) == count_before
    assert await _count_audit(db, action="exercise.create") == audit_before


@pytest.mark.tc("ADEX-03")
@pytest.mark.parametrize(
    "case",
    [
        ({"_omit": "name"}, "name"),
        ({"slug": "Bad Slug"}, "slug"),
        ({"met_value": 30}, "met_value"),
        ({"difficulty_level_id": 9999}, "difficulty_level_id"),
        ({"status": "published"}, "status"),
        ({"category": "yoga"}, "category"),
        ({"name": "   "}, "name"),
    ],
    ids=[
        "missing_name",
        "bad_slug",
        "met_value_out_of_range",
        "nonexistent_difficulty",
        "forbidden_status",
        "invalid_category",
        "blank_name",
    ],
)
async def test_create_exercise_invalid_payload_returns_422_validation_error(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[dict[str, Any], str]
):
    overrides, expected_field = case
    beginner_id = await _difficulty_id(db, "beginner")
    count_before = await _count_exercises(db)
    audit_before = await _count_audit(db, action="exercise.create")
    payload = _build_invalid_payload(beginner_id, overrides)

    res = await client.post(EXERCISES_URL, json=payload, headers=await auth_headers("editor"))
    err = _err(res, 422, "validation_error")
    fields = [detail["field"] for detail in err["details"]]
    assert expected_field in fields, f"mong đợi field '{expected_field}' trong {fields}"
    assert await _count_exercises(db) == count_before
    assert await _count_audit(db, action="exercise.create") == audit_before


async def test_create_exercise_unauthenticated_returns_401(client: AsyncClient, db: AsyncSession):
    beginner_id = await _difficulty_id(db, "beginner")
    count_before = await _count_exercises(db)

    res = await client.post(
        EXERCISES_URL,
        json={"slug": "test-unauth-exercise", "name": "[TEST] Không token", "difficulty_level_id": beginner_id},
    )
    _err(res, 401, "token_invalid")
    assert res.headers.get("WWW-Authenticate") == "Bearer"
    assert await _count_exercises(db) == count_before


async def test_create_exercise_demo_missing_permission_returns_403(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    beginner_id = await _difficulty_id(db, "beginner")
    count_before = await _count_exercises(db)
    audit_before = await _count_audit(db, action="exercise.create")

    res = await client.post(
        EXERCISES_URL,
        json={"slug": "test-forbidden-exercise", "name": "[TEST] Thiếu quyền", "difficulty_level_id": beginner_id},
        headers=await auth_headers("demo"),
    )
    _err(res, 403, "permission_denied")
    assert await _count_exercises(db) == count_before
    assert await _count_audit(db, action="exercise.create") == audit_before

"""Integration test module biên tập bài tập (be-admin-exercises) trên PostgreSQL thật, rollback sau mỗi test."""

import uuid
from datetime import datetime, timezone
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services import permission_service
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


async def _muscle_group_id(db: AsyncSession, code: str) -> int:
    """Đọc ID nhóm cơ từ `catalog.muscle_groups` theo `code`."""
    value = await db.scalar(text("SELECT id FROM catalog.muscle_groups WHERE code = :code"), {"code": code})
    assert value is not None, f"không có muscle_groups.code='{code}' trong seed"
    return int(value)


async def _equipment_id(db: AsyncSession, code: str) -> int:
    """Đọc ID thiết bị từ `catalog.equipment` theo `code` (kể cả thiết bị đã xoá mềm)."""
    value = await db.scalar(text("SELECT id FROM catalog.equipment WHERE code = :code"), {"code": code})
    assert value is not None, f"không có equipment.code='{code}' trong seed"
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


# --- PATCH /api/v1/exercises/{exercise_id} ---
async def _child_update_payload(db: AsyncSession) -> tuple[int, dict[str, Any]]:
    dumbbell_row_id = await _exercise_id(db, "dumbbell-row")
    lats_id = await _muscle_group_id(db, "lats")
    biceps_id = await _muscle_group_id(db, "biceps")
    dumbbell_id = await _equipment_id(db, "dumbbell")
    payload = {
        "muscles": [
            {"muscle_group_id": lats_id, "role": "primary", "activation_ratio": 1.0},
            {"muscle_group_id": biceps_id, "role": "secondary", "activation_ratio": 0.5},
        ],
        "equipment": [{"equipment_id": dumbbell_id, "is_optional": False}],
        "instructions": ["Bước A", "Bước B"],
        "alternatives": [{"alternative_exercise_id": dumbbell_row_id, "note": "Thay thế"}],
    }
    return dumbbell_row_id, payload


async def _invalid_patch_case(db: AsyncSession, case_name: str) -> tuple[int, dict[str, Any], str | None]:
    draft_id = await _exercise_id(db, "test-draft-exercise")
    deleted_id = await _exercise_id(db, "test-deleted-exercise")
    lats_id = await _muscle_group_id(db, "lats")
    retired_eq_id = await _equipment_id(db, "test_retired_machine")
    cases: dict[str, tuple[dict[str, Any], str | None]] = {
        "empty_body": ({}, None),
        "forbidden_status": ({"status": "published"}, "status"),
        "null_name": ({"name": None}, "name"),
        "null_muscles": ({"muscles": None}, "muscles"),
        "duplicate_muscle_group_id": (
            {
                "muscles": [
                    {"muscle_group_id": lats_id, "role": "primary", "activation_ratio": 1.0},
                    {"muscle_group_id": lats_id, "role": "secondary", "activation_ratio": 0.5},
                ]
            },
            None,
        ),
        "zero_activation_ratio": (
            {"muscles": [{"muscle_group_id": lats_id, "role": "primary", "activation_ratio": 0}]},
            None,
        ),
        "self_alternative": ({"alternatives": [{"alternative_exercise_id": draft_id}]}, None),
        "deleted_alternative": ({"alternatives": [{"alternative_exercise_id": deleted_id}]}, None),
        "retired_equipment": ({"equipment": [{"equipment_id": retired_eq_id, "is_optional": False}]}, None),
        "blank_instruction": ({"instructions": ["  "]}, None),
        "invalid_mistake_code": ({"mistakes": [{"code": "bad code", "title": "Lỗi"}]}, None),
    }
    payload, expected_field = cases[case_name]
    return draft_id, payload, expected_field


@pytest.mark.tc("ADEX-04")
async def test_update_exercise_scalar_fields_returns_200_with_updated_fields(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    payload = {"name": "[TEST] Đã sửa", "name_en": None, "met_value": 5.5}
    res = await client.patch(f"{EXERCISES_URL}/{draft_id}", json=payload, headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text
    body = res.json()

    expected = {
        "name": "[TEST] Đã sửa",
        "name_en": None,
        "met_value": 5.5,
        "status": "draft",
        "slug": "test-draft-exercise",
        "category": "strength",
        "mechanic": "compound",
        "force_type": "push",
    }
    assert {key: body[key] for key in expected} == expected
    assert body["updated_at"].endswith("Z")


@pytest.mark.tc("ADEX-04")
async def test_update_exercise_scalar_fields_persists_db_columns_and_exact_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    updated_at_before = await db.scalar(
        text("SELECT updated_at FROM catalog.exercises WHERE id = :id"), {"id": draft_id}
    )
    audit_before = await _count_audit(db, action="exercise.update", resource_id=str(draft_id))

    payload = {"name": "[TEST] Đã sửa", "name_en": None, "met_value": 5.5}
    res = await client.patch(f"{EXERCISES_URL}/{draft_id}", json=payload, headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text

    after_row = (
        await db.execute(
            text("SELECT updated_by, updated_at FROM catalog.exercises WHERE id = :id"), {"id": draft_id}
        )
    ).mappings().first()
    assert after_row is not None
    assert after_row["updated_by"] == EDITOR_UUID
    assert after_row["updated_at"] > updated_at_before

    assert await _count_audit(db, action="exercise.update", resource_id=str(draft_id)) == audit_before + 1
    audit = await _latest_audit(db, str(draft_id))
    assert (audit["action"], audit["actor_user_id"]) == ("exercise.update", EDITOR_UUID)
    assert audit["changes"] == {
        "before": {"name": "[TEST] Bài tập nháp", "name_en": "Test Draft Exercise", "met_value": 4.0},
        "after": {"name": "[TEST] Đã sửa", "name_en": None, "met_value": 5.5},
    }


def _codes(items: list[dict[str, Any]]) -> list[str]:
    return [item["code"] for item in items]


async def _child_row_counts(db: AsyncSession, exercise_id: int) -> tuple[int, int]:
    muscles = await db.scalar(
        text("SELECT count(*) FROM catalog.exercise_muscles WHERE exercise_id = :id"), {"id": exercise_id}
    )
    instructions = await db.scalar(
        text("SELECT count(*) FROM catalog.exercise_instructions WHERE exercise_id = :id"), {"id": exercise_id}
    )
    return int(muscles or 0), int(instructions or 0)


@pytest.mark.tc("ADEX-05")
async def test_update_exercise_child_collections_replaces_sets_and_clears_instructions(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    dumbbell_row_id, payload = await _child_update_payload(db)
    headers = await auth_headers("editor")

    res1 = await client.patch(f"{EXERCISES_URL}/{draft_id}", json=payload, headers=headers)
    assert res1.status_code == 200, res1.text
    body1 = res1.json()
    assert (_codes(body1["muscles"]), _codes(body1["equipment"])) == (["lats", "biceps"], ["dumbbell"])
    assert body1["instructions"] == [{"step_no": 1, "content": "Bước A"}, {"step_no": 2, "content": "Bước B"}]
    assert body1["alternatives"] == [
        {"exercise_id": dumbbell_row_id, "slug": "dumbbell-row", "name": "Chèo tạ đơn một tay", "note": "Thay thế"}
    ]
    assert await _child_row_counts(db, draft_id) == (2, 2)

    res2 = await client.patch(f"{EXERCISES_URL}/{draft_id}", json={"instructions": []}, headers=headers)
    assert res2.status_code == 200, res2.text
    body2 = res2.json()
    assert (body2["instructions"], _codes(body2["muscles"])) == ([], ["lats", "biceps"])


@pytest.mark.tc("ADEX-05")
async def test_update_exercise_child_collections_records_only_changed_audit_fields(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    _, payload = await _child_update_payload(db)

    res = await client.patch(f"{EXERCISES_URL}/{draft_id}", json=payload, headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text

    audit = await _latest_audit(db, str(draft_id))
    assert audit["action"] == "exercise.update"
    expected_keys = {"muscles", "equipment", "instructions", "alternatives"}
    assert set(audit["changes"]["after"]) == expected_keys
    assert set(audit["changes"]["before"]) == expected_keys


@pytest.mark.tc("ADEX-06")
async def test_update_exercise_mistakes_matches_by_code_preserving_existing_id(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    row_id = await _exercise_id(db, "dumbbell-row")
    old_mistake_id = await db.scalar(
        text("SELECT id FROM catalog.exercise_mistakes WHERE exercise_id = :eid AND code = :code"),
        {"eid": row_id, "code": "DB_ROW_TORSO_ROTATION"},
    )
    payload = {
        "mistakes": [
            {
                "code": "DB_ROW_TORSO_ROTATION",
                "title": "Xoay thân (sửa)",
                "at_risk_joint": "spine",
                "is_ai_detectable": True,
                "display_order": 0,
            },
            {"code": "DB_ROW_TEST_NEW", "title": "Lỗi mới", "display_order": 1},
        ]
    }
    res = await client.patch(f"{EXERCISES_URL}/{row_id}", json=payload, headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text
    mistakes = res.json()["mistakes"]

    assert [m["code"] for m in mistakes] == ["DB_ROW_TORSO_ROTATION", "DB_ROW_TEST_NEW"]
    assert (mistakes[0]["id"], mistakes[0]["title"]) == (int(old_mistake_id), "Xoay thân (sửa)")
    assert (mistakes[1]["is_ai_detectable"], mistakes[1]["at_risk_joint"]) == (False, None)

    removed = await db.scalar(
        text("SELECT count(*) FROM catalog.exercise_mistakes WHERE code = :code"),
        {"code": "DB_ROW_ROUNDED_BACK"},
    )
    assert int(removed or 0) == 0


@pytest.mark.tc("ADEX-07")
@pytest.mark.parametrize(
    "payload",
    [
        {"slug": "dumbbell-row"},
        {"mistakes": [{"code": "SQUAT_BACK_ROUNDING", "title": "x"}]},
    ],
    ids=["duplicate_slug", "mistake_code_from_other_exercise"],
)
async def test_update_exercise_conflict_returns_409_without_mutating_db(
    client: AsyncClient, db: AsyncSession, auth_headers, payload: dict[str, Any]
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    audit_before = await _count_audit(db, action="exercise.update", resource_id=str(draft_id))

    res = await client.patch(
        f"{EXERCISES_URL}/{draft_id}", json=payload, headers=await auth_headers("editor")
    )
    _err(res, 409, "conflict")

    slug_after = await db.scalar(text("SELECT slug FROM catalog.exercises WHERE id = :id"), {"id": draft_id})
    mistake_count = await db.scalar(
        text("SELECT count(*) FROM catalog.exercise_mistakes WHERE exercise_id = :id"), {"id": draft_id}
    )
    assert slug_after == "test-draft-exercise"
    assert int(mistake_count or 0) == 0
    assert await _count_audit(db, action="exercise.update", resource_id=str(draft_id)) == audit_before


@pytest.mark.tc("ADEX-08")
@pytest.mark.parametrize(
    "case_name",
    [
        "empty_body",
        "forbidden_status",
        "null_name",
        "null_muscles",
        "duplicate_muscle_group_id",
        "zero_activation_ratio",
        "self_alternative",
        "deleted_alternative",
        "retired_equipment",
        "blank_instruction",
        "invalid_mistake_code",
    ],
)
async def test_update_exercise_invalid_payload_returns_422_validation_error(
    client: AsyncClient, db: AsyncSession, auth_headers, case_name: str
):
    draft_id, payload, expected_field = await _invalid_patch_case(db, case_name)
    audit_before = await _count_audit(db, action="exercise.update", resource_id=str(draft_id))

    res = await client.patch(f"{EXERCISES_URL}/{draft_id}", json=payload, headers=await auth_headers("editor"))
    err = _err(res, 422, "validation_error")
    assert len(err["details"]) > 0
    if expected_field is not None:
        fields = [detail["field"] for detail in err["details"]]
        assert expected_field in fields, f"mong đợi field '{expected_field}' trong {fields}"

    name_after = await db.scalar(text("SELECT name FROM catalog.exercises WHERE id = :id"), {"id": draft_id})
    assert name_after == "[TEST] Bài tập nháp"
    assert await _count_audit(db, action="exercise.update", resource_id=str(draft_id)) == audit_before


async def test_update_exercise_not_found_returns_404(client: AsyncClient, db: AsyncSession, auth_headers):
    deleted_id = await _exercise_id(db, "test-deleted-exercise")
    headers = await auth_headers("editor")
    for target_id in (999999, deleted_id):
        res = await client.patch(f"{EXERCISES_URL}/{target_id}", json={"name": "Sửa"}, headers=headers)
        _err(res, 404, "exercise_not_found")


async def test_update_exercise_unauthenticated_returns_401(client: AsyncClient, db: AsyncSession):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    res = await client.patch(f"{EXERCISES_URL}/{draft_id}", json={"name": "Không token"})
    _err(res, 401, "token_invalid")
    assert res.headers.get("WWW-Authenticate") == "Bearer"


async def test_update_exercise_demo_missing_permission_returns_403(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    audit_before = await _count_audit(db, action="exercise.update", resource_id=str(draft_id))

    res = await client.patch(
        f"{EXERCISES_URL}/{draft_id}",
        json={"name": "Thiếu quyền"},
        headers=await auth_headers("demo"),
    )
    _err(res, 403, "permission_denied")
    assert await _count_audit(db, action="exercise.update", resource_id=str(draft_id)) == audit_before


# --- DELETE /api/v1/exercises/{exercise_id} + publish + archive ---
async def _exercise_status_and_published_at(db: AsyncSession, exercise_id: int) -> tuple[str, datetime | None]:
    row = (
        await db.execute(
            text("SELECT status::text AS status, published_at FROM catalog.exercises WHERE id = :id"),
            {"id": exercise_id},
        )
    ).mappings().one()
    return str(row["status"]), row["published_at"]


async def _search_slugs(client: AsyncClient, query: str, headers: dict[str, str]) -> list[str]:
    res = await client.get(EXERCISES_URL, params={"q": query}, headers=headers)
    assert res.status_code == 200, res.text
    return [item["slug"] for item in res.json()["data"]]


_NOT_FOUND_CASES: list[tuple[str, str, dict[str, Any] | None, str]] = [
    ("PATCH", "", {"name": "x"}, "missing"),
    ("DELETE", "", None, "missing"),
    ("POST", "/publish", None, "missing"),
    ("POST", "/archive", None, "missing"),
    ("PATCH", "", {"name": "x"}, "deleted"),
    ("DELETE", "", None, "deleted"),
    ("POST", "/publish", None, "deleted"),
    ("POST", "/archive", None, "deleted"),
]


@pytest.mark.tc("ADEX-09")
@pytest.mark.parametrize(
    "case",
    _NOT_FOUND_CASES,
    ids=[f"{t}-{m.lower()}{s.replace('/', '_')}" for m, s, _, t in _NOT_FOUND_CASES],
)
async def test_write_exercise_not_found_or_deleted_returns_404(
    client: AsyncClient,
    db: AsyncSession,
    auth_headers,
    case: tuple[str, str, dict[str, Any] | None, str],
):
    method, suffix, body, target_kind = case
    target_id = 999999 if target_kind == "missing" else await _exercise_id(db, "test-deleted-exercise")
    res = await client.request(
        method,
        f"{EXERCISES_URL}/{target_id}{suffix}",
        json=body,
        headers=await auth_headers("editor"),
    )
    _err(res, 404, "exercise_not_found")


@pytest.mark.tc("ADEX-09")
@pytest.mark.parametrize("raw_id", ["abc", "3000000000"])
async def test_patch_exercise_invalid_path_id_returns_422(
    client: AsyncClient, auth_headers, raw_id: str
):
    res = await client.patch(
        f"{EXERCISES_URL}/{raw_id}",
        json={"name": "x"},
        headers=await auth_headers("editor"),
    )
    err = _err(res, 422, "validation_error")
    fields = [detail["field"] for detail in err["details"]]
    assert "exercise_id" in fields, f"mong đợi field 'exercise_id' trong {fields}"


@pytest.mark.tc("ADEX-10")
async def test_delete_exercise_soft_deletes_records_audit_and_blocks_subsequent_access(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    audit_before = await _count_audit(db, action="exercise.delete", resource_id=str(draft_id))
    headers = await auth_headers("editor")

    res = await client.delete(f"{EXERCISES_URL}/{draft_id}", headers=headers)
    assert (res.status_code, res.content) == (204, b"")

    row = (
        await db.execute(
            text("SELECT deleted_at, updated_by FROM catalog.exercises WHERE id = :id"),
            {"id": draft_id},
        )
    ).mappings().one()
    assert (row["deleted_at"] is not None, row["updated_by"]) == (True, EDITOR_UUID)

    assert await _count_audit(db, action="exercise.delete", resource_id=str(draft_id)) == audit_before + 1
    audit = await _latest_audit(db, str(draft_id))
    assert (
        audit["action"],
        audit["actor_user_id"],
        audit["changes"]["before"]["deleted_at"],
        isinstance(audit["changes"]["after"]["deleted_at"], str),
    ) == ("exercise.delete", EDITOR_UUID, None, True)

    _err(await client.get(f"{EXERCISES_URL}/{draft_id}", headers=headers), 404, "exercise_not_found")
    _err(await client.delete(f"{EXERCISES_URL}/{draft_id}", headers=headers), 404, "exercise_not_found")
    assert await _count_audit(db, action="exercise.delete", resource_id=str(draft_id)) == audit_before + 1


@pytest.mark.tc("ADEX-11")
async def test_publish_draft_exercise_sets_published_records_audit_and_exposes_to_demo(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    audit_before = await _count_audit(db, action="exercise.publish", resource_id=str(draft_id))

    res = await client.post(f"{EXERCISES_URL}/{draft_id}/publish", headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["status"], isinstance(body["published_at"], str), body["published_at"].endswith("Z")) == (
        "published",
        True,
        True,
    )

    assert await _count_audit(db, action="exercise.publish", resource_id=str(draft_id)) == audit_before + 1
    audit = await _latest_audit(db, str(draft_id))
    assert (
        audit["action"],
        audit["actor_user_id"],
        audit["changes"]["before"]["status"],
        audit["changes"]["after"]["status"],
    ) == ("exercise.publish", EDITOR_UUID, "draft", "published")

    demo_headers = await auth_headers("demo")
    detail_res = await client.get(f"{EXERCISES_URL}/test-draft-exercise", headers=demo_headers)
    assert detail_res.status_code == 200, detail_res.text
    assert "test-draft-exercise" in await _search_slugs(client, "test", demo_headers)


@pytest.mark.tc("ADEX-12")
@pytest.mark.parametrize(
    "case",
    [("test-archived-exercise", "archived"), ("dumbbell-row", "published")],
    ids=["archived_to_published", "published_idempotent"],
)
async def test_publish_existing_published_at_preserves_first_timestamp(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[str, str]
):
    slug, expected_before = case
    exercise_id = await _exercise_id(db, slug)
    _, old_published_at = await _exercise_status_and_published_at(db, exercise_id)
    assert old_published_at is not None
    audit_before = await _count_audit(db, action="exercise.publish", resource_id=str(exercise_id))

    res = await client.post(f"{EXERCISES_URL}/{exercise_id}/publish", headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["status"], body["published_at"].endswith("Z")) == ("published", True)
    assert datetime.fromisoformat(body["published_at"]) == old_published_at.astimezone(timezone.utc)

    assert await _count_audit(db, action="exercise.publish", resource_id=str(exercise_id)) == audit_before + 1
    audit = await _latest_audit(db, str(exercise_id))
    assert (
        audit["action"],
        audit["changes"]["before"]["status"],
        audit["changes"]["after"]["status"],
    ) == ("exercise.publish", expected_before, "published")


@pytest.mark.tc("ADEX-13")
async def test_publish_incomplete_exercise_returns_422_without_changing_db_or_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    beginner_id = await _difficulty_id(db, "beginner")
    headers = await auth_headers("editor")
    create_res = await client.post(EXERCISES_URL, json=_valid_create_payload(beginner_id), headers=headers)
    assert create_res.status_code == 201, create_res.text
    new_id = create_res.json()["id"]
    audit_before = await _count_audit(db, action="exercise.publish", resource_id=str(new_id))

    res = await client.post(f"{EXERCISES_URL}/{new_id}/publish", headers=headers)
    err = _err(res, 422, "validation_error")
    fields = {detail["field"] for detail in err["details"]}
    assert {"muscles", "instructions"}.issubset(fields)

    status, published_at = await _exercise_status_and_published_at(db, new_id)
    assert (status, published_at) == ("draft", None)
    assert await _count_audit(db, action="exercise.publish", resource_id=str(new_id)) == audit_before


@pytest.mark.tc("ADEX-14")
async def test_archive_published_exercise_hides_from_demo_and_preserves_published_at(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    row_id = await _exercise_id(db, "dumbbell-row")
    _, old_published_at = await _exercise_status_and_published_at(db, row_id)
    assert old_published_at is not None
    audit_before = await _count_audit(db, action="exercise.archive", resource_id=str(row_id))

    res = await client.post(f"{EXERCISES_URL}/{row_id}/archive", headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["status"], body["published_at"].endswith("Z")) == ("archived", True)
    assert datetime.fromisoformat(body["published_at"]) == old_published_at.astimezone(timezone.utc)

    assert await _count_audit(db, action="exercise.archive", resource_id=str(row_id)) == audit_before + 1
    audit = await _latest_audit(db, str(row_id))
    assert (
        audit["action"],
        audit["actor_user_id"],
        audit["changes"]["before"]["status"],
        audit["changes"]["after"]["status"],
    ) == ("exercise.archive", EDITOR_UUID, "published", "archived")

    demo_headers = await auth_headers("demo")
    _err(await client.get(f"{EXERCISES_URL}/dumbbell-row", headers=demo_headers), 404, "exercise_not_found")
    assert "dumbbell-row" not in await _search_slugs(client, "lung xo", demo_headers)


@pytest.mark.tc("ADEX-15")
async def test_publish_and_archive_without_publish_permission_return_403(
    client: AsyncClient, db: AsyncSession, auth_headers, monkeypatch: pytest.MonkeyPatch
):
    draft_id = await _exercise_id(db, "test-draft-exercise")
    row_id = await _exercise_id(db, "dumbbell-row")
    pub_audit_before = await _count_audit(db, action="exercise.publish", resource_id=str(draft_id))
    arch_audit_before = await _count_audit(db, action="exercise.archive", resource_id=str(row_id))

    async def _without_publish(_db: AsyncSession, _user_id: uuid.UUID) -> set[str]:
        return {"exercise:read", "exercise:update"}

    headers = await auth_headers("editor")
    monkeypatch.setattr(permission_service, "get_permissions", _without_publish)

    _err(await client.post(f"{EXERCISES_URL}/{draft_id}/publish", headers=headers), 403, "permission_denied")
    _err(await client.post(f"{EXERCISES_URL}/{row_id}/archive", headers=headers), 403, "permission_denied")

    draft_status, _ = await _exercise_status_and_published_at(db, draft_id)
    row_status, _ = await _exercise_status_and_published_at(db, row_id)
    assert (draft_status, row_status) == ("draft", "published")
    assert await _count_audit(db, action="exercise.publish", resource_id=str(draft_id)) == pub_audit_before
    assert await _count_audit(db, action="exercise.archive", resource_id=str(row_id)) == arch_audit_before


_STATUS_ENDPOINTS: list[tuple[str, str]] = [("DELETE", ""), ("POST", "/publish"), ("POST", "/archive")]


@pytest.mark.parametrize("endpoint", _STATUS_ENDPOINTS, ids=["delete", "publish", "archive"])
async def test_delete_publish_archive_unauthenticated_returns_401(
    client: AsyncClient, db: AsyncSession, endpoint: tuple[str, str]
):
    method, suffix = endpoint
    draft_id = await _exercise_id(db, "test-draft-exercise")
    res = await client.request(method, f"{EXERCISES_URL}/{draft_id}{suffix}")
    _err(res, 401, "token_invalid")
    assert res.headers.get("WWW-Authenticate") == "Bearer"


@pytest.mark.parametrize("endpoint", _STATUS_ENDPOINTS, ids=["delete", "publish", "archive"])
async def test_delete_publish_archive_demo_missing_permission_returns_403(
    client: AsyncClient, db: AsyncSession, auth_headers, endpoint: tuple[str, str]
):
    method, suffix = endpoint
    draft_id = await _exercise_id(db, "test-draft-exercise")
    audit_before = await _count_audit(db, resource_id=str(draft_id))

    res = await client.request(method, f"{EXERCISES_URL}/{draft_id}{suffix}", headers=await auth_headers("demo"))
    _err(res, 403, "permission_denied")
    assert await _count_audit(db, resource_id=str(draft_id)) == audit_before


# --- GET /api/v1/exercises?status= và GET /api/v1/exercises/{id_or_slug} (theo quyền) ---
EXERCISE_DETAIL_KEYS = {
    "id",
    "slug",
    "name",
    "name_en",
    "description",
    "category",
    "mechanic",
    "force_type",
    "is_unilateral",
    "met_value",
    "supports_ai_tracking",
    "difficulty",
    "muscles",
    "equipment",
    "instructions",
    "mistakes",
    "media",
}
ADMIN_DETAIL_KEYS = EXERCISE_DETAIL_KEYS | {"status", "published_at", "created_at", "updated_at", "alternatives"}
ADMIN_SUMMARY_KEYS = {
    "id",
    "slug",
    "name",
    "name_en",
    "category",
    "status",
    "difficulty_code",
    "difficulty_name",
    "difficulty_rank",
    "thumbnail_media_id",
    "published_at",
    "updated_at",
}


async def _collect_pages(
    client: AsyncClient, params: dict[str, Any], headers: dict[str, str]
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Duyệt toàn bộ các trang của `GET /api/v1/exercises` qua `next_cursor`."""
    items: list[dict[str, Any]] = []
    cursor: str | None = None
    last_pagination: dict[str, Any] = {}
    limit = int(params.get("limit", 20))
    for _ in range(200):
        page_params = {**params, "cursor": cursor} if cursor is not None else dict(params)
        res = await client.get(EXERCISES_URL, params=page_params, headers=headers)
        assert res.status_code == 200, res.text
        body = res.json()
        assert set(body) == {"data", "pagination"}
        assert len(body["data"]) <= limit
        items.extend(body["data"])
        last_pagination = body["pagination"]
        if not last_pagination["has_more"]:
            break
        cursor = last_pagination["next_cursor"]
        assert isinstance(cursor, str)
    return items, last_pagination


def _assert_admin_summary_item(item: dict[str, Any], expected_status: str) -> None:
    """Kiểm tra một phần tử `ExerciseAdminSummaryResponse` có đủ 12 key, đúng trạng thái và thời gian UTC."""
    assert (set(item), item["status"], item["updated_at"].endswith("Z")) == (
        ADMIN_SUMMARY_KEYS,
        expected_status,
        True,
    )
    published_at = item["published_at"]
    assert published_at is None or published_at.endswith("Z")


@pytest.mark.tc("ADEX-16")
async def test_get_exercise_detail_editor_sees_draft_archived_and_rejects_deleted(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    archived_id = await _exercise_id(db, "test-archived-exercise")
    headers = await auth_headers("editor")

    draft_res = await client.get(f"{EXERCISES_URL}/test-draft-exercise", headers=headers)
    assert draft_res.status_code == 200, draft_res.text
    draft_body = draft_res.json()
    assert (
        set(draft_body),
        draft_body["status"],
        draft_body["published_at"],
        draft_body["created_at"].endswith("Z"),
        draft_body["updated_at"].endswith("Z"),
    ) == (ADMIN_DETAIL_KEYS, "draft", None, True, True)

    archived_res = await client.get(f"{EXERCISES_URL}/{archived_id}", headers=headers)
    assert archived_res.status_code == 200, archived_res.text
    archived_body = archived_res.json()
    assert (
        set(archived_body),
        archived_body["status"],
        isinstance(archived_body["published_at"], str) and archived_body["published_at"].endswith("Z"),
    ) == (ADMIN_DETAIL_KEYS, "archived", True)

    _err(await client.get(f"{EXERCISES_URL}/test-deleted-exercise", headers=headers), 404, "exercise_not_found")


@pytest.mark.tc("ADEX-16")
async def test_get_exercise_detail_editor_sees_curated_alternatives_on_published(
    client: AsyncClient, auth_headers
):
    res = await client.get(f"{EXERCISES_URL}/dumbbell-row", headers=await auth_headers("editor"))
    assert res.status_code == 200, res.text
    body = res.json()
    assert (set(body), body["status"]) == (ADMIN_DETAIL_KEYS, "published")
    alt_slugs = {item["slug"] for item in body["alternatives"]}
    assert {"barbell-row", "seated-cable-row"}.issubset(alt_slugs)


@pytest.mark.tc("ADEX-16")
async def test_get_exercise_detail_demo_receives_exact_public_detail_keys(
    client: AsyncClient, auth_headers
):
    res = await client.get(f"{EXERCISES_URL}/dumbbell-row", headers=await auth_headers("demo"))
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == EXERCISE_DETAIL_KEYS
    assert "status" not in body
    assert "alternatives" not in body


@pytest.mark.tc("ADEX-17")
async def test_list_exercises_by_status_draft_returns_admin_summary(
    client: AsyncClient, auth_headers
):
    res = await client.get(
        EXERCISES_URL, params={"status": "draft", "limit": 100}, headers=await auth_headers("editor")
    )
    assert res.status_code == 200, res.text
    items = res.json()["data"]
    slugs = {item["slug"] for item in items}
    assert ("test-draft-exercise" in slugs, "test-deleted-exercise" not in slugs) == (True, True)
    for item in items:
        _assert_admin_summary_item(item, "draft")


@pytest.mark.tc("ADEX-17")
async def test_list_exercises_by_status_archived_returns_admin_summary(
    client: AsyncClient, auth_headers
):
    res = await client.get(
        EXERCISES_URL, params={"status": "archived", "limit": 100}, headers=await auth_headers("editor")
    )
    assert res.status_code == 200, res.text
    items = res.json()["data"]
    assert "test-archived-exercise" in {item["slug"] for item in items}
    for item in items:
        _assert_admin_summary_item(item, "archived")


@pytest.mark.tc("ADEX-17")
async def test_list_exercises_by_status_draft_paginates_all_non_deleted_drafts(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    items, last_page = await _collect_pages(
        client, {"status": "draft", "limit": 1}, await auth_headers("editor")
    )
    assert last_page == {"has_more": False, "next_cursor": None}
    ids = [item["id"] for item in items]
    expected_ids = {
        int(row)
        for row in (
            await db.execute(
                text("SELECT id FROM catalog.exercises WHERE status = 'draft' AND deleted_at IS NULL")
            )
        ).scalars().all()
    }
    assert (len(ids) == len(set(ids)), set(ids)) == (True, expected_ids)


@pytest.mark.tc("ADEX-17")
async def test_list_exercises_editor_without_status_keeps_public_behavior(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    items, last_page = await _collect_pages(client, {"limit": 100}, await auth_headers("editor"))
    assert last_page == {"has_more": False, "next_cursor": None}
    expected_count = int(
        (
            await db.scalar(
                text("SELECT count(*) FROM catalog.exercises WHERE status = 'published' AND deleted_at IS NULL")
            )
        )
        or 0
    )
    assert (len(items), all("status" not in item for item in items)) == (expected_count, True)


@pytest.mark.tc("ADEX-18")
async def test_list_exercises_with_status_demo_returns_403_permission_denied(
    client: AsyncClient, auth_headers
):
    res = await client.get(EXERCISES_URL, params={"status": "draft"}, headers=await auth_headers("demo"))
    _err(res, 403, "permission_denied")


@pytest.mark.tc("ADEX-18")
@pytest.mark.parametrize(
    ("params", "expected_field"),
    [
        ({"status": "foo"}, "status"),
        ({"status": "draft", "q": "test"}, "status"),
        ({"status": "draft", "cursor": "!!!khong-phai-cursor"}, "cursor"),
    ],
    ids=["invalid_status", "status_with_search_query", "invalid_cursor"],
)
async def test_list_exercises_with_status_invalid_params_returns_422_validation_error(
    client: AsyncClient, auth_headers, params: dict[str, Any], expected_field: str
):
    res = await client.get(EXERCISES_URL, params=params, headers=await auth_headers("editor"))
    err = _err(res, 422, "validation_error")
    fields = [detail["field"] for detail in err["details"]]
    assert expected_field in fields, f"mong đợi field '{expected_field}' trong {fields}"

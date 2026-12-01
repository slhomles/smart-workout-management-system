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

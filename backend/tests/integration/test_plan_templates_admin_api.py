"""Integration test quản trị giáo án mẫu (`/plan-templates`, module `be-admin-catalog-refs`, T04–T05)."""

import uuid
from collections.abc import Callable
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import persona_id
from tests.integration.test_catalog_refs_admin_api import (
    DEMO_UUID,
    EDITOR_UUID,
    _count_audit,
    _count_table,
    _err,
    _latest_audit,
)

PLAN_TEMPLATES_URL = "/api/v1/plan-templates"
PLAN_TEMPLATE_PUBLIC_KEYS = {
    "id",
    "name",
    "description",
    "goal_type_id",
    "difficulty",
    "duration_weeks",
    "day_count",
    "created_at",
}
PLAN_TEMPLATE_ADMIN_SUMMARY_KEYS = PLAN_TEMPLATE_PUBLIC_KEYS | {"status", "updated_at"}
PLAN_TEMPLATE_DETAIL_KEYS = {
    "id",
    "name",
    "description",
    "goal_type_id",
    "difficulty",
    "duration_weeks",
    "status",
    "days",
    "created_at",
    "updated_at",
}


def _template_id(nn: int) -> str:
    return f"5eed1000-0000-4000-8000-{nn:012d}"


ACTIVE_TEMPLATE_IDS = {_template_id(nn) for nn in range(1, 7)}
DUNG_UUID = uuid.UUID(persona_id(5))


async def _exercise_id(db: AsyncSession, slug: str) -> int:
    value = await db.scalar(text("SELECT id FROM catalog.exercises WHERE slug = :slug"), {"slug": slug})
    assert value is not None, f"không có catalog.exercises.slug='{slug}' trong seed"
    return int(value)


async def _goal_type_id(db: AsyncSession, code: str) -> int:
    value = await db.scalar(text("SELECT id FROM body.fitness_goal_types WHERE code = :code"), {"code": code})
    assert value is not None, f"không có body.fitness_goal_types.code='{code}' trong seed"
    return int(value)


async def _difficulty_id(db: AsyncSession, code: str) -> int:
    value = await db.scalar(text("SELECT id FROM catalog.difficulty_levels WHERE code = :code"), {"code": code})
    assert value is not None, f"không có catalog.difficulty_levels.code='{code}' trong seed"
    return int(value)


async def _demo_personal_plan_id(db: AsyncSession) -> str:
    value = await db.scalar(
        text(
            "SELECT id FROM training.workout_plans "
            "WHERE owner_user_id = :owner_id AND deleted_at IS NULL LIMIT 1"
        ),
        {"owner_id": DEMO_UUID},
    )
    assert value is not None, "demo@ phải có ít nhất một giáo án cá nhân trong seed"
    return str(value)


async def _plan_tables_counts(db: AsyncSession) -> tuple[int, int, int, int]:
    return (
        await _count_table(db, "training.workout_plans"),
        await _count_table(db, "training.workout_plan_days"),
        await _count_table(db, "training.workout_plan_exercises"),
        await _count_audit(db, "plan_template", action="plan_template.create"),
    )


def _valid_create_payload(
    dumbbell_row_id: int, plank_id: int, gain_muscle_id: int, beginner_id: int
) -> dict[str, Any]:
    day1_ex = {
        "exercise_id": dumbbell_row_id,
        "target_sets": 3,
        "target_reps_min": 8,
        "target_reps_max": 10,
        "target_weight_kg": 15,
        "target_rpe": 8,
        "rest_seconds": 90,
        "tempo_eccentric_s": 3,
        "tempo_pause_bottom_s": 1,
        "tempo_concentric_s": 1,
        "tempo_pause_top_s": 0,
    }
    day2_ex = {"exercise_id": plank_id, "target_sets": 3, "target_duration_seconds": 45}
    return {
        "name": "  Giáo án mẫu 2 ngày thử nghiệm  ",
        "description": "Mẫu kiểm thử kéo lưng và core.",
        "goal_type_id": gain_muscle_id,
        "difficulty_level_id": beginner_id,
        "duration_weeks": 6,
        "days": [
            {"name": "Ngày 1 – Kéo lưng", "notes": "Giữ chắc core", "exercises": [day1_ex]},
            {"name": "Ngày 2 – Core", "exercises": [day2_ex]},
        ],
    }


def _assert_created_metadata(body: dict[str, Any], gain_muscle_id: int, beginner_id: int) -> None:
    assert set(body) == PLAN_TEMPLATE_DETAIL_KEYS
    assert str(uuid.UUID(body["id"])) == body["id"]
    summary = (
        body["name"],
        body["status"],
        body["goal_type_id"],
        body["difficulty"]["id"],
        body["difficulty"]["code"],
        body["duration_weeks"],
        body["created_at"].endswith("Z"),
        body["updated_at"].endswith("Z"),
    )
    assert summary == ("Giáo án mẫu 2 ngày thử nghiệm", "draft", gain_muscle_id, beginner_id, "beginner", 6, True, True)


def _assert_created_days(days: list[dict[str, Any]]) -> None:
    assert [day["day_no"] for day in days] == [1, 2]
    day1_ex = days[0]["exercises"][0]
    day2_ex = days[1]["exercises"][0]
    day1_vals = (
        day1_ex["order_no"],
        day1_ex["exercise"]["slug"],
        day1_ex["target_sets"],
        day1_ex["target_reps_min"],
        day1_ex["target_reps_max"],
        day1_ex["target_weight_kg"],
        day1_ex["target_rpe"],
        day1_ex["rest_seconds"],
        day1_ex["tempo_eccentric_s"],
        day1_ex["tempo_pause_bottom_s"],
        day1_ex["tempo_concentric_s"],
        day1_ex["tempo_pause_top_s"],
    )
    assert day1_vals == (1, "dumbbell-row", 3, 8, 10, 15.0, 8.0, 90, 3, 1, 1, 0)
    assert (day2_ex["order_no"], day2_ex["exercise"]["slug"], day2_ex["target_sets"], day2_ex["target_duration_seconds"]) == (
        1,
        "plank",
        3,
        45,
    )


async def _assert_created_db_and_audit(
    db: AsyncSession, plan_id: str, gain_muscle_id: int, beginner_id: int
) -> None:
    plan_uuid = uuid.UUID(plan_id)
    db_row = (
        await db.execute(
            text("SELECT owner_user_id, source_plan_id, status, deleted_at FROM training.workout_plans WHERE id = :id"),
            {"id": plan_uuid},
        )
    ).mappings().first()
    assert db_row is not None
    assert (db_row["owner_user_id"], db_row["source_plan_id"], db_row["status"], db_row["deleted_at"]) == (
        None, None, "draft", None,
    )
    day_count = await db.scalar(
        text("SELECT count(*) FROM training.workout_plan_days WHERE plan_id = :id"), {"id": plan_uuid}
    )
    ex_count = await db.scalar(
        text(
            "SELECT count(*) FROM training.workout_plan_exercises pe "
            "JOIN training.workout_plan_days pd ON pd.id = pe.plan_day_id WHERE pd.plan_id = :id"
        ),
        {"id": plan_uuid},
    )
    assert (day_count, ex_count) == (2, 2)
    assert await _count_audit(db, "plan_template", action="plan_template.create", resource_id=plan_id) == 1
    audit = await _latest_audit(db, "plan_template", plan_id)
    assert audit is not None
    after = audit["changes"]["after"]
    assert (audit["actor_user_id"], audit["action"], audit["resource_type"]) == (
        EDITOR_UUID, "plan_template.create", "plan_template",
    )
    assert (after["status"], after["day_count"], after["goal_type_id"], after["difficulty_level_id"], after["duration_weeks"]) == (
        "draft", 2, gain_muscle_id, beginner_id, 6,
    )


# --- ADCR-14: POST /plan-templates + GET /plan-templates/{id} ---
@pytest.mark.tc("ADCR-14")
async def test_create_and_get_plan_template_editor_valid_returns_201_and_matches_get(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    dumbbell_row_id = await _exercise_id(db, "dumbbell-row")
    plank_id = await _exercise_id(db, "plank")
    gain_muscle_id = await _goal_type_id(db, "gain_muscle")
    beginner_id = await _difficulty_id(db, "beginner")
    headers = await auth_headers("editor")

    payload = _valid_create_payload(dumbbell_row_id, plank_id, gain_muscle_id, beginner_id)
    post_res = await client.post(PLAN_TEMPLATES_URL, json=payload, headers=headers)
    assert post_res.status_code == 201, post_res.text
    body = post_res.json()
    plan_id = body["id"]
    assert post_res.headers.get("Location") == f"{PLAN_TEMPLATES_URL}/{plan_id}"
    _assert_created_metadata(body, gain_muscle_id, beginner_id)
    _assert_created_days(body["days"])
    await _assert_created_db_and_audit(db, plan_id, gain_muscle_id, beginner_id)

    get_res = await client.get(f"{PLAN_TEMPLATES_URL}/{plan_id}", headers=headers)
    assert get_res.status_code == 200, get_res.text
    assert get_res.json() == body


# --- ADCR-15: POST /plan-templates (lỗi bài tập & validation) ---
@pytest.mark.tc("ADCR-15")
@pytest.mark.parametrize("exercise_case", ["missing_id", "test-draft-exercise", "test-deleted-exercise"])
async def test_create_plan_template_invalid_or_unpublished_exercise_returns_404(
    client: AsyncClient, db: AsyncSession, auth_headers, exercise_case: str
):
    ex_id = 999999 if exercise_case == "missing_id" else await _exercise_id(db, exercise_case)
    counts_before = await _plan_tables_counts(db)
    payload = {
        "name": "Mẫu bài tập lỗi",
        "days": [
            {
                "name": "Ngày 1",
                "exercises": [{"exercise_id": ex_id, "target_sets": 3, "target_reps_min": 8}],
            }
        ],
    }

    res = await client.post(PLAN_TEMPLATES_URL, json=payload, headers=await auth_headers("editor"))
    _err(res, 404, "exercise_not_found")
    assert await _plan_tables_counts(db) == counts_before


_VALIDATION_MUTATORS: dict[str, Callable[[dict[str, Any]], None]] = {
    "missing_name": lambda p: p.pop("name"),
    "empty_days": lambda p: p.__setitem__("days", []),
    "empty_exercises": lambda p: p.__setitem__("days", [{"name": "Ngày 1", "exercises": []}]),
    "missing_reps_and_duration": lambda p: p["days"][0]["exercises"][0].pop("target_reps_min"),
    "reps_max_lt_min": lambda p: p["days"][0]["exercises"][0].update({"target_reps_min": 10, "target_reps_max": 6}),
    "partial_tempo": lambda p: p["days"][0]["exercises"][0].update({"tempo_eccentric_s": 3, "tempo_concentric_s": 1}),
    "duration_weeks_too_high": lambda p: p.__setitem__("duration_weeks", 200),
    "invalid_goal_type_id": lambda p: p.__setitem__("goal_type_id", 9999),
    "invalid_difficulty_level_id": lambda p: p.__setitem__("difficulty_level_id", 9999),
}


@pytest.mark.tc("ADCR-15")
@pytest.mark.parametrize("case_name", list(_VALIDATION_MUTATORS))
async def test_create_plan_template_validation_errors_return_422_without_writes(
    client: AsyncClient, db: AsyncSession, auth_headers, case_name: str
):
    valid_ex_id = await _exercise_id(db, "dumbbell-row")
    counts_before = await _plan_tables_counts(db)
    payload: dict[str, Any] = {
        "name": "Mẫu kiểm tra lỗi",
        "days": [{"name": "Ngày 1", "exercises": [{"exercise_id": valid_ex_id, "target_sets": 3, "target_reps_min": 8}]}],
    }
    _VALIDATION_MUTATORS[case_name](payload)

    res = await client.post(PLAN_TEMPLATES_URL, json=payload, headers=await auth_headers("editor"))
    err = _err(res, 422, "validation_error")
    assert len(err["details"]) > 0
    assert await _plan_tables_counts(db) == counts_before


def _is_valid_admin_summary(item: dict[str, Any], expected_status: str) -> bool:
    return (
        set(item) == PLAN_TEMPLATE_ADMIN_SUMMARY_KEYS
        and item["status"] == expected_status
        and item["created_at"].endswith("Z")
        and item["updated_at"].endswith("Z")
    )


async def _collect_paginated_admin_ids(
    client: AsyncClient, headers: dict[str, str], status: str, limit: int
) -> list[str]:
    collected_ids: list[str] = []
    cursor: str | None = None
    while True:
        params: dict[str, Any] = {"status": status, "limit": limit}
        if cursor is not None:
            params["cursor"] = cursor
        page_res = await client.get(PLAN_TEMPLATES_URL, params=params, headers=headers)
        assert page_res.status_code == 200, page_res.text
        page = page_res.json()
        assert all(_is_valid_admin_summary(item, status) for item in page["data"])
        collected_ids.extend(item["id"] for item in page["data"])
        if not page["pagination"]["has_more"]:
            assert page["pagination"]["next_cursor"] is None
            return collected_ids
        cursor = page["pagination"]["next_cursor"]
        assert cursor is not None


# --- ADCR-19: GET /plan-templates (mở rộng status) ---
@pytest.mark.tc("ADCR-19")
async def test_list_plan_templates_status_filter_editor_returns_admin_summaries_and_paginates(
    client: AsyncClient, auth_headers
):
    headers = await auth_headers("editor")

    for status, expected_id in (("draft", _template_id(7)), ("archived", _template_id(8))):
        res = await client.get(PLAN_TEMPLATES_URL, params={"status": status}, headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert expected_id in {item["id"] for item in data}
        assert all(_is_valid_admin_summary(item, status) for item in data)

    active_ids = await _collect_paginated_admin_ids(client, headers, "active", limit=4)
    assert len(active_ids) == len(set(active_ids))
    assert set(active_ids) == ACTIVE_TEMPLATE_IDS


@pytest.mark.tc("ADCR-19")
async def test_list_plan_templates_status_permission_validation_and_public_compatibility(
    client: AsyncClient, auth_headers
):
    demo_headers = await auth_headers("demo")
    editor_headers = await auth_headers("editor")

    _err(
        await client.get(PLAN_TEMPLATES_URL, params={"status": "draft"}, headers=demo_headers),
        403,
        "permission_denied",
    )

    invalid_res = await client.get(PLAN_TEMPLATES_URL, params={"status": "invalid"}, headers=editor_headers)
    err = _err(invalid_res, 422, "validation_error")
    assert any(detail["field"] == "status" for detail in err["details"])

    for headers in (demo_headers, editor_headers):
        res = await client.get(PLAN_TEMPLATES_URL, headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert len(data) == 6
        assert all(set(item) == PLAN_TEMPLATE_PUBLIC_KEYS for item in data)


def _assert_ppl_template_detail(ppl: dict[str, Any]) -> None:
    assert set(ppl) == PLAN_TEMPLATE_DETAIL_KEYS
    assert (ppl["id"], ppl["status"]) == (_template_id(2), "active")
    assert [day["day_no"] for day in ppl["days"]] == [1, 2, 3]
    day1_exercises = ppl["days"][0]["exercises"]
    assert [ex["order_no"] for ex in day1_exercises] == [1, 2, 3, 4, 5, 6]
    assert (day1_exercises[0]["exercise"]["slug"], day1_exercises[0]["tempo_eccentric_s"]) == (
        "barbell-bench-press",
        3,
    )


# --- ADCR-20: GET /plan-templates/{id} ---
@pytest.mark.tc("ADCR-20")
async def test_get_plan_template_detail_active_draft_archived_and_errors(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    personal_id = await _demo_personal_plan_id(db)

    ppl_res = await client.get(f"{PLAN_TEMPLATES_URL}/{_template_id(2)}", headers=headers)
    assert ppl_res.status_code == 200, ppl_res.text
    _assert_ppl_template_detail(ppl_res.json())

    for nn, expected_status in ((7, "draft"), (8, "archived")):
        res = await client.get(f"{PLAN_TEMPLATES_URL}/{_template_id(nn)}", headers=headers)
        assert res.status_code == 200, res.text
        body = res.json()
        assert (set(body), body["id"], body["status"], len(body["days"])) == (
            PLAN_TEMPLATE_DETAIL_KEYS,
            _template_id(nn),
            expected_status,
            1,
        )

    _err(await client.get(f"{PLAN_TEMPLATES_URL}/{uuid.uuid4()}", headers=headers), 404, "not_found")
    _err(await client.get(f"{PLAN_TEMPLATES_URL}/{personal_id}", headers=headers), 404, "not_found")
    _err(await client.get(f"{PLAN_TEMPLATES_URL}/not-a-uuid", headers=headers), 422, "validation_error")


# --- Bảo vệ đăng nhập & phân quyền bổ sung (không gắn tc của T06) ---
async def test_plan_template_admin_endpoints_require_auth_and_manage_permission(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    valid_ex_id = await _exercise_id(db, "dumbbell-row")
    payload = {
        "name": "Mẫu kiểm quyền",
        "days": [{"name": "Ngày 1", "exercises": [{"exercise_id": valid_ex_id, "target_sets": 3, "target_reps_min": 8}]}],
    }

    unauth_post = await client.post(PLAN_TEMPLATES_URL, json=payload)
    _err(unauth_post, 401, "token_invalid")
    assert unauth_post.headers.get("WWW-Authenticate") == "Bearer"

    unauth_get = await client.get(f"{PLAN_TEMPLATES_URL}/{_template_id(2)}")
    _err(unauth_get, 401, "token_invalid")
    assert unauth_get.headers.get("WWW-Authenticate") == "Bearer"

    demo_headers = await auth_headers("demo")
    _err(await client.post(PLAN_TEMPLATES_URL, json=payload, headers=demo_headers), 403, "permission_denied")
    _err(await client.get(f"{PLAN_TEMPLATES_URL}/{_template_id(2)}", headers=demo_headers), 403, "permission_denied")

    assert str(EDITOR_UUID) == persona_id(2)


async def _plan_day_ids(db: AsyncSession, template_id: str) -> list[str]:
    rows = await db.scalars(
        text("SELECT id FROM training.workout_plan_days WHERE plan_id = :plan_id ORDER BY day_no"),
        {"plan_id": uuid.UUID(template_id)},
    )
    return [str(day_id) for day_id in rows.all()]


async def _count_dung_scheduled_for_template(db: AsyncSession, template_id: str) -> int:
    value = await db.scalar(
        text(
            "SELECT count(*) FROM training.scheduled_workouts sw "
            "JOIN training.workout_plan_days pd ON pd.id = sw.plan_day_id "
            "WHERE sw.user_id = :user_id AND pd.plan_id = :plan_id"
        ),
        {"user_id": DUNG_UUID, "plan_id": uuid.UUID(template_id)},
    )
    return int(value or 0)


def _single_exercise_day(name: str, exercise_id: int, *, sets: int = 3, reps: int = 10) -> dict[str, Any]:
    return {
        "name": name,
        "exercises": [{"exercise_id": exercise_id, "target_sets": sets, "target_reps_min": reps}],
    }


async def _assert_update_audit(
    db: AsyncSession, template_id: str, expected_count: int, expected_diff: tuple[dict[str, Any], dict[str, Any]]
) -> None:
    expected_before, expected_after = expected_diff
    count = await _count_audit(db, "plan_template", action="plan_template.update", resource_id=template_id)
    assert count == expected_count
    audit = await _latest_audit(db, "plan_template", template_id)
    assert audit is not None
    assert (audit["actor_user_id"], audit["action"], audit["resource_type"]) == (
        EDITOR_UUID,
        "plan_template.update",
        "plan_template",
    )
    for key, val in expected_before.items():
        assert audit["changes"]["before"][key] == val
    for key, val in expected_after.items():
        assert audit["changes"]["after"][key] == val


# --- ADCR-16: PATCH /plan-templates/{id} (sửa metadata, status & days) ---
@pytest.mark.tc("ADCR-16")
async def test_patch_plan_template_status_and_metadata_transitions_return_200_with_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    tpl7 = _template_id(7)

    res1 = await client.patch(
        f"{PLAN_TEMPLATES_URL}/{tpl7}", json={"status": "active", "name": "Mẫu mới kích hoạt"}, headers=headers
    )
    assert res1.status_code == 200, res1.text
    body1 = res1.json()
    assert (set(body1), body1["status"], body1["name"], body1["updated_at"].endswith("Z")) == (
        PLAN_TEMPLATE_DETAIL_KEYS, "active", "Mẫu mới kích hoạt", True,
    )
    await _assert_update_audit(db, tpl7, 1, ({"status": "draft"}, {"status": "active", "name": "Mẫu mới kích hoạt"}))

    res2 = await client.patch(f"{PLAN_TEMPLATES_URL}/{tpl7}", json={"status": "archived"}, headers=headers)
    assert res2.status_code == 200, res2.text
    assert res2.json()["status"] == "archived"
    await _assert_update_audit(db, tpl7, 2, ({"status": "active"}, {"status": "archived"}))


@pytest.mark.tc("ADCR-16")
async def test_patch_plan_template_expand_and_shrink_unscheduled_days_return_200_with_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    tpl7 = _template_id(7)
    row_ex_id = await _exercise_id(db, "dumbbell-row")
    plank_id = await _exercise_id(db, "plank")
    old_day1_ids = await _plan_day_ids(db, tpl7)
    assert len(old_day1_ids) == 1

    two_days = [
        _single_exercise_day("Ngày 1 mới", row_ex_id),
        {"name": "Ngày 2 mới", "exercises": [{"exercise_id": plank_id, "target_sets": 3, "target_duration_seconds": 45}]},
    ]
    res1 = await client.patch(f"{PLAN_TEMPLATES_URL}/{tpl7}", json={"days": two_days}, headers=headers)
    assert res1.status_code == 200, res1.text
    body1 = res1.json()
    assert ([day["day_no"] for day in body1["days"]], body1["days"][0]["id"]) == ([1, 2], old_day1_ids[0])
    await _assert_update_audit(db, tpl7, 1, ({"day_count": 1}, {"day_count": 2}))

    # Cắt lại về 1 ngày trên mẫu không ai xếp lịch vẫn thành công và giữ id ngày 1.
    res2 = await client.patch(
        f"{PLAN_TEMPLATES_URL}/{tpl7}", json={"days": [_single_exercise_day("Ngày 1 rút gọn", row_ex_id)]}, headers=headers
    )
    assert res2.status_code == 200, res2.text
    assert [day["id"] for day in res2.json()["days"]] == old_day1_ids


@pytest.mark.tc("ADCR-16")
async def test_patch_plan_template_same_day_count_preserves_day_ids_and_scheduled_workouts(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    tpl1 = _template_id(1)
    row_ex_id = await _exercise_id(db, "dumbbell-row")
    plank_id = await _exercise_id(db, "plank")
    old_day_ids = await _plan_day_ids(db, tpl1)
    scheduled_before = await _count_dung_scheduled_for_template(db, tpl1)
    assert (len(old_day_ids), scheduled_before > 0) == (2, True)

    payload = {
        "days": [
            _single_exercise_day("Buổi A (cập nhật)", row_ex_id, sets=4, reps=12),
            {"name": "Buổi B (cập nhật)", "exercises": [{"exercise_id": plank_id, "target_sets": 3, "target_duration_seconds": 60}]},
        ]
    }
    res = await client.patch(f"{PLAN_TEMPLATES_URL}/{tpl1}", json=payload, headers=headers)
    assert res.status_code == 200, res.text
    days = res.json()["days"]
    summary = (
        [day["id"] for day in days],
        [day["name"] for day in days],
        days[0]["exercises"][0]["exercise"]["slug"],
        days[1]["exercises"][0]["exercise"]["slug"],
        await _count_dung_scheduled_for_template(db, tpl1),
    )
    assert summary == (old_day_ids, ["Buổi A (cập nhật)", "Buổi B (cập nhật)"], "dumbbell-row", "plank", scheduled_before)
    await _assert_update_audit(db, tpl1, 1, ({"day_count": 2}, {"day_count": 2}))


# --- ADCR-17: PATCH /plan-templates/{id} (lỗi xung đột, 404, 422) ---
@pytest.mark.tc("ADCR-17")
async def test_patch_plan_template_cut_scheduled_day_returns_409_and_preserves_data(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    tpl1 = _template_id(1)
    row_ex_id = await _exercise_id(db, "dumbbell-row")
    old_day_ids = await _plan_day_ids(db, tpl1)
    scheduled_before = await _count_dung_scheduled_for_template(db, tpl1)
    audit_before = await _count_audit(db, "plan_template", action="plan_template.update")

    res = await client.patch(
        f"{PLAN_TEMPLATES_URL}/{tpl1}",
        json={"days": [_single_exercise_day("Chỉ còn ngày 1", row_ex_id)]},
        headers=headers,
    )
    _err(res, 409, "conflict")
    assert await _plan_day_ids(db, tpl1) == old_day_ids
    assert await _count_dung_scheduled_for_template(db, tpl1) == scheduled_before
    assert await _count_audit(db, "plan_template", action="plan_template.update") == audit_before


@pytest.mark.tc("ADCR-17")
async def test_patch_plan_template_not_found_and_unpublished_exercise_return_404_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    draft_ex_id = await _exercise_id(db, "test-draft-exercise")
    personal_id = await _demo_personal_plan_id(db)
    audit_before = await _count_audit(db, "plan_template", action="plan_template.update")

    res_draft_ex = await client.patch(
        f"{PLAN_TEMPLATES_URL}/{_template_id(7)}",
        json={"days": [_single_exercise_day("Ngày lỗi", draft_ex_id)]},
        headers=headers,
    )
    _err(res_draft_ex, 404, "exercise_not_found")

    _err(await client.patch(f"{PLAN_TEMPLATES_URL}/{uuid.uuid4()}", json={"name": "Không có"}, headers=headers), 404, "not_found")
    _err(await client.patch(f"{PLAN_TEMPLATES_URL}/{personal_id}", json={"name": "Cá nhân"}, headers=headers), 404, "not_found")
    assert await _count_audit(db, "plan_template", action="plan_template.update") == audit_before


@pytest.mark.tc("ADCR-17")
@pytest.mark.parametrize(
    "case",
    [
        (_template_id(7), {}),
        (_template_id(7), {"name": None}),
        (_template_id(7), {"status": "published"}),
        (_template_id(7), {"days": []}),
        (_template_id(7), {"goal_type_id": 9999}),
        (_template_id(7), {"difficulty_level_id": 9999}),
        ("not-a-uuid", {"name": "Sai UUID"}),
    ],
)
async def test_patch_plan_template_validation_errors_return_422_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[str, dict[str, Any]]
):
    target_path, payload = case
    audit_before = await _count_audit(db, "plan_template", action="plan_template.update")
    res = await client.patch(
        f"{PLAN_TEMPLATES_URL}/{target_path}", json=payload, headers=await auth_headers("editor")
    )
    err = _err(res, 422, "validation_error")
    assert len(err["details"]) > 0
    assert await _count_audit(db, "plan_template", action="plan_template.update") == audit_before


async def _assert_delete_audit(db: AsyncSession, template_id: str) -> None:
    assert await _count_audit(db, "plan_template", action="plan_template.delete", resource_id=template_id) == 1
    audit = await _latest_audit(db, "plan_template", template_id)
    assert audit is not None
    after_deleted_at = audit["changes"]["after"]["deleted_at"]
    assert (audit["actor_user_id"], audit["action"], audit["resource_type"], audit["changes"]["before"]) == (
        EDITOR_UUID, "plan_template.delete", "plan_template", {"deleted_at": None},
    )
    assert isinstance(after_deleted_at, str) and after_deleted_at.endswith("Z")


# --- ADCR-18: DELETE /plan-templates/{id} (xoá mềm) ---
@pytest.mark.tc("ADCR-18")
async def test_delete_plan_template_soft_deletes_writes_audit_and_rejects_second_access(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    tpl7 = _template_id(7)

    res = await client.delete(f"{PLAN_TEMPLATES_URL}/{tpl7}", headers=headers)
    assert (res.status_code, res.content) == (204, b""), res.text

    deleted_at = await db.scalar(
        text("SELECT deleted_at FROM training.workout_plans WHERE id = :id"), {"id": uuid.UUID(tpl7)}
    )
    assert deleted_at is not None
    await _assert_delete_audit(db, tpl7)

    _err(await client.get(f"{PLAN_TEMPLATES_URL}/{tpl7}", headers=headers), 404, "not_found")
    _err(await client.delete(f"{PLAN_TEMPLATES_URL}/{tpl7}", headers=headers), 404, "not_found")
    assert await _count_audit(db, "plan_template", action="plan_template.delete", resource_id=tpl7) == 1


@pytest.mark.tc("ADCR-18")
async def test_delete_plan_template_personal_or_missing_returns_404_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    personal_id = await _demo_personal_plan_id(db)
    audit_before = await _count_audit(db, "plan_template", action="plan_template.delete")

    _err(await client.delete(f"{PLAN_TEMPLATES_URL}/{personal_id}", headers=headers), 404, "not_found")
    _err(await client.delete(f"{PLAN_TEMPLATES_URL}/{uuid.uuid4()}", headers=headers), 404, "not_found")

    personal_deleted_at = await db.scalar(
        text("SELECT deleted_at FROM training.workout_plans WHERE id = :id"), {"id": uuid.UUID(personal_id)}
    )
    assert personal_deleted_at is None
    assert await _count_audit(db, "plan_template", action="plan_template.delete") == audit_before


# --- Bảo vệ đăng nhập & phân quyền bổ sung cho PATCH/DELETE (không gắn tc của T06) ---
async def test_plan_template_patch_and_delete_require_auth_and_manage_permission(
    client: AsyncClient, auth_headers
):
    tpl7 = _template_id(7)

    unauth_patch = await client.patch(f"{PLAN_TEMPLATES_URL}/{tpl7}", json={"name": "Không token"})
    _err(unauth_patch, 401, "token_invalid")
    assert unauth_patch.headers.get("WWW-Authenticate") == "Bearer"

    unauth_delete = await client.delete(f"{PLAN_TEMPLATES_URL}/{tpl7}")
    _err(unauth_delete, 401, "token_invalid")
    assert unauth_delete.headers.get("WWW-Authenticate") == "Bearer"

    demo_headers = await auth_headers("demo")
    _err(await client.patch(f"{PLAN_TEMPLATES_URL}/{tpl7}", json={"name": "Demo sửa"}, headers=demo_headers), 403, "permission_denied")
    _err(await client.delete(f"{PLAN_TEMPLATES_URL}/{tpl7}", headers=demo_headers), 403, "permission_denied")

"""Integration test module biên tập danh mục tham chiếu (be-admin-catalog-refs) trên PostgreSQL thật."""

import uuid
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import persona_id

EQUIPMENT_URL = "/api/v1/equipment"
MUSCLE_GROUPS_URL = "/api/v1/muscle-groups"
EDITOR_UUID = uuid.UUID(persona_id(2))
DEMO_UUID = uuid.UUID(persona_id(3))
MUSCLE_GROUP_ADMIN_KEYS = {
    "id",
    "code",
    "name",
    "name_en",
    "parent_id",
    "body_region",
    "heatmap_region_key",
    "base_recovery_hours",
    "display_order",
    "description",
    "created_at",
    "updated_at",
}
EQUIPMENT_PUBLIC_KEYS = {
    "id",
    "code",
    "name",
    "name_en",
    "description",
    "category",
    "image_media_id",
    "synonyms",
}
EQUIPMENT_ADMIN_KEYS = EQUIPMENT_PUBLIC_KEYS | {
    "aliases",
    "created_at",
    "updated_at",
}


def _err(res: Response, status: int, code: str) -> dict[str, Any]:
    """Kiểm tra format lỗi chuẩn và trả về object `error`."""
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "details", "request_id"}
    assert isinstance(body["error"]["details"], list)
    assert body["error"]["code"] == code
    return body["error"]


async def _catalog_id(db: AsyncSession, table: str, code: str) -> int:
    """Đọc ID bản ghi danh mục từ schema `catalog` theo `code`."""
    value = await db.scalar(text(f"SELECT id FROM catalog.{table} WHERE code = :code"), {"code": code})
    assert value is not None, f"không có catalog.{table}.code='{code}' trong seed"
    return int(value)


async def _count_table(db: AsyncSession, qualified_table: str) -> int:
    """Đếm tổng số dòng hiện có trong một bảng DB."""
    value = await db.scalar(text(f"SELECT count(*) FROM {qualified_table}"))
    return int(value or 0)


async def _count_audit(
    db: AsyncSession,
    resource_type: str,
    action: str | None = None,
    resource_id: str | None = None,
) -> int:
    """Đếm số dòng `auth.audit_logs` theo `resource_type`, `action` và `resource_id`."""
    sql = "SELECT count(*) FROM auth.audit_logs WHERE resource_type = :resource_type"
    params: dict[str, Any] = {"resource_type": resource_type}
    if action is not None:
        sql += " AND action = :action"
        params["action"] = action
    if resource_id is not None:
        sql += " AND resource_id = :resource_id"
        params["resource_id"] = resource_id
    value = await db.scalar(text(sql), params)
    return int(value or 0)


async def _latest_audit(db: AsyncSession, resource_type: str, resource_id: str) -> Any:
    """Lấy dòng `auth.audit_logs` mới nhất của một tài nguyên."""
    sql = """
    SELECT id, actor_user_id, action, resource_type, resource_id, changes, created_at
    FROM auth.audit_logs
    WHERE resource_type = :resource_type AND resource_id = :resource_id
    ORDER BY id DESC
    LIMIT 1
    """
    return (
        await db.execute(text(sql), {"resource_type": resource_type, "resource_id": resource_id})
    ).mappings().first()


def _equipment_create_payload(
    category_id: int, overrides: dict[str, Any] | None = None
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "code": "test_belt_squat",
        "name": "  Máy Squat Đai  ",
        "name_en": "Belt Squat",
        "category_id": category_id,
        "description": "Tập chân giảm tải lưng",
        "aliases": [
            {"alias": "  Máy Squat Đai ", "alias_type": "synonym"},
            {"alias": " Belt_Squat_Machine ", "alias_type": "ai_label"},
        ],
    }
    if overrides:
        omit_key = overrides.get("_omit")
        payload.update({key: value for key, value in overrides.items() if key != "_omit"})
        if omit_key is not None:
            payload.pop(omit_key, None)
    return payload


def _assert_belt_squat_body(body: dict[str, Any], machine_id: int) -> None:
    assert set(body) == EQUIPMENT_ADMIN_KEYS
    expected_fields = {
        "code": "test_belt_squat",
        "name": "Máy Squat Đai",
        "name_en": "Belt Squat",
        "description": "Tập chân giảm tải lưng",
        "image_media_id": None,
        "synonyms": ["máy squat đai"],
    }
    assert {key: body[key] for key in expected_fields} == expected_fields
    assert (body["category"]["id"], body["category"]["code"]) == (machine_id, "machine")
    alias_pairs = {(item["alias_type"], item["alias"]) for item in body["aliases"]}
    assert alias_pairs == {("synonym", "máy squat đai"), ("ai_label", "belt_squat_machine")}
    assert (body["created_at"].endswith("Z"), body["updated_at"].endswith("Z")) == (True, True)


# --- Thiết bị ---
@pytest.mark.tc("ADCR-01")
async def test_create_and_get_equipment_editor_valid_returns_201_and_matches_get(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    headers = await auth_headers("editor")

    post_res = await client.post(EQUIPMENT_URL, json=_equipment_create_payload(machine_id), headers=headers)
    assert post_res.status_code == 201, post_res.text
    body = post_res.json()

    equipment_id = body["id"]
    assert type(equipment_id) is int
    assert post_res.headers["Location"] == f"/api/v1/equipment/{equipment_id}"
    _assert_belt_squat_body(body, machine_id)

    get_res = await client.get(f"{EQUIPMENT_URL}/{equipment_id}", headers=headers)
    assert get_res.status_code == 200, get_res.text
    assert get_res.json() == body


@pytest.mark.tc("ADCR-01")
async def test_create_equipment_editor_valid_persists_db_columns_and_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    audit_before = await _count_audit(db, "equipment", action="equipment.create")

    post_res = await client.post(
        EQUIPMENT_URL, json=_equipment_create_payload(machine_id), headers=await auth_headers("editor")
    )
    assert post_res.status_code == 201, post_res.text
    body = post_res.json()
    equipment_id = body["id"]
    assert [type(item["id"]) for item in body["aliases"]] == [int, int]

    row = (
        await db.execute(
            text("SELECT created_by, updated_by, deleted_at FROM catalog.equipment WHERE id = :id"),
            {"id": equipment_id},
        )
    ).mappings().first()
    assert dict(row) == {"created_by": EDITOR_UUID, "updated_by": EDITOR_UUID, "deleted_at": None}

    assert await _count_audit(db, "equipment", action="equipment.create") == audit_before + 1
    assert await _count_audit(db, "equipment", action="equipment.create", resource_id=str(equipment_id)) == 1
    audit = await _latest_audit(db, "equipment", str(equipment_id))
    assert (audit["resource_type"], audit["action"], audit["actor_user_id"]) == (
        "equipment",
        "equipment.create",
        EDITOR_UUID,
    )
    assert audit["changes"]["after"]["code"] == "test_belt_squat"


@pytest.mark.tc("ADCR-02")
@pytest.mark.parametrize(
    "case",
    [
        ("dumbbell", []),
        ("test_retired_machine", []),
        ("test_eq_dup_ai", [{"alias": "cable_crossover_machine", "alias_type": "ai_label"}]),
        ("test_eq_dup_retired_ai", [{"alias": "TEST_RETIRED_MACHINE", "alias_type": "ai_label"}]),
    ],
    ids=[
        "duplicate_active_code",
        "duplicate_soft_deleted_code",
        "duplicate_active_ai_label",
        "duplicate_soft_deleted_ai_label",
    ],
)
async def test_create_equipment_conflict_returns_409_without_db_or_audit_changes(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[str, list[dict[str, str]]]
):
    code, aliases = case
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    eq_before = await _count_table(db, "catalog.equipment")
    alias_before = await _count_table(db, "catalog.equipment_aliases")
    audit_before = await _count_audit(db, "equipment", action="equipment.create")

    res = await client.post(
        EQUIPMENT_URL,
        json={"code": code, "name": "Thiết bị xung đột", "category_id": machine_id, "aliases": aliases},
        headers=await auth_headers("editor"),
    )
    _err(res, 409, "conflict")
    assert await _count_table(db, "catalog.equipment") == eq_before
    assert await _count_table(db, "catalog.equipment_aliases") == alias_before
    assert await _count_audit(db, "equipment", action="equipment.create") == audit_before


@pytest.mark.tc("ADCR-03")
@pytest.mark.parametrize(
    "case",
    [
        ({"_omit": "name"}, "name"),
        ({"code": "Bad-Code"}, "code"),
        ({"category_id": 9999}, "category_id"),
        ({"image_media_id": str(uuid.uuid4())}, "image_media_id"),
        (
            {
                "aliases": [
                    {"alias": "tạ mới", "alias_type": "synonym"},
                    {"alias": "  TẠ MỚI ", "alias_type": "synonym"},
                ]
            },
            "aliases",
        ),
        ({"aliases": [{"alias": "   ", "alias_type": "synonym"}]}, "aliases"),
        ({"aliases": [{"alias": "x", "alias_type": "other"}]}, "aliases"),
        ({"extra_field": 1}, "extra_field"),
    ],
    ids=[
        "missing_name",
        "bad_code_format",
        "nonexistent_category",
        "nonexistent_image_media",
        "duplicate_aliases_after_normalize",
        "blank_alias",
        "invalid_alias_type",
        "extra_field_forbidden",
    ],
)
async def test_create_equipment_invalid_payload_returns_422_validation_error(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[dict[str, Any], str]
):
    overrides, expected_field = case
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    eq_before = await _count_table(db, "catalog.equipment")
    alias_before = await _count_table(db, "catalog.equipment_aliases")
    audit_before = await _count_audit(db, "equipment", action="equipment.create")

    payload = _equipment_create_payload(machine_id, {"code": "test_invalid_eq", "aliases": [], **overrides})
    res = await client.post(EQUIPMENT_URL, json=payload, headers=await auth_headers("editor"))
    err = _err(res, 422, "validation_error")
    fields = [detail["field"] for detail in err["details"]]
    assert any(
        field is not None and (field == expected_field or field.startswith(f"{expected_field}."))
        for field in fields
    ), f"mong đợi field chứa '{expected_field}' trong {fields}"
    assert await _count_table(db, "catalog.equipment") == eq_before
    assert await _count_table(db, "catalog.equipment_aliases") == alias_before
    assert await _count_audit(db, "equipment", action="equipment.create") == audit_before


async def _equipment_row_snapshot(db: AsyncSession, equipment_id: int) -> dict[str, Any]:
    sql = """
    SELECT code, name, name_en, category_id, description, image_media_id, updated_by, updated_at, deleted_at
    FROM catalog.equipment
    WHERE id = :id
    """
    row = (await db.execute(text(sql), {"id": equipment_id})).mappings().first()
    assert row is not None
    return dict(row)


async def _count_equipment_aliases(db: AsyncSession, equipment_id: int) -> int:
    value = await db.scalar(
        text("SELECT count(*) FROM catalog.equipment_aliases WHERE equipment_id = :id"),
        {"id": equipment_id},
    )
    return int(value or 0)


_CABLE_PATCH_PAYLOAD: dict[str, Any] = {
    "name": "Máy kéo cáp đôi (sửa)",
    "description": None,
    "aliases": [
        {"alias": "cable_crossover_machine", "alias_type": "ai_label"},
        {"alias": "cáp đôi", "alias_type": "synonym"},
    ],
}


def _alias_pairs(items: list[dict[str, Any]]) -> set[tuple[str, str]]:
    return {(item["alias_type"], item["alias"]) for item in items}


@pytest.mark.tc("ADCR-04")
async def test_patch_equipment_updates_fields_replaces_aliases_and_records_diff_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    cable_id = await _catalog_id(db, "equipment", "cable_crossover")
    before_row = await _equipment_row_snapshot(db, cable_id)
    audit_before = await _count_audit(db, "equipment", action="equipment.update", resource_id=str(cable_id))

    res = await client.patch(
        f"{EQUIPMENT_URL}/{cable_id}", json=_CABLE_PATCH_PAYLOAD, headers=await auth_headers("editor")
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == EQUIPMENT_ADMIN_KEYS
    assert (body["name"], body["description"], body["synonyms"], len(body["aliases"])) == (
        "Máy kéo cáp đôi (sửa)",
        None,
        ["cáp đôi"],
        2,
    )
    assert _alias_pairs(body["aliases"]) == {("ai_label", "cable_crossover_machine"), ("synonym", "cáp đôi")}

    after_row = await _equipment_row_snapshot(db, cable_id)
    assert after_row["updated_by"] == EDITOR_UUID and after_row["updated_at"] > before_row["updated_at"]
    assert await _count_audit(db, "equipment", action="equipment.update", resource_id=str(cable_id)) == audit_before + 1
    audit = await _latest_audit(db, "equipment", str(cable_id))
    assert (audit["action"], audit["actor_user_id"]) == ("equipment.update", EDITOR_UUID)
    assert (set(audit["changes"]["before"]), set(audit["changes"]["after"])) == (
        {"name", "description", "aliases"},
        {"name", "description", "aliases"},
    )


@pytest.mark.tc("ADCR-04")
async def test_patch_equipment_empty_aliases_clears_all_aliases_and_records_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    cable_id = await _catalog_id(db, "equipment", "cable_crossover")
    headers = await auth_headers("editor")
    audit_before = await _count_audit(db, "equipment", action="equipment.update", resource_id=str(cable_id))

    res1 = await client.patch(f"{EQUIPMENT_URL}/{cable_id}", json=_CABLE_PATCH_PAYLOAD, headers=headers)
    assert res1.status_code == 200, res1.text

    res2 = await client.patch(f"{EQUIPMENT_URL}/{cable_id}", json={"aliases": []}, headers=headers)
    assert res2.status_code == 200, res2.text
    body2 = res2.json()
    assert (body2["synonyms"], body2["aliases"], await _count_equipment_aliases(db, cable_id)) == ([], [], 0)
    assert await _count_audit(db, "equipment", action="equipment.update", resource_id=str(cable_id)) == audit_before + 2
    audit2 = await _latest_audit(db, "equipment", str(cable_id))
    assert (audit2["action"], audit2["changes"]["after"]) == ("equipment.update", {"aliases": []})


@pytest.mark.tc("ADCR-05")
@pytest.mark.parametrize(
    "case",
    [
        ({"code": "barbell"}, 409, "conflict"),
        ({"aliases": [{"alias": "barbell", "alias_type": "ai_label"}]}, 409, "conflict"),
        ({}, 422, "validation_error"),
        ({"name": None}, 422, "validation_error"),
        ({"aliases": None}, 422, "validation_error"),
    ],
    ids=["conflict_code", "conflict_other_ai_label", "empty_body", "null_name", "null_aliases"],
)
async def test_patch_equipment_invalid_or_conflicting_body_keeps_db_and_audit_unchanged(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[dict[str, Any], int, str]
):
    payload, expected_status, expected_code = case
    ab_wheel_id = await _catalog_id(db, "equipment", "ab_wheel")
    row_before = await _equipment_row_snapshot(db, ab_wheel_id)
    alias_before = await _count_equipment_aliases(db, ab_wheel_id)
    audit_before = await _count_audit(db, "equipment", action="equipment.update")

    res = await client.patch(f"{EQUIPMENT_URL}/{ab_wheel_id}", json=payload, headers=await auth_headers("editor"))
    _err(res, expected_status, expected_code)
    assert await _equipment_row_snapshot(db, ab_wheel_id) == row_before
    assert await _count_equipment_aliases(db, ab_wheel_id) == alias_before
    assert await _count_audit(db, "equipment", action="equipment.update") == audit_before


@pytest.mark.tc("ADCR-05")
async def test_patch_equipment_missing_retired_or_bad_id_returns_404_or_422(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    retired_id = await _catalog_id(db, "equipment", "test_retired_machine")
    retired_before = await _equipment_row_snapshot(db, retired_id)
    audit_before = await _count_audit(db, "equipment", action="equipment.update")
    headers = await auth_headers("editor")
    payload = {"name": "Cập nhật hợp lệ"}

    _err(await client.patch(f"{EQUIPMENT_URL}/999999", json=payload, headers=headers), 404, "not_found")
    _err(await client.patch(f"{EQUIPMENT_URL}/{retired_id}", json=payload, headers=headers), 404, "not_found")
    _err(await client.patch(f"{EQUIPMENT_URL}/abc", json=payload, headers=headers), 422, "validation_error")

    assert await _equipment_row_snapshot(db, retired_id) == retired_before
    assert await _count_audit(db, "equipment", action="equipment.update") == audit_before


@pytest.mark.tc("ADCR-06")
async def test_delete_equipment_soft_deletes_and_records_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    ab_wheel_id = await _catalog_id(db, "equipment", "ab_wheel")
    alias_before = await _count_equipment_aliases(db, ab_wheel_id)
    audit_before = await _count_audit(db, "equipment", action="equipment.delete", resource_id=str(ab_wheel_id))

    del_res = await client.delete(f"{EQUIPMENT_URL}/{ab_wheel_id}", headers=await auth_headers("editor"))
    assert (del_res.status_code, del_res.content) == (204, b"")

    row = await _equipment_row_snapshot(db, ab_wheel_id)
    assert row["deleted_at"] is not None
    assert (row["updated_by"], await _count_equipment_aliases(db, ab_wheel_id)) == (EDITOR_UUID, alias_before)

    assert await _count_audit(db, "equipment", action="equipment.delete", resource_id=str(ab_wheel_id)) == audit_before + 1
    audit = await _latest_audit(db, "equipment", str(ab_wheel_id))
    deleted_after = audit["changes"]["after"]["deleted_at"]
    assert (audit["action"], audit["actor_user_id"], audit["changes"]["before"]) == (
        "equipment.delete",
        EDITOR_UUID,
        {"deleted_at": None},
    )
    assert isinstance(deleted_after, str) and deleted_after.endswith("Z")


@pytest.mark.tc("ADCR-06")
async def test_delete_equipment_hides_from_get_second_delete_and_list(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    ab_wheel_id = await _catalog_id(db, "equipment", "ab_wheel")
    headers = await auth_headers("editor")

    del_res = await client.delete(f"{EQUIPMENT_URL}/{ab_wheel_id}", headers=headers)
    assert del_res.status_code == 204
    audit_after_first = await _count_audit(db, "equipment", action="equipment.delete", resource_id=str(ab_wheel_id))

    _err(await client.get(f"{EQUIPMENT_URL}/{ab_wheel_id}", headers=headers), 404, "not_found")
    _err(await client.delete(f"{EQUIPMENT_URL}/{ab_wheel_id}", headers=headers), 404, "not_found")
    assert await _count_audit(db, "equipment", action="equipment.delete", resource_id=str(ab_wheel_id)) == audit_after_first

    list_res = await client.get(EQUIPMENT_URL, params={"limit": 100}, headers=headers)
    assert list_res.status_code == 200, list_res.text
    assert "ab_wheel" not in {item["code"] for item in list_res.json()["data"]}


def _all_have_admin_shape(items: list[dict[str, Any]]) -> bool:
    return all(
        set(item) == EQUIPMENT_ADMIN_KEYS
        and item["created_at"].endswith("Z")
        and item["updated_at"].endswith("Z")
        for item in items
    )


@pytest.mark.tc("ADCR-07")
async def test_list_equipment_include_aliases_true_editor_returns_admin_items(
    client: AsyncClient, auth_headers
):
    res = await client.get(
        EQUIPMENT_URL, params={"include_aliases": "true", "limit": 100}, headers=await auth_headers("editor")
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == {"data", "pagination"} and _all_have_admin_shape(body["data"])

    by_code = {item["code"]: item for item in body["data"]}
    assert "test_retired_machine" not in by_code
    cable = by_code["cable_crossover"]
    assert (cable["synonyms"], len(cable["aliases"])) == (["máy cáp", "tạ cáp"], 3)
    assert _alias_pairs(cable["aliases"]) == {
        ("ai_label", "cable_crossover_machine"),
        ("synonym", "máy cáp"),
        ("synonym", "tạ cáp"),
    }


@pytest.mark.tc("ADCR-07")
async def test_list_equipment_include_aliases_permission_and_public_compatibility(
    client: AsyncClient, auth_headers
):
    demo_headers = await auth_headers("demo")
    editor_headers = await auth_headers("editor")

    _err(
        await client.get(EQUIPMENT_URL, params={"include_aliases": "true"}, headers=demo_headers),
        403,
        "permission_denied",
    )

    for headers in (demo_headers, editor_headers):
        res = await client.get(EQUIPMENT_URL, params={"limit": 100}, headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert len(data) > 0 and all(set(item) == EQUIPMENT_PUBLIC_KEYS for item in data)
        assert "cable_crossover_machine" not in res.text


@pytest.mark.tc("ADCR-07")
async def test_list_equipment_include_aliases_paginates_with_cursor(
    client: AsyncClient, auth_headers
):
    headers = await auth_headers("editor")
    page1 = await client.get(EQUIPMENT_URL, params={"include_aliases": "true", "limit": 15}, headers=headers)
    assert page1.status_code == 200, page1.text
    body1 = page1.json()
    cursor = body1["pagination"]["next_cursor"]
    assert (len(body1["data"]), body1["pagination"]["has_more"], isinstance(cursor, str)) == (15, True, True)

    page2 = await client.get(
        EQUIPMENT_URL, params={"include_aliases": "true", "limit": 15, "cursor": cursor}, headers=headers
    )
    assert page2.status_code == 200, page2.text
    body2 = page2.json()
    all_ids = [item["id"] for item in body1["data"] + body2["data"]]
    assert (body2["pagination"], all_ids) == ({"next_cursor": None, "has_more": False}, sorted(set(all_ids)))


@pytest.mark.tc("ADCR-07")
async def test_list_equipment_include_aliases_filters_category_and_rejects_bad_cursor(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    cable_cat_id = await _catalog_id(db, "equipment_categories", "cable")
    cat_res = await client.get(
        EQUIPMENT_URL, params={"include_aliases": "true", "category_id": cable_cat_id}, headers=headers
    )
    assert cat_res.status_code == 200, cat_res.text
    assert {item["code"] for item in cat_res.json()["data"]} == {
        "cable_crossover",
        "lat_pulldown_machine",
        "seated_row_machine",
    }

    bad_res = await client.get(
        EQUIPMENT_URL, params={"include_aliases": "true", "cursor": "!!!invalid"}, headers=headers
    )
    _err(bad_res, 422, "validation_error")


async def test_get_equipment_missing_or_soft_deleted_returns_404_and_invalid_id_returns_422(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    retired_id = await _catalog_id(db, "equipment", "test_retired_machine")

    _err(await client.get(f"{EQUIPMENT_URL}/999999", headers=headers), 404, "not_found")
    _err(await client.get(f"{EQUIPMENT_URL}/{retired_id}", headers=headers), 404, "not_found")
    _err(await client.get(f"{EQUIPMENT_URL}/abc", headers=headers), 422, "validation_error")


async def test_equipment_admin_endpoints_unauthenticated_return_401(
    client: AsyncClient, db: AsyncSession
):
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    dumbbell_id = await _catalog_id(db, "equipment", "dumbbell")

    responses = [
        await client.post(
            EQUIPMENT_URL,
            json={"code": "test_unauth_eq", "name": "Không đăng nhập", "category_id": machine_id},
        ),
        await client.get(f"{EQUIPMENT_URL}/{dumbbell_id}"),
        await client.patch(f"{EQUIPMENT_URL}/{dumbbell_id}", json={"name": "Sửa không token"}),
        await client.delete(f"{EQUIPMENT_URL}/{dumbbell_id}"),
    ]
    for res in responses:
        _err(res, 401, "token_invalid")
        assert res.headers.get("WWW-Authenticate") == "Bearer"


async def test_equipment_admin_endpoints_demo_missing_permission_return_403(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    dumbbell_id = await _catalog_id(db, "equipment", "dumbbell")
    eq_before = await _count_table(db, "catalog.equipment")
    row_before = await _equipment_row_snapshot(db, dumbbell_id)
    audit_before = await _count_audit(db, "equipment")
    headers = await auth_headers("demo")

    post_res = await client.post(
        EQUIPMENT_URL,
        json={"code": "test_forbidden_eq", "name": "Thiếu quyền", "category_id": machine_id},
        headers=headers,
    )
    _err(post_res, 403, "permission_denied")
    _err(await client.get(f"{EQUIPMENT_URL}/{dumbbell_id}", headers=headers), 403, "permission_denied")
    _err(
        await client.patch(f"{EQUIPMENT_URL}/{dumbbell_id}", json={"name": "Thiếu quyền"}, headers=headers),
        403,
        "permission_denied",
    )
    _err(await client.delete(f"{EQUIPMENT_URL}/{dumbbell_id}", headers=headers), 403, "permission_denied")

    assert await _count_table(db, "catalog.equipment") == eq_before
    assert await _equipment_row_snapshot(db, dumbbell_id) == row_before
    assert await _count_audit(db, "equipment") == audit_before


# --- Nhóm cơ ---
async def _muscle_group_row_snapshot(db: AsyncSession, muscle_group_id: int) -> dict[str, Any] | None:
    sql = """
    SELECT code, name, name_en, parent_id, body_region_id, heatmap_region_key,
           base_recovery_hours, display_order, description, updated_at
    FROM catalog.muscle_groups
    WHERE id = :id
    """
    row = (await db.execute(text(sql), {"id": muscle_group_id})).mappings().first()
    return dict(row) if row is not None else None


async def _create_neck_pair(
    client: AsyncClient, upper_body_id: int, headers: dict[str, str]
) -> tuple[dict[str, Any], dict[str, Any]]:
    root_res = await client.post(
        MUSCLE_GROUPS_URL,
        json={
            "code": "test_neck_root",
            "name": "Cổ",
            "body_region_id": upper_body_id,
            "base_recovery_hours": 36,
            "display_order": 10,
        },
        headers=headers,
    )
    assert root_res.status_code == 201, root_res.text
    root = root_res.json()

    child_res = await client.post(
        MUSCLE_GROUPS_URL,
        json={
            "code": "test_neck_front",
            "name": "Cơ cổ trước",
            "parent_id": root["id"],
            "heatmap_region_key": "test_neck_front",
            "base_recovery_hours": 24,
            "display_order": 1,
        },
        headers=headers,
    )
    assert child_res.status_code == 201, child_res.text
    return root, child_res.json()


def _assert_muscle_group_created(res: Response, expected: dict[str, Any]) -> dict[str, Any]:
    assert res.status_code == 201, res.text
    body = res.json()
    assert type(body["id"]) is int
    assert set(body) == MUSCLE_GROUP_ADMIN_KEYS
    assert res.headers["Location"] == f"/api/v1/muscle-groups/{body['id']}"
    assert (body["created_at"].endswith("Z"), body["updated_at"].endswith("Z")) == (True, True)
    for key, value in expected.items():
        assert body[key] == value
    return body


@pytest.mark.tc("ADCR-08")
async def test_create_and_get_muscle_group_root_and_child_returns_201_and_matches_tree(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    headers = await auth_headers("editor")

    root_res = await client.post(
        MUSCLE_GROUPS_URL,
        json={
            "code": "test_neck_root",
            "name": "Cổ",
            "body_region_id": upper_body_id,
            "base_recovery_hours": 36,
            "display_order": 10,
        },
        headers=headers,
    )
    root = _assert_muscle_group_created(
        root_res, {"parent_id": None, "base_recovery_hours": 36, "display_order": 10}
    )
    assert root["body_region"]["code"] == "upper_body"

    child_res = await client.post(
        MUSCLE_GROUPS_URL,
        json={
            "code": "test_neck_front",
            "name": "Cơ cổ trước",
            "parent_id": root["id"],
            "heatmap_region_key": "test_neck_front",
            "base_recovery_hours": 24,
            "display_order": 1,
        },
        headers=headers,
    )
    _assert_muscle_group_created(
        child_res, {"parent_id": root["id"], "body_region": None, "heatmap_region_key": "test_neck_front"}
    )


@pytest.mark.tc("ADCR-08")
async def test_get_muscle_group_by_id_and_tree_include_newly_created_nodes(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    headers = await auth_headers("editor")
    root, child = await _create_neck_pair(client, upper_body_id, headers)

    get_root = await client.get(f"{MUSCLE_GROUPS_URL}/{root['id']}", headers=headers)
    get_child = await client.get(f"{MUSCLE_GROUPS_URL}/{child['id']}", headers=headers)
    assert (get_root.status_code, get_root.json()) == (200, root)
    assert (get_child.status_code, get_child.json()) == (200, child)

    tree_res = await client.get(MUSCLE_GROUPS_URL, headers=headers)
    assert tree_res.status_code == 200, tree_res.text
    roots_by_code = {item["code"]: item for item in tree_res.json()["data"]}
    assert "test_neck_root" in roots_by_code
    child_codes = [item["code"] for item in roots_by_code["test_neck_root"]["children"]]
    assert "test_neck_front" in child_codes


@pytest.mark.tc("ADCR-08")
async def test_create_muscle_group_records_one_audit_per_creation(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    audit_before = await _count_audit(db, "muscle_group", action="muscle_group.create")
    root, child = await _create_neck_pair(client, upper_body_id, await auth_headers("editor"))

    assert await _count_audit(db, "muscle_group", action="muscle_group.create") == audit_before + 2
    for created, expected_code in ((root, "test_neck_root"), (child, "test_neck_front")):
        rid = str(created["id"])
        assert await _count_audit(db, "muscle_group", action="muscle_group.create", resource_id=rid) == 1
        audit = await _latest_audit(db, "muscle_group", rid)
        assert (audit["resource_type"], audit["action"], audit["actor_user_id"]) == (
            "muscle_group",
            "muscle_group.create",
            EDITOR_UUID,
        )
        assert audit["changes"]["after"]["code"] == expected_code


@pytest.mark.tc("ADCR-09")
@pytest.mark.parametrize(
    "case",
    [
        ({"code": "lats", "name": "Trùng mã", "use_region": True}, 409, "conflict"),
        (
            {"code": "test_dup_hm", "name": "Trùng heatmap", "use_region": True, "heatmap_region_key": "lats"},
            409,
            "conflict",
        ),
        ({"code": "test_both", "name": "Cả cha và vùng", "use_parent": True, "use_region": True}, 422, "validation_error"),
        ({"code": "test_neither", "name": "Thiếu cả hai"}, 422, "validation_error"),
        (
            {"code": "test_low_hr", "name": "Giờ thấp", "use_region": True, "base_recovery_hours": 6},
            422,
            "validation_error",
        ),
        (
            {"code": "test_high_hr", "name": "Giờ cao", "use_region": True, "base_recovery_hours": 200},
            422,
            "validation_error",
        ),
        ({"code": "Bad Code", "name": "Mã sai", "use_region": True}, 422, "validation_error"),
        ({"code": "test_bad_parent", "name": "Cha không tồn tại", "parent_id": 9999}, 422, "validation_error"),
        ({"code": "test_bad_region", "name": "Vùng không tồn tại", "body_region_id": 9999}, 422, "validation_error"),
    ],
    ids=[
        "dup_code",
        "dup_heatmap",
        "both_parent_and_region",
        "neither_parent_nor_region",
        "recovery_hours_too_low",
        "recovery_hours_too_high",
        "bad_code_format",
        "nonexistent_parent",
        "nonexistent_body_region",
    ],
)
async def test_create_muscle_group_conflict_or_invalid_keeps_db_and_audit_unchanged(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[dict[str, Any], int, str]
):
    spec, expected_status, expected_code = case
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    back_id = await _catalog_id(db, "muscle_groups", "back")
    payload = {k: v for k, v in spec.items() if k not in {"use_region", "use_parent"}}
    if spec.get("use_region"):
        payload["body_region_id"] = upper_body_id
    if spec.get("use_parent"):
        payload["parent_id"] = back_id

    count_before = await _count_table(db, "catalog.muscle_groups")
    audit_before = await _count_audit(db, "muscle_group")

    res = await client.post(MUSCLE_GROUPS_URL, json=payload, headers=await auth_headers("editor"))
    err = _err(res, expected_status, expected_code)
    if expected_status == 422:
        assert len(err["details"]) > 0
    assert await _count_table(db, "catalog.muscle_groups") == count_before
    assert await _count_audit(db, "muscle_group") == audit_before


@pytest.mark.tc("ADCR-10")
async def test_patch_muscle_group_promotes_child_to_root_and_records_diff_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    headers = await auth_headers("editor")
    root, child = await _create_neck_pair(client, upper_body_id, headers)
    child_id = child["id"]
    audit_before = await _count_audit(db, "muscle_group", action="muscle_group.update", resource_id=str(child_id))
    patch_body = {
        "name": "Cơ cổ (sửa)",
        "parent_id": None,
        "body_region_id": upper_body_id,
        "heatmap_region_key": None,
        "base_recovery_hours": 48,
    }

    res = await client.patch(f"{MUSCLE_GROUPS_URL}/{child_id}", json=patch_body, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == MUSCLE_GROUP_ADMIN_KEYS and body["updated_at"].endswith("Z")
    assert (body["name"], body["parent_id"], body["body_region"]["code"], body["heatmap_region_key"], body["base_recovery_hours"]) == (
        "Cơ cổ (sửa)", None, "upper_body", None, 48
    )

    assert await _count_audit(db, "muscle_group", action="muscle_group.update", resource_id=str(child_id)) == audit_before + 1
    audit = await _latest_audit(db, "muscle_group", str(child_id))
    assert (audit["resource_type"], audit["action"], audit["actor_user_id"]) == (
        "muscle_group", "muscle_group.update", EDITOR_UUID
    )
    assert audit["changes"] == {
        "before": {
            "name": "Cơ cổ trước",
            "parent_id": root["id"],
            "body_region_id": None,
            "heatmap_region_key": "test_neck_front",
            "base_recovery_hours": 24,
        },
        "after": patch_body,
    }


@pytest.mark.tc("ADCR-11")
async def test_patch_muscle_group_conflict_cycle_hierarchy_and_validation_errors(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    back_id = await _catalog_id(db, "muscle_groups", "back")
    headers = await auth_headers("editor")
    root, child = await _create_neck_pair(client, upper_body_id, headers)
    root_id, child_id = root["id"], child["id"]

    root_before = await _muscle_group_row_snapshot(db, root_id)
    child_before = await _muscle_group_row_snapshot(db, child_id)
    audit_before = await _count_audit(db, "muscle_group", action="muscle_group.update")

    cases: list[tuple[int, dict[str, Any], int, str]] = [
        (child_id, {"code": "lats"}, 409, "conflict"),
        (child_id, {"heatmap_region_key": "lats"}, 409, "conflict"),
        (root_id, {"parent_id": root_id}, 422, "validation_error"),
        (root_id, {"parent_id": root_id, "body_region_id": None}, 422, "validation_error"),
        (root_id, {"parent_id": child_id, "body_region_id": None}, 422, "validation_error"),
        (root_id, {"parent_id": back_id}, 422, "validation_error"),
        (root_id, {}, 422, "validation_error"),
        (root_id, {"base_recovery_hours": 5}, 422, "validation_error"),
        (9999, {"name": "Không tồn tại"}, 404, "not_found"),
        (40000, {"name": "Tràn smallint"}, 422, "validation_error"),
    ]
    for target_id, payload, status, code in cases:
        _err(await client.patch(f"{MUSCLE_GROUPS_URL}/{target_id}", json=payload, headers=headers), status, code)

    assert await _muscle_group_row_snapshot(db, root_id) == root_before
    assert await _muscle_group_row_snapshot(db, child_id) == child_before
    assert await _count_audit(db, "muscle_group", action="muscle_group.update") == audit_before


@pytest.mark.tc("ADCR-12")
async def test_delete_muscle_group_unreferenced_hard_deletes_and_records_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    back_id = await _catalog_id(db, "muscle_groups", "back")
    headers = await auth_headers("editor")
    create_res = await client.post(
        MUSCLE_GROUPS_URL,
        json={"code": "test_leaf_del", "name": "Cơ lá xoá thử", "parent_id": back_id},
        headers=headers,
    )
    assert create_res.status_code == 201, create_res.text
    leaf_id = create_res.json()["id"]

    del_res = await client.delete(f"{MUSCLE_GROUPS_URL}/{leaf_id}", headers=headers)
    assert (del_res.status_code, del_res.content) == (204, b"")
    assert await _muscle_group_row_snapshot(db, leaf_id) is None

    assert await _count_audit(db, "muscle_group", action="muscle_group.delete", resource_id=str(leaf_id)) == 1
    audit = await _latest_audit(db, "muscle_group", str(leaf_id))
    assert (audit["resource_type"], audit["action"], audit["actor_user_id"]) == (
        "muscle_group",
        "muscle_group.delete",
        EDITOR_UUID,
    )
    assert audit["changes"]["before"]["code"] == "test_leaf_del"

    _err(await client.get(f"{MUSCLE_GROUPS_URL}/{leaf_id}", headers=headers), 404, "not_found")
    _err(await client.delete(f"{MUSCLE_GROUPS_URL}/{leaf_id}", headers=headers), 404, "not_found")
    assert await _count_audit(db, "muscle_group", action="muscle_group.delete", resource_id=str(leaf_id)) == 1


@pytest.mark.tc("ADCR-13")
async def test_delete_muscle_group_referenced_returns_409_without_deleting_or_auditing(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    headers = await auth_headers("editor")
    back_id = await _catalog_id(db, "muscle_groups", "back")
    lats_id = await _catalog_id(db, "muscle_groups", "lats")

    create_res = await client.post(
        MUSCLE_GROUPS_URL,
        json={"code": "test_sore_ref", "name": "Cơ bị đau cơ tham chiếu", "parent_id": back_id},
        headers=headers,
    )
    assert create_res.status_code == 201, create_res.text
    sore_mg_id = create_res.json()["id"]
    await db.execute(
        text(
            "INSERT INTO training.muscle_soreness_reports (user_id, muscle_group_id, soreness_level) "
            "VALUES (:user_id, :mg_id, 5)"
        ),
        {"user_id": DEMO_UUID, "mg_id": sore_mg_id},
    )
    # Giải phóng savepoint trong transaction ngoài của test để dòng tham chiếu không mất khi request 409 trước rollback.
    await db.commit()

    audit_before = await _count_audit(db, "muscle_group", action="muscle_group.delete")
    for target_id in (back_id, lats_id, sore_mg_id):
        _err(await client.delete(f"{MUSCLE_GROUPS_URL}/{target_id}", headers=headers), 409, "conflict")
        assert await _muscle_group_row_snapshot(db, target_id) is not None

    assert await _count_audit(db, "muscle_group", action="muscle_group.delete") == audit_before


async def test_get_muscle_group_missing_or_invalid_id_returns_404_or_422(
    client: AsyncClient, auth_headers
):
    headers = await auth_headers("editor")
    _err(await client.get(f"{MUSCLE_GROUPS_URL}/9999", headers=headers), 404, "not_found")
    _err(await client.get(f"{MUSCLE_GROUPS_URL}/40000", headers=headers), 422, "validation_error")
    _err(await client.get(f"{MUSCLE_GROUPS_URL}/abc", headers=headers), 422, "validation_error")


async def test_muscle_group_admin_endpoints_unauthenticated_return_401(
    client: AsyncClient, db: AsyncSession
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    back_id = await _catalog_id(db, "muscle_groups", "back")
    responses = [
        await client.post(
            MUSCLE_GROUPS_URL,
            json={"code": "test_unauth_mg", "name": "Không đăng nhập", "body_region_id": upper_body_id},
        ),
        await client.get(f"{MUSCLE_GROUPS_URL}/{back_id}"),
        await client.patch(f"{MUSCLE_GROUPS_URL}/{back_id}", json={"name": "Sửa không token"}),
        await client.delete(f"{MUSCLE_GROUPS_URL}/{back_id}"),
    ]
    for res in responses:
        _err(res, 401, "token_invalid")
        assert res.headers.get("WWW-Authenticate") == "Bearer"


async def test_muscle_group_admin_endpoints_demo_missing_permission_return_403(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    back_id = await _catalog_id(db, "muscle_groups", "back")
    count_before = await _count_table(db, "catalog.muscle_groups")
    row_before = await _muscle_group_row_snapshot(db, back_id)
    audit_before = await _count_audit(db, "muscle_group")
    headers = await auth_headers("demo")

    _err(
        await client.post(
            MUSCLE_GROUPS_URL,
            json={"code": "test_forbidden_mg", "name": "Thiếu quyền", "body_region_id": upper_body_id},
            headers=headers,
        ),
        403,
        "permission_denied",
    )
    _err(await client.get(f"{MUSCLE_GROUPS_URL}/{back_id}", headers=headers), 403, "permission_denied")
    _err(
        await client.patch(f"{MUSCLE_GROUPS_URL}/{back_id}", json={"name": "Thiếu quyền"}, headers=headers),
        403,
        "permission_denied",
    )
    _err(await client.delete(f"{MUSCLE_GROUPS_URL}/{back_id}", headers=headers), 403, "permission_denied")

    assert await _count_table(db, "catalog.muscle_groups") == count_before
    assert await _muscle_group_row_snapshot(db, back_id) == row_before
    assert await _count_audit(db, "muscle_group") == audit_before

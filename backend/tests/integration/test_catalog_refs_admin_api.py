"""Integration test module biên tập danh mục tham chiếu (be-admin-catalog-refs) trên PostgreSQL thật."""

import uuid
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import persona_id

EQUIPMENT_URL = "/api/v1/equipment"
EDITOR_UUID = uuid.UUID(persona_id(2))
EQUIPMENT_ADMIN_KEYS = {
    "id",
    "code",
    "name",
    "name_en",
    "description",
    "category",
    "image_media_id",
    "synonyms",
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

    post_res = await client.post(
        EQUIPMENT_URL,
        json={"code": "test_unauth_eq", "name": "Không đăng nhập", "category_id": machine_id},
    )
    _err(post_res, 401, "token_invalid")
    assert post_res.headers.get("WWW-Authenticate") == "Bearer"

    get_res = await client.get(f"{EQUIPMENT_URL}/{dumbbell_id}")
    _err(get_res, 401, "token_invalid")
    assert get_res.headers.get("WWW-Authenticate") == "Bearer"


async def test_equipment_admin_endpoints_demo_missing_permission_return_403(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    dumbbell_id = await _catalog_id(db, "equipment", "dumbbell")
    eq_before = await _count_table(db, "catalog.equipment")
    audit_before = await _count_audit(db, "equipment", action="equipment.create")
    headers = await auth_headers("demo")

    post_res = await client.post(
        EQUIPMENT_URL,
        json={"code": "test_forbidden_eq", "name": "Thiếu quyền", "category_id": machine_id},
        headers=headers,
    )
    _err(post_res, 403, "permission_denied")
    assert await _count_table(db, "catalog.equipment") == eq_before
    assert await _count_audit(db, "equipment", action="equipment.create") == audit_before

    get_res = await client.get(f"{EQUIPMENT_URL}/{dumbbell_id}", headers=headers)
    _err(get_res, 403, "permission_denied")

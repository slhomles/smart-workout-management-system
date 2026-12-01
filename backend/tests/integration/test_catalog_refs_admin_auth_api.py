"""Integration test xác thực và phân quyền tổng hợp cho 12 endpoint quản trị danh mục (ADCR-21, ADCR-22)."""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any
import uuid

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services import permission_service
from tests.conftest import persona_id
from tests.integration.test_catalog_refs_admin_api import (
    EQUIPMENT_URL,
    MUSCLE_GROUPS_URL,
    _catalog_id,
    _count_audit,
    _count_table,
    _equipment_create_payload,
    _err,
    _latest_audit,
)
from tests.integration.test_plan_templates_admin_api import (
    PLAN_TEMPLATES_URL,
    _difficulty_id,
    _exercise_id,
    _goal_type_id,
    _template_id,
    _valid_create_payload,
)

ADMIN_UUID = uuid.UUID(persona_id(1))
_RequestCall = tuple[str, str, dict[str, Any] | None]

_COUNTED_TABLES = (
    "catalog.equipment",
    "catalog.equipment_aliases",
    "catalog.muscle_groups",
    "training.workout_plans",
    "training.workout_plan_days",
    "training.workout_plan_exercises",
    "auth.audit_logs",
)

_GROUP_PERMISSIONS = (
    ("equipment", "equipment:manage"),
    ("muscle_group", "muscle_group:manage"),
    ("plan_template", "plan_template:manage"),
)


@dataclass(frozen=True)
class _AuthTargets:
    """ID seed hợp lệ và payload POST hợp lệ cho 3 nhóm danh mục quản trị."""

    equipment_id: int
    muscle_group_id: int
    template_id: str
    equipment_post: dict[str, Any]
    muscle_group_post: dict[str, Any]
    plan_template_post: dict[str, Any]


async def _load_targets(db: AsyncSession) -> _AuthTargets:
    """Đọc ID bản ghi seed và dựng payload hợp lệ (để xác nhận chặn do auth/quyền, không phải 422)."""
    machine_id = await _catalog_id(db, "equipment_categories", "machine")
    upper_body_id = await _catalog_id(db, "body_regions", "upper_body")
    dumbbell_row_id = await _exercise_id(db, "dumbbell-row")
    plank_id = await _exercise_id(db, "plank")
    gain_muscle_id = await _goal_type_id(db, "gain_muscle")
    beginner_id = await _difficulty_id(db, "beginner")
    return _AuthTargets(
        equipment_id=await _catalog_id(db, "equipment", "ab_wheel"),
        muscle_group_id=await _catalog_id(db, "muscle_groups", "lats"),
        template_id=_template_id(7),
        equipment_post=_equipment_create_payload(machine_id),
        muscle_group_post={
            "code": "test_auth_neck",
            "name": "Cơ cổ thử nghiệm",
            "body_region_id": upper_body_id,
            "base_recovery_hours": 36,
            "display_order": 10,
        },
        plan_template_post=_valid_create_payload(dumbbell_row_id, plank_id, gain_muscle_id, beginner_id),
    )


def _group_calls(targets: _AuthTargets) -> dict[str, tuple[_RequestCall, ...]]:
    """Ánh xạ 3 nhóm danh mục sang đúng 4 endpoint quản trị (POST, GET/{id}, PATCH/{id}, DELETE/{id})."""
    eq_item = f"{EQUIPMENT_URL}/{targets.equipment_id}"
    mg_item = f"{MUSCLE_GROUPS_URL}/{targets.muscle_group_id}"
    tpl_item = f"{PLAN_TEMPLATES_URL}/{targets.template_id}"
    return {
        "equipment": (
            ("POST", EQUIPMENT_URL, targets.equipment_post),
            ("GET", eq_item, None),
            ("PATCH", eq_item, {"name": "Thiết bị không được phép sửa"}),
            ("DELETE", eq_item, None),
        ),
        "muscle_group": (
            ("POST", MUSCLE_GROUPS_URL, targets.muscle_group_post),
            ("GET", mg_item, None),
            ("PATCH", mg_item, {"name": "Nhóm cơ không được phép sửa"}),
            ("DELETE", mg_item, None),
        ),
        "plan_template": (
            ("POST", PLAN_TEMPLATES_URL, targets.plan_template_post),
            ("GET", tpl_item, None),
            ("PATCH", tpl_item, {"name": "Giáo án không được phép sửa"}),
            ("DELETE", tpl_item, None),
        ),
    }


def _all_12_calls(targets: _AuthTargets) -> list[_RequestCall]:
    groups = _group_calls(targets)
    return [call for name, _ in _GROUP_PERMISSIONS for call in groups[name]]


async def _db_snapshot(db: AsyncSession, targets: _AuthTargets) -> dict[str, Any]:
    """Chụp số dòng các bảng liên quan và trạng thái 3 bản ghi seed đích."""
    counts = tuple([await _count_table(db, table) for table in _COUNTED_TABLES])
    eq_row = (
        await db.execute(
            text("SELECT name, deleted_at FROM catalog.equipment WHERE id = :id"),
            {"id": targets.equipment_id},
        )
    ).first()
    mg_name = await db.scalar(
        text("SELECT name FROM catalog.muscle_groups WHERE id = :id"),
        {"id": targets.muscle_group_id},
    )
    tpl_row = (
        await db.execute(
            text("SELECT name, status::text, deleted_at FROM training.workout_plans WHERE id = :id"),
            {"id": uuid.UUID(targets.template_id)},
        )
    ).first()
    return {
        "counts": counts,
        "equipment": tuple(eq_row) if eq_row is not None else None,
        "muscle_group": mg_name,
        "plan_template": tuple(tpl_row) if tpl_row is not None else None,
    }


def _grant_permissions(monkeypatch: pytest.MonkeyPatch, perms: set[str]) -> None:
    """Giả lập tập permission của `permission_service.get_permissions` (không chạm Redis)."""

    async def _only_granted(_db: AsyncSession, _user_id: uuid.UUID) -> set[str]:
        return set(perms)

    monkeypatch.setattr(permission_service, "get_permissions", _only_granted)


async def _send(client: AsyncClient, call: _RequestCall, headers: dict[str, str]) -> Response:
    method, url, body = call
    return await client.request(method, url, json=body, headers=headers)


async def _assert_calls_rejected(
    client: AsyncClient,
    calls: Iterable[_RequestCall],
    headers: dict[str, str],
    expected: tuple[int, str],
) -> None:
    status, code = expected
    for call in calls:
        res = await _send(client, call, headers)
        _err(res, status, code)
        if status == 401:
            assert res.headers.get("WWW-Authenticate") == "Bearer"


async def _assert_admin_post_created(
    db: AsyncSession,
    res: Response,
    spec: tuple[str, str, str],
) -> None:
    """Kiểm tra POST trả 201 + Location đúng và ghi đúng 1 dòng audit với actor là `admin` (…01)."""
    base_url, resource_type, action = spec
    assert res.status_code == 201, res.text
    resource_id = str(res.json()["id"])
    assert res.headers.get("Location") == f"{base_url}/{resource_id}"
    assert await _count_audit(db, resource_type, action=action, resource_id=resource_id) == 1
    audit = await _latest_audit(db, resource_type, resource_id)
    assert audit is not None
    assert (audit["resource_type"], audit["action"], audit["actor_user_id"]) == (
        resource_type,
        action,
        ADMIN_UUID,
    )


# --- ADCR-21 ---
@pytest.mark.tc("ADCR-21")
async def test_admin_catalog_endpoints_without_auth_returns_401_and_leaves_db_unchanged(
    client: AsyncClient, db: AsyncSession
):
    targets = await _load_targets(db)
    before = await _db_snapshot(db, targets)
    assert before["equipment"][1] is None
    assert before["plan_template"][1:] == ("draft", None)

    await _assert_calls_rejected(client, _all_12_calls(targets), {}, (401, "token_invalid"))
    assert await _db_snapshot(db, targets) == before


# --- ADCR-22 ---
@pytest.mark.tc("ADCR-22")
async def test_admin_catalog_endpoints_as_demo_returns_403_and_leaves_db_unchanged(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    targets = await _load_targets(db)
    before = await _db_snapshot(db, targets)
    demo_headers = await auth_headers("demo")
    calls = [
        *_all_12_calls(targets),
        ("GET", f"{EQUIPMENT_URL}?include_aliases=true", None),
        ("GET", f"{PLAN_TEMPLATES_URL}?status=draft", None),
    ]

    await _assert_calls_rejected(client, calls, demo_headers, (403, "permission_denied"))
    assert await _db_snapshot(db, targets) == before


@pytest.mark.tc("ADCR-22")
async def test_admin_catalog_endpoints_single_permission_blocks_other_groups(
    client: AsyncClient, db: AsyncSession, auth_headers, monkeypatch: pytest.MonkeyPatch
):
    targets = await _load_targets(db)
    before = await _db_snapshot(db, targets)
    groups = _group_calls(targets)
    demo_headers = await auth_headers("demo")

    for allowed_group, manage_perm in _GROUP_PERMISSIONS:
        _grant_permissions(monkeypatch, {manage_perm})
        # Đối chứng: cùng nhóm cho phép dù token là của `demo` (không có role editor/admin).
        same_group_get = groups[allowed_group][1]
        assert (await _send(client, same_group_get, demo_headers)).status_code == 200

        other_calls = [call for name, calls in groups.items() if name != allowed_group for call in calls]
        await _assert_calls_rejected(client, other_calls, demo_headers, (403, "permission_denied"))

    # Biến thể list: có quyền `*:read` + 1 quyền `*:manage` chỉ mở đúng list quản trị tương ứng.
    _grant_permissions(monkeypatch, {"equipment:read", "plan_template:read", "equipment:manage"})
    assert (await client.get(f"{EQUIPMENT_URL}?include_aliases=true", headers=demo_headers)).status_code == 200
    _err(await client.get(f"{PLAN_TEMPLATES_URL}?status=draft", headers=demo_headers), 403, "permission_denied")

    _grant_permissions(monkeypatch, {"equipment:read", "plan_template:read", "plan_template:manage"})
    assert (await client.get(f"{PLAN_TEMPLATES_URL}?status=draft", headers=demo_headers)).status_code == 200
    _err(await client.get(f"{EQUIPMENT_URL}?include_aliases=true", headers=demo_headers), 403, "permission_denied")

    assert await _db_snapshot(db, targets) == before


@pytest.mark.tc("ADCR-22")
async def test_admin_catalog_post_as_expired_trainer_returns_403_and_leaves_db_unchanged(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    targets = await _load_targets(db)
    before = await _db_snapshot(db, targets)
    trainer_headers = await auth_headers("trainer")
    post_calls: list[_RequestCall] = [
        ("POST", EQUIPMENT_URL, targets.equipment_post),
        ("POST", MUSCLE_GROUPS_URL, targets.muscle_group_post),
        ("POST", PLAN_TEMPLATES_URL, targets.plan_template_post),
    ]

    await _assert_calls_rejected(client, post_calls, trainer_headers, (403, "permission_denied"))
    assert await _db_snapshot(db, targets) == before


@pytest.mark.tc("ADCR-22")
async def test_admin_catalog_post_as_admin_returns_201_and_records_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    targets = await _load_targets(db)
    audit_total_before = await _count_table(db, "auth.audit_logs")
    admin_headers = await auth_headers("admin")
    post_specs = (
        (EQUIPMENT_URL, targets.equipment_post, "equipment", "equipment.create"),
        (MUSCLE_GROUPS_URL, targets.muscle_group_post, "muscle_group", "muscle_group.create"),
        (PLAN_TEMPLATES_URL, targets.plan_template_post, "plan_template", "plan_template.create"),
    )

    for url, payload, resource_type, action in post_specs:
        res = await client.post(url, json=payload, headers=admin_headers)
        await _assert_admin_post_created(db, res, (url, resource_type, action))

    assert await _count_table(db, "auth.audit_logs") == audit_total_before + 3

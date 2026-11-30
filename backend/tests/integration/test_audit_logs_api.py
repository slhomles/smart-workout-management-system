"""Integration test ghi nhật ký audit cho thao tác quản trị /users (AUDIT-01..06, spec be-audit-log §5)."""

import uuid
from collections.abc import AsyncGenerator
from datetime import datetime, timezone
from typing import Any, NamedTuple

import pytest
import pytest_asyncio
from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import get_redis
from app.models.auth import AuditLog, UserProfile
from app.services.permission_service import cache_key
from tests.conftest import persona_id

USERS = "/api/v1/users"
AUDIT_LOGS = "/api/v1/audit-logs"
CACHE_TOUCHED_PERSONAS = (1, 2, 3, 12, 13)


def _action_url(user_id: str, action: str) -> str:
    return f"{USERS}/{user_id}/{action}"


def _roles_url(user_id: str) -> str:
    return f"{USERS}/{user_id}/roles"


def _assert_error(res, status: int, code: str) -> dict:
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["details"], list)
    assert body["error"]["request_id"] == res.headers["X-Request-ID"]
    return body["error"]


async def _count_audit_logs(db: AsyncSession, resource_id: str) -> int:
    count = await db.scalar(
        select(func.count())
        .select_from(AuditLog)
        .where(AuditLog.resource_id == resource_id)
    )
    return int(count or 0)


async def _latest_audit_log(db: AsyncSession, resource_id: str) -> AuditLog:
    row = await db.scalar(
        select(AuditLog)
        .where(AuditLog.resource_id == resource_id)
        .order_by(AuditLog.id.desc())
        .limit(1)
        .execution_options(populate_existing=True)
    )
    assert row is not None, f"Không tìm thấy dòng audit cho resource_id={resource_id}"
    return row


class _ExpectedAudit(NamedTuple):
    actor_user_id: uuid.UUID
    action: str
    resource_id: str
    changes: dict
    request_id: str | None = None
    ip_address: str | None = None


def _assert_audit_entry(log: AuditLog, expected: _ExpectedAudit) -> None:
    assert (
        log.actor_user_id,
        log.action,
        log.resource_type,
        log.resource_id,
        log.changes,
    ) == (
        expected.actor_user_id,
        expected.action,
        "user",
        expected.resource_id,
        expected.changes,
    )
    if expected.request_id is not None:
        assert log.request_id == expected.request_id
    if expected.ip_address is not None:
        assert str(log.ip_address) == expected.ip_address
    assert log.created_at is not None


@pytest_asyncio.fixture
async def perm_cache() -> AsyncGenerator[Redis, None]:
    """Xoá cache `perm:<uuid>` của các persona liên quan trước và sau test. Không FLUSHDB."""
    redis = get_redis()
    keys = [cache_key(uuid.UUID(persona_id(nn))) for nn in CACHE_TOUCHED_PERSONAS]
    await redis.delete(*keys)
    try:
        yield redis
    finally:
        await redis.delete(*keys)


@pytest.mark.tc("AUDIT-01")
@pytest.mark.usefixtures("perm_cache")
async def test_lock_active_user_records_audit_log_with_request_metadata(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    admin_id = uuid.UUID(persona_id(1))
    demo = persona_id(3)
    before = await _count_audit_logs(db, demo)
    headers = {**(await auth_headers("admin")), "X-Request-ID": "req_audit001"}

    res = await client.post(_action_url(demo, "lock"), headers=headers)

    assert res.status_code == 200, res.text
    assert res.json()["status"] == "locked"
    assert res.headers["X-Request-ID"] == "req_audit001"
    assert await _count_audit_logs(db, demo) == before + 1

    _assert_audit_entry(
        await _latest_audit_log(db, demo),
        _ExpectedAudit(
            actor_user_id=admin_id,
            action="user.lock",
            resource_id=demo,
            changes={"before": {"status": "active"}, "after": {"status": "locked"}},
            request_id="req_audit001",
            ip_address="127.0.0.1",
        ),
    )


@pytest.mark.tc("AUDIT-02")
@pytest.mark.usefixtures("perm_cache")
async def test_unlock_locked_user_records_audit_log_with_status_only(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    admin_id = uuid.UUID(persona_id(1))
    locked = persona_id(12)
    before = await _count_audit_logs(db, locked)

    res = await client.post(
        _action_url(locked, "unlock"), headers=await auth_headers("admin")
    )

    assert res.status_code == 200, res.text
    assert res.json()["status"] == "active"
    assert await _count_audit_logs(db, locked) == before + 1

    _assert_audit_entry(
        await _latest_audit_log(db, locked),
        _ExpectedAudit(
            actor_user_id=admin_id,
            action="user.unlock",
            resource_id=locked,
            changes={"before": {"status": "locked"}, "after": {"status": "active"}},
            request_id=res.headers["X-Request-ID"],
            ip_address="127.0.0.1",
        ),
    )


@pytest.mark.tc("AUDIT-03")
@pytest.mark.usefixtures("perm_cache")
async def test_replace_roles_records_audit_log_with_sorted_active_roles(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    admin_id = uuid.UUID(persona_id(1))
    demo = persona_id(3)
    before = await _count_audit_logs(db, demo)

    res = await client.put(
        _roles_url(demo),
        json={"roles": ["user", "content_editor"]},
        headers=await auth_headers("admin"),
    )

    assert res.status_code == 200, res.text
    assert res.json()["roles"] == ["content_editor", "user"]
    assert await _count_audit_logs(db, demo) == before + 1

    _assert_audit_entry(
        await _latest_audit_log(db, demo),
        _ExpectedAudit(
            actor_user_id=admin_id,
            action="user.roles_update",
            resource_id=demo,
            changes={
                "before": {"roles": ["user"]},
                "after": {"roles": ["content_editor", "user"]},
            },
            request_id=res.headers["X-Request-ID"],
            ip_address="127.0.0.1",
        ),
    )


@pytest.mark.tc("AUDIT-04")
@pytest.mark.usefixtures("perm_cache")
async def test_lock_already_locked_user_idempotent_still_records_audit_log(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    admin_id = uuid.UUID(persona_id(1))
    locked = persona_id(12)
    before = await _count_audit_logs(db, locked)

    res = await client.post(
        _action_url(locked, "lock"), headers=await auth_headers("admin")
    )

    assert res.status_code == 200, res.text
    assert res.json()["status"] == "locked"
    assert await _count_audit_logs(db, locked) == before + 1

    _assert_audit_entry(
        await _latest_audit_log(db, locked),
        _ExpectedAudit(
            actor_user_id=admin_id,
            action="user.lock",
            resource_id=locked,
            changes={"before": {"status": "locked"}, "after": {"status": "locked"}},
        ),
    )


class _ConflictCase(NamedTuple):
    method: str
    target_nn: int
    suffix: str
    body: dict | None


class _ErrorCase(NamedTuple):
    persona: str
    method: str
    target_id: str | None
    suffix: str
    body: dict | None
    status: int
    error_code: str


@pytest.mark.tc("AUDIT-05")
@pytest.mark.parametrize(
    "case",
    [
        _ConflictCase("POST", 1, "lock", None),
        _ConflictCase("POST", 13, "unlock", None),
        _ConflictCase("PUT", 1, "roles", {"roles": ["user"]}),
    ],
    ids=["lock_self", "unlock_disabled", "last_admin_removes_own_admin"],
)
@pytest.mark.usefixtures("perm_cache")
async def test_conflict_admin_actions_do_not_record_audit_log(
    client: AsyncClient, db: AsyncSession, auth_headers, case: _ConflictCase
) -> None:
    target = persona_id(case.target_nn)
    before = await _count_audit_logs(db, target)

    res = await client.request(
        case.method,
        f"{USERS}/{target}/{case.suffix}",
        json=case.body,
        headers=await auth_headers("admin"),
    )

    _assert_error(res, 409, "conflict")
    assert await _count_audit_logs(db, target) == before


@pytest.mark.tc("AUDIT-06")
@pytest.mark.parametrize(
    "case",
    [
        _ErrorCase("admin", "POST", None, "lock", None, 404, "user_not_found"),
        _ErrorCase("demo", "POST", persona_id(12), "lock", None, 403, "permission_denied"),
        _ErrorCase("admin", "PUT", persona_id(3), "roles", {"roles": []}, 422, "validation_error"),
    ],
    ids=["lock_unknown_404", "lock_forbidden_403", "replace_roles_empty_422"],
)
@pytest.mark.usefixtures("perm_cache")
async def test_failed_admin_actions_do_not_record_audit_log(
    client: AsyncClient, db: AsyncSession, auth_headers, case: _ErrorCase
) -> None:
    target = case.target_id or str(uuid.uuid4())
    before = await _count_audit_logs(db, target)

    res = await client.request(
        case.method,
        f"{USERS}/{target}/{case.suffix}",
        json=case.body,
        headers=await auth_headers(case.persona),
    )

    _assert_error(res, case.status, case.error_code)
    assert await _count_audit_logs(db, target) == before


_AUDIT_ITEM_KEYS = frozenset(
    {
        "id",
        "actor",
        "action",
        "resource_type",
        "resource_id",
        "changes",
        "ip_address",
        "request_id",
        "created_at",
    }
)


async def _insert_audit(
    db: AsyncSession,
    *,
    resource_id: str,
    actor: uuid.UUID | None,
    **extra: Any,
) -> AuditLog:
    """Chèn trực tiếp một dòng `auth.audit_logs` (chỉ flush) cho test GET /audit-logs."""
    changes = extra.get("changes")
    log = AuditLog(
        actor_user_id=actor,
        action=extra.get("action", "user.lock"),
        resource_type=extra.get("resource_type", "user"),
        resource_id=resource_id,
        changes={} if changes is None else changes,
        ip_address=extra.get("ip_address"),
        request_id=extra.get("request_id"),
    )
    if extra.get("created_at") is not None:
        log.created_at = extra["created_at"]
    db.add(log)
    await db.flush()
    return log


def _assert_audit_item_shape(
    item: dict[str, Any],
    expected_ts: datetime,
    expected_actor: dict[str, Any] | None,
) -> None:
    assert set(item) == _AUDIT_ITEM_KEYS
    assert type(item["id"]) is int
    assert item["created_at"].endswith("Z")
    assert datetime.fromisoformat(item["created_at"]) == expected_ts
    assert item["actor"] == expected_actor


@pytest.mark.tc("AUDIT-09")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_returns_items_desc_with_actor_profile(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    admin_id = uuid.UUID(persona_id(1))
    profile = await db.get(UserProfile, admin_id)
    expected_actor = {
        "id": str(admin_id),
        "email": "admin@smartworkout.local",
        "display_name": profile.display_name if profile else None,
    }
    resource_id = str(uuid.uuid4())
    ts1 = datetime(2020, 1, 1, tzinfo=timezone.utc)
    ts2 = datetime(2020, 1, 2, tzinfo=timezone.utc)
    ts3 = datetime(2020, 1, 3, tzinfo=timezone.utc)
    changes_3 = {"before": {"status": "locked"}, "after": {"status": "active"}}
    row1 = await _insert_audit(
        db, resource_id=resource_id, actor=admin_id, created_at=ts1, ip_address="127.0.0.1", request_id="req_audit09_1"
    )
    row3 = await _insert_audit(
        db, resource_id=resource_id, actor=admin_id, created_at=ts3, action="user.unlock", ip_address="127.0.0.1", request_id="req_audit09_3", changes=changes_3
    )
    row2 = await _insert_audit(db, resource_id=resource_id, actor=admin_id, created_at=ts2)

    res = await client.get(AUDIT_LOGS, params={"resource_id": resource_id}, headers=await auth_headers("admin"))

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["pagination"] == {"next_cursor": None, "has_more": False}
    items = body["data"]
    assert [item["id"] for item in items] == [row3.id, row2.id, row1.id]
    for item, expected_ts in zip(items, (ts3, ts2, ts1), strict=True):
        _assert_audit_item_shape(item, expected_ts, expected_actor)
    assert (items[0]["action"], items[0]["resource_type"], items[0]["resource_id"], items[0]["changes"], items[0]["ip_address"], items[0]["request_id"]) == (
        "user.unlock", "user", resource_id, changes_3, "127.0.0.1", "req_audit09_3"
    )
    assert (items[1]["ip_address"], items[1]["request_id"], items[1]["changes"]) == (None, None, {})


@pytest.mark.tc("AUDIT-10")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_returns_null_actor_when_actor_user_id_is_null(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    resource_id = str(uuid.uuid4())
    admin_id = uuid.UUID(persona_id(1))
    null_row = await _insert_audit(
        db,
        resource_id=resource_id,
        actor=None,
        created_at=datetime(2020, 1, 2, tzinfo=timezone.utc),
    )
    admin_row = await _insert_audit(
        db,
        resource_id=resource_id,
        actor=admin_id,
        created_at=datetime(2020, 1, 1, tzinfo=timezone.utc),
    )

    res = await client.get(
        AUDIT_LOGS,
        params={"resource_id": resource_id},
        headers=await auth_headers("admin"),
    )

    assert res.status_code == 200, res.text
    items = res.json()["data"]
    assert [item["id"] for item in items] == [null_row.id, admin_row.id]
    assert items[0]["actor"] is None
    assert items[1]["actor"]["id"] == str(admin_id)


@pytest.mark.tc("AUDIT-14")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_empty_result_returns_empty_page(
    client: AsyncClient, auth_headers
) -> None:
    res = await client.get(
        AUDIT_LOGS,
        params={"resource_id": str(uuid.uuid4())},
        headers=await auth_headers("admin"),
    )

    assert res.status_code == 200, res.text
    assert res.json() == {
        "data": [],
        "pagination": {"next_cursor": None, "has_more": False},
    }


@pytest.mark.tc("AUDIT-16")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_without_token_returns_401(client: AsyncClient) -> None:
    res = await client.get(AUDIT_LOGS)
    _assert_error(res, 401, "token_invalid")


@pytest.mark.tc("AUDIT-17")
@pytest.mark.parametrize("persona", ["editor", "demo"])
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_without_permission_returns_403(
    client: AsyncClient, auth_headers, persona: str
) -> None:
    res = await client.get(AUDIT_LOGS, headers=await auth_headers(persona))
    _assert_error(res, 403, "permission_denied")


async def _get_audit_page(
    client: AsyncClient, headers: dict[str, str], params: dict[str, Any]
) -> tuple[list[int], dict[str, Any]]:
    res = await client.get(AUDIT_LOGS, params=params, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    return [item["id"] for item in body["data"]], body["pagination"]


@pytest.mark.tc("AUDIT-11")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_keyset_pagination_tiebreaks_by_id_desc(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    resource_id = str(uuid.uuid4())
    admin_id = uuid.UUID(persona_id(1))
    same_ts = datetime(2020, 1, 1, tzinfo=timezone.utc)
    r1 = await _insert_audit(db, resource_id=resource_id, actor=admin_id, created_at=same_ts)
    r2 = await _insert_audit(db, resource_id=resource_id, actor=admin_id, created_at=same_ts)
    r3 = await _insert_audit(db, resource_id=resource_id, actor=admin_id, created_at=same_ts)
    expected_desc = sorted([r1.id, r2.id, r3.id], reverse=True)
    headers = await auth_headers("admin")

    page1_ids, page1_pg = await _get_audit_page(
        client, headers, {"resource_id": resource_id, "limit": 2}
    )
    next_cursor = page1_pg["next_cursor"]
    assert page1_ids == expected_desc[:2]
    assert page1_pg["has_more"] is True
    assert isinstance(next_cursor, str)
    assert next_cursor != ""

    page2_ids, page2_pg = await _get_audit_page(
        client, headers, {"resource_id": resource_id, "limit": 2, "cursor": next_cursor}
    )
    assert page2_ids == expected_desc[2:]
    assert page2_pg == {"next_cursor": None, "has_more": False}
    combined = page1_ids + page2_ids
    assert (len(combined), set(combined)) == (3, set(expected_desc))


@pytest.mark.tc("AUDIT-12")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_combined_filters_match_all_conditions(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    rid = str(uuid.uuid4())
    admin_id = uuid.UUID(persona_id(1))
    r1 = await _insert_audit(db, resource_id=rid, actor=admin_id, action="user.lock", resource_type="user")
    r2 = await _insert_audit(db, resource_id=rid, actor=admin_id, action="user.unlock", resource_type="user")
    r3 = await _insert_audit(db, resource_id=rid, actor=None, action="user.lock", resource_type="user")
    r4 = await _insert_audit(db, resource_id=rid, actor=admin_id, action="user.lock", resource_type="role")
    headers = await auth_headers("admin")
    cases = [
        ({"resource_id": rid, "actor_user_id": str(admin_id)}, {r1.id, r2.id, r4.id}),
        ({"resource_id": rid, "action": "user.lock"}, {r1.id, r3.id, r4.id}),
        ({"resource_type": "user", "resource_id": rid}, {r1.id, r2.id, r3.id}),
        (
            {"resource_id": rid, "actor_user_id": str(admin_id), "action": "user.lock", "resource_type": "user"},
            {r1.id},
        ),
    ]
    for params, expected_ids in cases:
        res = await client.get(AUDIT_LOGS, params=params, headers=headers)
        assert res.status_code == 200, res.text
        got_ids = [item["id"] for item in res.json()["data"]]
        assert len(got_ids) == len(expected_ids) and set(got_ids) == expected_ids


@pytest.mark.tc("AUDIT-13")
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_time_range_uses_half_open_from_to_interval(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    resource_id = str(uuid.uuid4())
    admin_id = uuid.UUID(persona_id(1))
    await _insert_audit(
        db, resource_id=resource_id, actor=admin_id, created_at=datetime(2020, 1, 1, tzinfo=timezone.utc)
    )
    middle = await _insert_audit(
        db, resource_id=resource_id, actor=admin_id, created_at=datetime(2020, 1, 2, tzinfo=timezone.utc)
    )
    await _insert_audit(
        db, resource_id=resource_id, actor=admin_id, created_at=datetime(2020, 1, 3, tzinfo=timezone.utc)
    )

    res = await client.get(
        AUDIT_LOGS,
        params={
            "resource_id": resource_id,
            "from": "2020-01-02T00:00:00Z",
            "to": "2020-01-03T00:00:00Z",
        },
        headers=await auth_headers("admin"),
    )

    assert res.status_code == 200, res.text
    items = res.json()["data"]
    assert len(items) == 1
    assert items[0]["id"] == middle.id
    assert items[0]["created_at"] == "2020-01-02T00:00:00Z"


@pytest.mark.tc("AUDIT-15")
@pytest.mark.parametrize(
    ("params", "expected_field"),
    [
        ({"limit": 0}, "limit"),
        ({"limit": 101}, "limit"),
        ({"cursor": "abc!"}, "cursor"),
        ({"actor_user_id": "not-a-uuid"}, "actor_user_id"),
        ({"from": "hôm-qua"}, "from"),
        ({"sort": "created_at"}, "sort"),
        ({"from": "2020-01-02T00:00:00Z", "to": "2020-01-01T00:00:00Z"}, "to"),
        ({"from": "2020-01-02T00:00:00Z", "to": "2020-01-02T00:00:00Z"}, "to"),
    ],
    ids=[
        "limit_zero",
        "limit_over_max",
        "cursor_invalid",
        "actor_user_id_not_uuid",
        "from_invalid_iso",
        "sort_unsupported",
        "from_after_to",
        "from_equal_to",
    ],
)
@pytest.mark.usefixtures("perm_cache")
async def test_list_audit_logs_invalid_query_params_return_422(
    client: AsyncClient, auth_headers, params: dict[str, Any], expected_field: str
) -> None:
    res = await client.get(AUDIT_LOGS, params=params, headers=await auth_headers("admin"))
    err = _assert_error(res, 422, "validation_error")
    assert any(d["field"] == expected_field for d in err["details"]), err["details"]


@pytest.mark.tc("AUDIT-18")
@pytest.mark.usefixtures("perm_cache")
async def test_lock_user_then_list_audit_logs_returns_recorded_entry_first(
    client: AsyncClient, auth_headers
) -> None:
    admin_id = persona_id(1)
    demo = persona_id(3)
    headers = {**(await auth_headers("admin")), "X-Request-ID": "req_audit018"}

    lock_res = await client.post(_action_url(demo, "lock"), headers=headers)
    assert lock_res.status_code == 200, lock_res.text

    list_res = await client.get(
        AUDIT_LOGS,
        params={"resource_id": demo, "action": "user.lock"},
        headers=await auth_headers("admin"),
    )
    assert list_res.status_code == 200, list_res.text
    items = list_res.json()["data"]
    assert items, "Kỳ vọng ít nhất 1 dòng audit vừa ghi"
    first = items[0]
    assert first["actor"]["id"] == admin_id
    assert first["resource_type"] == "user"
    assert first["resource_id"] == demo
    assert first["action"] == "user.lock"
    assert first["changes"]["after"]["status"] == "locked"
    assert first["request_id"] == lock_res.headers["X-Request-ID"]

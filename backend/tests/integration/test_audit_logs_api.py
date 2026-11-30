"""Integration test ghi nhật ký audit cho thao tác quản trị /users (AUDIT-01..06, spec be-audit-log §5)."""

import uuid
from collections.abc import AsyncGenerator
from typing import NamedTuple

import pytest
import pytest_asyncio
from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import get_redis
from app.models.auth import AuditLog
from app.services.permission_service import cache_key
from tests.conftest import persona_id

USERS = "/api/v1/users"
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

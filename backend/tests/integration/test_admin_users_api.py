"""Integration test /users mở rộng (spec docs/features/be-admin-users.md) trên PostgreSQL thật."""

import hashlib
import uuid
from collections.abc import AsyncGenerator, Collection
from datetime import datetime, timezone
from typing import Any, NamedTuple

import pytest
import pytest_asyncio
from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import get_redis
from app.models.auth import (
    AuditLog,
    LoginAttempt,
    Permission,
    RefreshToken,
    Role,
    RolePermission,
    User,
    UserDevice,
    UserProfile,
    UserRole,
)
from app.models.enums import TokenRevokeReason, UserStatus
from app.schemas.base import encode_cursor
from app.services.permission_service import cache_key
from tests.conftest import SEED_PASSWORD, persona_id

USERS = "/api/v1/users"
LOGIN = "/api/v1/auth/login"
REFRESH = "/api/v1/auth/refresh"
ME = "/api/v1/auth/me"
DEMO_REFRESH = "seed-refresh-demo-2"
POWER_IOS_REFRESH = "seed-refresh-power-ios"
POWER_WEB_REFRESH = "seed-refresh-power-web"
CACHE_TOUCHED_PERSONAS = (1, 2, 3, 4, 8, 11, 12, 13, 14, 16)
DEVICE_OUT_KEYS = {
    "id",
    "platform",
    "device_name",
    "os_version",
    "app_version",
    "last_seen_at",
    "revoked_at",
    "created_at",
}
LOGIN_ATTEMPT_OUT_KEYS = {
    "id",
    "email_attempted",
    "ip_address",
    "user_agent",
    "is_succeeded",
    "failure_reason",
    "attempted_at",
}
ADMIN_OUT_KEYS = {
    "id",
    "email",
    "status",
    "email_verified_at",
    "locked_until",
    "display_name",
    "full_name",
    "locale",
    "timezone",
    "unit_system",
    "roles",
    "created_at",
}
MAX_PAGES = 100  # chặn vòng lặp vô hạn nếu cursor hỏng


def _assert_error(res, status: int, code: str) -> dict:
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert error["code"] == code
    assert isinstance(error["message"], str)
    assert isinstance(error["details"], list)
    assert error["request_id"] == res.headers["X-Request-ID"]
    return error


def _assert_page_admin_out(body: dict) -> list[dict]:
    assert set(body) == {"data", "pagination"}
    assert set(body["pagination"]) == {"next_cursor", "has_more"}
    data = body["data"]
    assert all(set(item) == ADMIN_OUT_KEYS for item in data)
    return data


async def _fetch_all_pages(
    client: AsyncClient, headers: dict[str, str], base_params: dict[str, str | int]
) -> list[dict]:
    pages: list[dict] = []
    params = dict(base_params)
    for _ in range(MAX_PAGES):
        res = await client.get(USERS, params=params, headers=headers)
        assert res.status_code == 200, res.text
        body = res.json()
        _assert_page_admin_out(body)
        pages.append(body)
        pagination = body["pagination"]
        if not pagination["has_more"]:
            return pages
        params = {**base_params, "cursor": pagination["next_cursor"]}
    raise AssertionError(f"Phân trang không kết thúc sau {MAX_PAGES} trang")


# --- GET /users (AUSR-01, AUSR-02, AUSR-03) ---
@pytest.mark.tc("AUSR-01")
@pytest.mark.parametrize(
    ("query", "expected_nn"),
    [("binh", 4), ("xuan", 16), ("DEMO@smart", 3)],
    ids=["accented_binh", "accented_xuan", "case_insensitive_email"],
)
async def test_list_users_search_q_matches_name_or_email(
    client: AsyncClient, auth_headers, query: str, expected_nn: int
):
    pages = await _fetch_all_pages(
        client, await auth_headers("admin"), {"q": query, "limit": 100}
    )
    ids = {item["id"] for page in pages for item in page["data"]}
    assert persona_id(expected_nn) in ids
    assert persona_id(1) not in ids
    assert persona_id(14) not in ids


@pytest.mark.tc("AUSR-01")
async def test_list_users_search_q_excludes_soft_deleted_user(
    client: AsyncClient, auth_headers
):
    res = await client.get(
        USERS, params={"q": "uyen", "limit": 100}, headers=await auth_headers("admin")
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert _assert_page_admin_out(body) == []
    assert body["pagination"] == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-01")
@pytest.mark.parametrize("wildcard", ["%", "_", "\\"], ids=["percent", "underscore", "backslash"])
async def test_list_users_search_q_escapes_like_wildcards(
    client: AsyncClient, auth_headers, wildcard: str
):
    res = await client.get(
        USERS, params={"q": wildcard, "limit": 100}, headers=await auth_headers("admin")
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert _assert_page_admin_out(body) == []
    assert body["pagination"] == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-01")
async def test_list_users_search_q_blank_returns_unfiltered_users(
    client: AsyncClient, auth_headers
):
    headers = await auth_headers("admin")
    res_blank = await client.get(USERS, params={"q": "   ", "limit": 100}, headers=headers)
    res_plain = await client.get(USERS, params={"limit": 100}, headers=headers)
    assert res_blank.status_code == 200, res_blank.text
    assert res_plain.status_code == 200, res_plain.text
    blank_body = res_blank.json()
    plain_body = res_plain.json()
    data = _assert_page_admin_out(blank_body)
    assert [item["id"] for item in data] == [item["id"] for item in plain_body["data"]]
    assert blank_body["pagination"] == plain_body["pagination"]
    assert persona_id(14) not in {item["id"] for item in data}


@pytest.mark.tc("AUSR-02")
async def test_list_users_filter_role_content_editor_excludes_expired(
    client: AsyncClient, auth_headers
):
    pages = await _fetch_all_pages(
        client, await auth_headers("admin"), {"role": "content_editor", "limit": 100}
    )
    items = [item for page in pages for item in page["data"]]
    ids = {item["id"] for item in items}
    assert persona_id(2) in ids
    assert persona_id(16) not in ids
    assert all("content_editor" in item["roles"] for item in items)


@pytest.mark.tc("AUSR-02")
async def test_list_users_filter_role_admin_returns_only_admins(
    client: AsyncClient, auth_headers
):
    pages = await _fetch_all_pages(
        client, await auth_headers("admin"), {"role": "admin", "limit": 100}
    )
    items = [item for page in pages for item in page["data"]]
    ids = {item["id"] for item in items}
    assert persona_id(1) in ids
    assert all("admin" in item["roles"] for item in items)


def _flatten_unique_pages(pages: list[dict], max_size: int) -> list[dict]:
    assert all(len(page["data"]) <= max_size for page in pages)
    assert pages[-1]["pagination"] == {"next_cursor": None, "has_more": False}
    items = [item for page in pages for item in page["data"]]
    ids = [item["id"] for item in items]
    assert len(ids) == len(set(ids))
    return items


@pytest.mark.tc("AUSR-02")
async def test_list_users_combined_role_status_q_paginates_without_duplicates(
    client: AsyncClient, auth_headers
):
    pages = await _fetch_all_pages(
        client,
        await auth_headers("admin"),
        {"role": "user", "status": "active", "q": "an", "limit": 2},
    )
    items = _flatten_unique_pages(pages, max_size=2)
    ids = {item["id"] for item in items}
    assert persona_id(3) in ids
    # Chỉ tìm email/display_name (không tìm full_name của power@) và loại trừ user đã xoá mềm.
    assert {persona_id(1), persona_id(4), persona_id(14)}.isdisjoint(ids)
    assert all(item["status"] == "active" for item in items)
    assert all("user" in item["roles"] for item in items)


@pytest.mark.tc("AUSR-03")
@pytest.mark.parametrize(
    ("params", "field"),
    [({"role": "premium"}, "role"), ({"q": "a" * 101}, "q")],
    ids=["invalid_role", "q_too_long"],
)
async def test_list_users_invalid_q_or_role_returns_validation_error(
    client: AsyncClient, auth_headers, params: dict, field: str
):
    res = await client.get(USERS, params=params, headers=await auth_headers("admin"))
    error = _assert_error(res, 422, "validation_error")
    assert field in {detail["field"] for detail in error["details"]}


# --- Helpers cho thao tác ghi & audit (PATCH /users/{user_id}, ...) ---
class _ExpectedAudit(NamedTuple):
    actor_id: str
    action: str
    resource_id: str
    changes: dict[str, Any]
    request_id: str | None = None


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


async def _max_audit_id(db: AsyncSession) -> int:
    val = await db.scalar(select(func.coalesce(func.max(AuditLog.id), 0)))
    return int(val or 0)


async def _new_audit_logs(
    db: AsyncSession,
    after_id: int,
    *,
    resource_id: str | None = None,
    action: str | None = None,
) -> list[AuditLog]:
    stmt = (
        select(AuditLog)
        .where(AuditLog.id > after_id, AuditLog.resource_type == "user")
        .order_by(AuditLog.id.asc())
        .execution_options(populate_existing=True)
    )
    if resource_id is not None:
        stmt = stmt.where(AuditLog.resource_id == resource_id)
    if action is not None:
        stmt = stmt.where(AuditLog.action == action)
    return list(await db.scalars(stmt))


def _assert_audit_row(log: AuditLog, expected: _ExpectedAudit) -> None:
    actual = (log.actor_user_id, log.action, log.resource_type, log.resource_id, log.changes)
    target = (
        uuid.UUID(expected.actor_id),
        expected.action,
        "user",
        expected.resource_id,
        expected.changes,
    )
    assert actual == target
    if expected.request_id is not None:
        assert log.request_id == expected.request_id


async def _assert_single_audit(
    db: AsyncSession, after_id: int, expected: _ExpectedAudit
) -> AuditLog:
    logs = await _new_audit_logs(
        db, after_id, resource_id=expected.resource_id, action=expected.action
    )
    assert len(logs) == 1
    _assert_audit_row(logs[0], expected)
    return logs[0]


async def _assert_all_tokens_admin_revoked(
    db: AsyncSession, user_id: str, token_ids: Collection[uuid.UUID]
) -> None:
    revoked = await _revocations(db, token_ids)
    assert all(
        revoked_at is not None and reason == TokenRevokeReason.ADMIN_REVOKED
        for revoked_at, reason in revoked.values()
    )
    assert await _unrevoked_token_ids(db, user_id) == set()


def _assert_admin_out(res, expected_id: str, **expected_fields: Any) -> dict[str, Any]:
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == ADMIN_OUT_KEYS
    assert body["id"] == expected_id
    for key, value in expected_fields.items():
        assert body[key] == value
    return body


async def _user_state(db: AsyncSession, user_id: str) -> tuple[UserStatus, datetime | None]:
    row = (
        await db.execute(
            select(User.status, User.locked_until).where(User.id == uuid.UUID(user_id))
        )
    ).one()
    return row.status, row.locked_until


async def _unrevoked_token_ids(db: AsyncSession, user_id: str) -> set[uuid.UUID]:
    ids = await db.scalars(
        select(RefreshToken.id)
        .join(UserDevice, UserDevice.id == RefreshToken.device_id)
        .where(
            UserDevice.user_id == uuid.UUID(user_id), RefreshToken.revoked_at.is_(None)
        )
    )
    return set(ids)


async def _revocations(
    db: AsyncSession, token_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, tuple[datetime | None, TokenRevokeReason | None]]:
    rows = await db.execute(
        select(RefreshToken.id, RefreshToken.revoked_at, RefreshToken.revoke_reason).where(
            RefreshToken.id.in_(list(token_ids))
        )
    )
    return {row.id: (row.revoked_at, row.revoke_reason) for row in rows}


async def _token_id_by_raw(db: AsyncSession, raw: str) -> uuid.UUID | None:
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    return await db.scalar(
        select(RefreshToken.id).where(RefreshToken.token_hash == token_hash)
    )


async def _login(client: AsyncClient, email: str):
    return await client.post(
        LOGIN,
        json={"email": email, "password": SEED_PASSWORD, "device": {"platform": "web"}},
    )


async def _grant_role_permission(
    db: AsyncSession, role_code: str, resource: str, action: str
) -> None:
    role_id = await db.scalar(select(Role.id).where(Role.code == role_code))
    perm_id = await db.scalar(
        select(Permission.id).where(
            Permission.resource == resource, Permission.action == action
        )
    )
    assert role_id is not None and perm_id is not None
    db.add(RolePermission(role_id=role_id, permission_id=perm_id))
    await db.flush()


async def _assign_role(db: AsyncSession, user_id: str, role_code: str) -> None:
    role_id = await db.scalar(select(Role.id).where(Role.code == role_code))
    assert role_id is not None
    db.add(
        UserRole(
            user_id=uuid.UUID(user_id),
            role_id=role_id,
            granted_by=uuid.UUID(persona_id(1)),
        )
    )
    await db.flush()


# --- PATCH /users/{user_id} (AUSR-04..AUSR-08) ---
@pytest.mark.tc("AUSR-04")
async def test_patch_user_profile_updates_names_clears_full_name_and_records_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    newbie = persona_id(8)
    headers = {**(await auth_headers("admin")), "X-Request-ID": "req_ausr04"}
    max_id = await _max_audit_id(db)

    res_a = await client.patch(
        f"{USERS}/{newbie}",
        json={"display_name": "  Mai Mới  ", "full_name": "Đỗ Mai Mới"},
        headers=headers,
    )
    _assert_admin_out(res_a, newbie, display_name="Mai Mới", full_name="Đỗ Mai Mới", status="active")
    changes_a = {
        "before": {"display_name": "Mai", "full_name": "Đỗ Ngọc Mai"},
        "after": {"display_name": "Mai Mới", "full_name": "Đỗ Mai Mới"},
    }
    log_a = await _assert_single_audit(
        db, max_id, _ExpectedAudit(persona_id(1), "user.update", newbie, changes_a, "req_ausr04")
    )

    res_b = await client.patch(f"{USERS}/{newbie}", json={"full_name": None}, headers=headers)
    _assert_admin_out(res_b, newbie, display_name="Mai Mới", full_name=None)
    changes_b = {"before": {"full_name": "Đỗ Mai Mới"}, "after": {"full_name": None}}
    await _assert_single_audit(
        db, log_a.id, _ExpectedAudit(persona_id(1), "user.update", newbie, changes_b, "req_ausr04")
    )


@pytest.mark.tc("AUSR-04")
async def test_patch_user_profile_only_on_locked_user_succeeds_and_keeps_locked(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    locked = persona_id(12)
    headers = {**(await auth_headers("admin")), "X-Request-ID": "req_ausr04"}
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{locked}", json={"display_name": "Sơn Sửa"}, headers=headers
    )
    _assert_admin_out(res, locked, display_name="Sơn Sửa", status="locked")
    await _assert_single_audit(
        db,
        max_id,
        _ExpectedAudit(
            actor_id=persona_id(1),
            action="user.update",
            resource_id=locked,
            request_id="req_ausr04",
            changes={"before": {"display_name": "Sơn"}, "after": {"display_name": "Sơn Sửa"}},
        ),
    )


@pytest.mark.tc("AUSR-05")
async def test_patch_user_active_to_disabled_revokes_tokens_clears_cache_and_audits(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    demo = persona_id(3)
    demo_headers = await auth_headers("demo")
    perm_key = cache_key(uuid.UUID(demo))
    await perm_cache.set(perm_key, "[]")
    tokens_before = await _unrevoked_token_ids(db, demo)
    assert await _token_id_by_raw(db, DEMO_REFRESH) in tokens_before
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{demo}",
        json={"status": "disabled"},
        headers=await auth_headers("admin"),
    )
    _assert_admin_out(res, demo, status="disabled")
    assert await perm_cache.exists(perm_key) == 0
    await _assert_all_tokens_admin_revoked(db, demo, tokens_before)

    _assert_error(
        await client.post(REFRESH, json={"refresh_token": DEMO_REFRESH}), 401, "token_invalid"
    )
    _assert_error(await client.get(ME, headers=demo_headers), 401, "token_invalid")
    _assert_error(await _login(client, "demo@smartworkout.local"), 403, "account_disabled")
    await _assert_single_audit(
        db,
        max_id,
        _ExpectedAudit(
            actor_id=persona_id(1),
            action="user.update",
            resource_id=demo,
            changes={"before": {"status": "active"}, "after": {"status": "disabled"}},
        ),
    )


@pytest.mark.tc("AUSR-06")
@pytest.mark.usefixtures("perm_cache")
async def test_patch_user_disabled_to_active_updates_profile_allows_login_and_audits(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    disabled = persona_id(13)
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{disabled}",
        json={"status": "active", "display_name": "Tâm Mới"},
        headers=await auth_headers("admin"),
    )
    _assert_admin_out(
        res, disabled, status="active", display_name="Tâm Mới", locked_until=None
    )
    assert await _user_state(db, disabled) == (UserStatus.ACTIVE, None)

    login = await _login(client, "disabled@smartworkout.local")
    assert login.status_code == 200, login.text
    await _assert_single_audit(
        db,
        max_id,
        _ExpectedAudit(
            actor_id=persona_id(1),
            action="user.update",
            resource_id=disabled,
            changes={
                "before": {"status": "disabled", "display_name": "Tâm"},
                "after": {"status": "active", "display_name": "Tâm Mới"},
            },
        ),
    )


@pytest.mark.tc("AUSR-07")
@pytest.mark.usefixtures("perm_cache")
async def test_patch_user_disable_self_returns_conflict_and_records_no_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    admin = persona_id(1)
    assert (await _login(client, "admin@smartworkout.local")).status_code == 200
    tokens_before = await _unrevoked_token_ids(db, admin)
    assert tokens_before
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{admin}",
        json={"status": "disabled"},
        headers=await auth_headers("admin"),
    )
    _assert_error(res, 409, "conflict")
    assert (await _user_state(db, admin))[0] == UserStatus.ACTIVE
    assert await _unrevoked_token_ids(db, admin) == tokens_before
    assert await _new_audit_logs(db, max_id, resource_id=admin) == []


@pytest.mark.tc("AUSR-07")
async def test_patch_user_disable_last_active_admin_by_other_returns_conflict(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    admin = persona_id(1)
    await _grant_role_permission(db, "content_editor", "user", "update")
    await perm_cache.delete(cache_key(uuid.UUID(persona_id(2))))
    assert (await _login(client, "admin@smartworkout.local")).status_code == 200
    tokens_before = await _unrevoked_token_ids(db, admin)
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{admin}",
        json={"status": "disabled"},
        headers=await auth_headers("editor"),
    )
    _assert_error(res, 409, "conflict")
    assert (await _user_state(db, admin))[0] == UserStatus.ACTIVE
    assert await _unrevoked_token_ids(db, admin) == tokens_before
    assert await _new_audit_logs(db, max_id, resource_id=admin) == []


@pytest.mark.tc("AUSR-07")
async def test_patch_user_disable_other_admin_succeeds_then_last_active_admin_blocked(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    admin, newbie = persona_id(1), persona_id(8)
    await _grant_role_permission(db, "content_editor", "user", "update")
    await perm_cache.delete(cache_key(uuid.UUID(persona_id(2))))
    await _assign_role(db, newbie, "admin")
    assert (await _login(client, "admin@smartworkout.local")).status_code == 200
    tokens_before = await _unrevoked_token_ids(db, admin)
    max_id = await _max_audit_id(db)

    res_newbie = await client.patch(
        f"{USERS}/{newbie}",
        json={"status": "disabled"},
        headers=await auth_headers("admin"),
    )
    _assert_admin_out(res_newbie, newbie, status="disabled")
    assert len(await _new_audit_logs(db, max_id, resource_id=newbie, action="user.update")) == 1

    # newbie@ đã disabled nên không còn tính là admin hoạt động thay thế cho admin@.
    res_admin = await client.patch(
        f"{USERS}/{admin}",
        json={"status": "disabled"},
        headers=await auth_headers("editor"),
    )
    _assert_error(res_admin, 409, "conflict")
    assert (await _user_state(db, admin))[0] == UserStatus.ACTIVE
    assert await _unrevoked_token_ids(db, admin) == tokens_before
    assert await _new_audit_logs(db, max_id, resource_id=admin) == []


@pytest.mark.tc("AUSR-08")
@pytest.mark.parametrize(
    "case",
    [(12, "active"), (12, "disabled"), (11, "active"), (11, "disabled")],
    ids=["locked_to_active", "locked_to_disabled", "pending_to_active", "pending_to_disabled"],
)
@pytest.mark.usefixtures("perm_cache")
async def test_patch_user_status_on_locked_or_pending_returns_conflict_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[int, str]
):
    nn, target_status = case
    user_id = persona_id(nn)
    state_before = await _user_state(db, user_id)
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{user_id}",
        json={"status": target_status},
        headers=await auth_headers("admin"),
    )
    _assert_error(res, 409, "conflict")
    assert await _user_state(db, user_id) == state_before
    assert await _new_audit_logs(db, max_id, resource_id=user_id) == []


@pytest.mark.tc("AUSR-08")
@pytest.mark.parametrize(
    "user_id", [persona_id(14), str(uuid.uuid4())], ids=["soft_deleted", "random_uuid"]
)
async def test_patch_user_deleted_or_unknown_returns_not_found_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers, user_id: str
):
    max_id = await _max_audit_id(db)
    res = await client.patch(
        f"{USERS}/{user_id}",
        json={"display_name": "X"},
        headers=await auth_headers("admin"),
    )
    _assert_error(res, 404, "user_not_found")
    assert await _new_audit_logs(db, max_id, resource_id=user_id) == []


@pytest.mark.tc("AUSR-08")
@pytest.mark.parametrize(
    "case",
    [
        ({}, None),
        ({"display_name": "   "}, "display_name"),
        ({"display_name": None}, "display_name"),
        ({"display_name": "a" * 51}, "display_name"),
        ({"status": "locked"}, "status"),
        ({"status": None}, "status"),
        ({"email": "x@y.z"}, "email"),
    ],
    ids=[
        "empty_body",
        "blank_display_name",
        "null_display_name",
        "display_name_too_long",
        "status_locked",
        "status_null",
        "extra_email",
    ],
)
async def test_patch_user_invalid_body_returns_validation_error_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[dict, str | None]
):
    body, expected_field = case
    demo = persona_id(3)
    max_id = await _max_audit_id(db)

    res = await client.patch(
        f"{USERS}/{demo}", json=body, headers=await auth_headers("admin")
    )
    error = _assert_error(res, 422, "validation_error")
    if expected_field is not None:
        assert expected_field in {detail["field"] for detail in error["details"]}
    assert await _new_audit_logs(db, max_id, resource_id=demo) == []


async def test_patch_user_without_token_returns_token_invalid(
    client: AsyncClient, db: AsyncSession
):
    demo = persona_id(3)
    max_id = await _max_audit_id(db)
    res = await client.patch(f"{USERS}/{demo}", json={"display_name": "X"})
    _assert_error(res, 401, "token_invalid")
    assert res.headers["WWW-Authenticate"] == "Bearer"
    assert await _new_audit_logs(db, max_id, resource_id=demo) == []


@pytest.mark.parametrize("persona", ["demo", "editor", "trainer"])
@pytest.mark.usefixtures("perm_cache")
async def test_patch_user_without_permission_returns_permission_denied(
    client: AsyncClient, db: AsyncSession, auth_headers, persona: str
):
    demo = persona_id(3)
    max_id = await _max_audit_id(db)
    res = await client.patch(
        f"{USERS}/{demo}",
        json={"display_name": "X"},
        headers=await auth_headers(persona),
    )
    _assert_error(res, 403, "permission_denied")
    assert await _new_audit_logs(db, max_id, resource_id=demo) == []


# --- DELETE /users/{user_id} (AUSR-09, AUSR-10) ---
async def _user_deleted_at(db: AsyncSession, user_id: str) -> datetime | None:
    return await db.scalar(
        select(User.deleted_at)
        .where(User.id == uuid.UUID(user_id))
        .execution_options(populate_existing=True)
    )


async def _assert_deleted_user_cannot_access(
    client: AsyncClient,
    admin_headers: dict[str, str],
    demo_headers: dict[str, str],
    demo_id: str,
) -> None:
    _assert_error(
        await client.get(f"{USERS}/{demo_id}", headers=admin_headers),
        404,
        "user_not_found",
    )
    pages = await _fetch_all_pages(client, admin_headers, {"limit": 100})
    listed_ids = {item["id"] for page in pages for item in page["data"]}
    assert demo_id not in listed_ids
    _assert_error(await client.get(ME, headers=demo_headers), 401, "token_invalid")
    _assert_error(
        await client.post(REFRESH, json={"refresh_token": DEMO_REFRESH}),
        401,
        "token_invalid",
    )
    _assert_error(
        await _login(client, "demo@smartworkout.local"), 401, "invalid_credentials"
    )


@pytest.mark.tc("AUSR-09")
async def test_delete_user_soft_deletes_revokes_tokens_clears_cache_and_audits(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    demo = persona_id(3)
    admin_headers = await auth_headers("admin")
    demo_headers = await auth_headers("demo")
    perm_key = cache_key(uuid.UUID(demo))
    await perm_cache.set(perm_key, "[]")
    tokens_before = await _unrevoked_token_ids(db, demo)
    assert await _token_id_by_raw(db, DEMO_REFRESH) in tokens_before
    max_id = await _max_audit_id(db)

    res = await client.delete(
        f"{USERS}/{demo}", headers={**admin_headers, "X-Request-ID": "req_ausr09"}
    )
    assert res.status_code == 204, res.text
    assert res.content == b""
    assert await _user_deleted_at(db, demo) is not None
    assert await perm_cache.exists(perm_key) == 0
    await _assert_all_tokens_admin_revoked(db, demo, tokens_before)
    await _assert_deleted_user_cannot_access(client, admin_headers, demo_headers, demo)
    await _assert_single_audit(
        db,
        max_id,
        _ExpectedAudit(
            actor_id=persona_id(1),
            action="user.delete",
            resource_id=demo,
            request_id="req_ausr09",
            changes={
                "before": {"status": "active", "is_deleted": False},
                "after": {"status": "active", "is_deleted": True},
            },
        ),
    )


@pytest.mark.tc("AUSR-10")
@pytest.mark.usefixtures("perm_cache")
async def test_delete_user_self_returns_conflict_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    admin = persona_id(1)
    max_id = await _max_audit_id(db)

    res = await client.delete(f"{USERS}/{admin}", headers=await auth_headers("admin"))
    _assert_error(res, 409, "conflict")
    assert await _user_deleted_at(db, admin) is None
    assert await _new_audit_logs(db, max_id, resource_id=admin) == []


@pytest.mark.tc("AUSR-10")
async def test_delete_user_last_active_admin_by_other_returns_conflict_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    admin = persona_id(1)
    await _grant_role_permission(db, "content_editor", "user", "delete")
    await perm_cache.delete(cache_key(uuid.UUID(persona_id(2))))
    max_id = await _max_audit_id(db)

    res = await client.delete(f"{USERS}/{admin}", headers=await auth_headers("editor"))
    _assert_error(res, 409, "conflict")
    assert await _user_deleted_at(db, admin) is None
    assert await _new_audit_logs(db, max_id, resource_id=admin) == []


@pytest.mark.tc("AUSR-10")
@pytest.mark.parametrize(
    "user_id", [persona_id(14), str(uuid.uuid4())], ids=["soft_deleted", "random_uuid"]
)
async def test_delete_user_deleted_or_unknown_returns_not_found_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers, user_id: str
):
    max_id = await _max_audit_id(db)
    res = await client.delete(f"{USERS}/{user_id}", headers=await auth_headers("admin"))
    _assert_error(res, 404, "user_not_found")
    assert await _new_audit_logs(db, max_id, resource_id=user_id) == []


@pytest.mark.tc("AUSR-10")
async def test_delete_user_invalid_uuid_returns_validation_error_without_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    max_id = await _max_audit_id(db)
    res = await client.delete(f"{USERS}/not-a-uuid", headers=await auth_headers("admin"))
    error = _assert_error(res, 422, "validation_error")
    assert "user_id" in {detail["field"] for detail in error["details"]}
    assert await _new_audit_logs(db, max_id, action="user.delete") == []


async def test_delete_user_without_token_returns_token_invalid(
    client: AsyncClient, db: AsyncSession
):
    demo = persona_id(3)
    max_id = await _max_audit_id(db)
    res = await client.delete(f"{USERS}/{demo}")
    _assert_error(res, 401, "token_invalid")
    assert res.headers["WWW-Authenticate"] == "Bearer"
    assert await _user_deleted_at(db, demo) is None
    assert await _new_audit_logs(db, max_id, resource_id=demo) == []


@pytest.mark.parametrize("persona", ["demo", "editor", "trainer"])
@pytest.mark.usefixtures("perm_cache")
async def test_delete_user_without_permission_returns_permission_denied(
    client: AsyncClient, db: AsyncSession, auth_headers, persona: str
):
    demo = persona_id(3)
    max_id = await _max_audit_id(db)
    res = await client.delete(f"{USERS}/{demo}", headers=await auth_headers(persona))
    _assert_error(res, 403, "permission_denied")
    assert await _user_deleted_at(db, demo) is None
    assert await _new_audit_logs(db, max_id, resource_id=demo) == []


# --- GET/DELETE /users/{user_id}/devices (AUSR-11..AUSR-14) ---
class _DeviceSnapshot(NamedTuple):
    id: uuid.UUID
    revoked_at: datetime | None
    push_token: str | None
    push_token_updated_at: datetime | None


async def _device_by_name(
    db: AsyncSession, user_id: str, device_name: str
) -> _DeviceSnapshot:
    row = (
        await db.execute(
            select(
                UserDevice.id,
                UserDevice.revoked_at,
                UserDevice.push_token,
                UserDevice.push_token_updated_at,
            )
            .where(
                UserDevice.user_id == uuid.UUID(user_id),
                UserDevice.device_name == device_name,
            )
            .execution_options(populate_existing=True)
        )
    ).one()
    return _DeviceSnapshot(
        id=row.id,
        revoked_at=row.revoked_at,
        push_token=row.push_token,
        push_token_updated_at=row.push_token_updated_at,
    )


def _assert_page_devices(body: dict[str, Any]) -> list[dict[str, Any]]:
    assert set(body) == {"data", "pagination"}
    assert set(body["pagination"]) == {"next_cursor", "has_more"}
    data = body["data"]
    assert all(set(item) == DEVICE_OUT_KEYS for item in data)
    return data


async def _get_devices_page(
    client: AsyncClient,
    user_id: str,
    headers: dict[str, str],
    params: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    res = await client.get(f"{USERS}/{user_id}/devices", params=params, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    return _assert_page_devices(body), body["pagination"]


def _assert_devices_sorted_desc(items: list[dict[str, Any]]) -> None:
    sort_keys = [
        (datetime.fromisoformat(item["last_seen_at"]), uuid.UUID(item["id"]))
        for item in items
    ]
    assert sort_keys == sorted(sort_keys, reverse=True)


@pytest.mark.tc("AUSR-11")
async def test_list_user_devices_paginates_descending_with_revoked_and_hides_push_token(
    client: AsyncClient, auth_headers
):
    power = persona_id(4)
    headers = await auth_headers("admin")

    page1, pag1 = await _get_devices_page(client, power, headers, {"limit": 2})
    assert [item["device_name"] for item in page1] == ["iPhone 15 Pro", "Safari trên macOS"]
    assert pag1["has_more"] is True
    cursor = pag1["next_cursor"]
    assert isinstance(cursor, str)
    assert cursor

    page2, pag2 = await _get_devices_page(
        client, power, headers, {"limit": 2, "cursor": cursor}
    )
    assert [item["device_name"] for item in page2] == ["Galaxy S21 (máy cũ)"]
    assert page2[0]["revoked_at"] is not None
    assert pag2 == {"next_cursor": None, "has_more": False}
    _assert_devices_sorted_desc(page1 + page2)


@pytest.mark.tc("AUSR-11")
async def test_list_user_devices_empty_returns_empty_page(
    client: AsyncClient, auth_headers
):
    newbie = persona_id(8)
    res = await client.get(f"{USERS}/{newbie}/devices", headers=await auth_headers("admin"))
    assert res.status_code == 200, res.text
    body = res.json()
    assert _assert_page_devices(body) == []
    assert body["pagination"] == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-12")
@pytest.mark.parametrize(
    "user_id", [persona_id(14), str(uuid.uuid4())], ids=["soft_deleted", "random_uuid"]
)
async def test_list_user_devices_deleted_or_unknown_returns_not_found(
    client: AsyncClient, auth_headers, user_id: str
):
    res = await client.get(f"{USERS}/{user_id}/devices", headers=await auth_headers("admin"))
    _assert_error(res, 404, "user_not_found")


@pytest.mark.tc("AUSR-12")
@pytest.mark.parametrize(
    "case",
    [
        ("abc", {}, "user_id"),
        (persona_id(4), {"limit": 0}, "limit"),
        (persona_id(4), {"limit": 101}, "limit"),
        (persona_id(4), {"cursor": "!!!bad"}, "cursor"),
    ],
    ids=["invalid_user_id", "limit_zero", "limit_over_max", "invalid_cursor"],
)
async def test_list_user_devices_invalid_params_returns_validation_error(
    client: AsyncClient, auth_headers, case: tuple[str, dict[str, Any], str]
):
    user_id, params, expected_field = case
    res = await client.get(
        f"{USERS}/{user_id}/devices", params=params, headers=await auth_headers("admin")
    )
    error = _assert_error(res, 422, "validation_error")
    assert expected_field in {detail["field"] for detail in error["details"]}


async def test_list_user_devices_without_token_returns_token_invalid(client: AsyncClient):
    res = await client.get(f"{USERS}/{persona_id(4)}/devices")
    _assert_error(res, 401, "token_invalid")
    assert res.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize("persona", ["demo", "editor", "trainer"])
@pytest.mark.usefixtures("perm_cache")
async def test_list_user_devices_without_permission_returns_permission_denied(
    client: AsyncClient, auth_headers, persona: str
):
    res = await client.get(
        f"{USERS}/{persona_id(4)}/devices", headers=await auth_headers(persona)
    )
    _assert_error(res, 403, "permission_denied")


async def _assert_iphone_revoked_and_safari_active(
    client: AsyncClient, db: AsyncSession, power: str, ios_token_id: uuid.UUID
) -> None:
    refreshed_iphone = await _device_by_name(db, power, "iPhone 15 Pro")
    assert refreshed_iphone.revoked_at is not None
    assert refreshed_iphone.push_token is None
    assert refreshed_iphone.push_token_updated_at is None

    revoked_at, reason = (await _revocations(db, [ios_token_id]))[ios_token_id]
    assert revoked_at is not None
    assert reason == TokenRevokeReason.DEVICE_REVOKED
    _assert_error(
        await client.post(REFRESH, json={"refresh_token": POWER_IOS_REFRESH}),
        401,
        "token_invalid",
    )

    safari = await _device_by_name(db, power, "Safari trên macOS")
    assert safari.revoked_at is None
    web_refresh = await client.post(REFRESH, json={"refresh_token": POWER_WEB_REFRESH})
    assert web_refresh.status_code == 200, web_refresh.text


@pytest.mark.tc("AUSR-13")
async def test_revoke_user_device_revokes_device_and_tokens_keeps_others_and_audits(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    power = persona_id(4)
    iphone = await _device_by_name(db, power, "iPhone 15 Pro")
    ios_token_id = await _token_id_by_raw(db, POWER_IOS_REFRESH)
    assert ios_token_id is not None
    max_id = await _max_audit_id(db)
    headers = {**(await auth_headers("admin")), "X-Request-ID": "req_ausr13"}

    res = await client.delete(f"{USERS}/{power}/devices/{iphone.id}", headers=headers)
    assert res.status_code == 204, res.text
    assert res.content == b""

    await _assert_iphone_revoked_and_safari_active(client, db, power, ios_token_id)

    expected_changes = {
        "device_id": str(iphone.id),
        "platform": "ios",
        "device_name": "iPhone 15 Pro",
        "before": {"is_revoked": False},
        "after": {"is_revoked": True},
    }
    log = await _assert_single_audit(
        db,
        max_id,
        _ExpectedAudit(persona_id(1), "user.device_revoke", power, expected_changes, "req_ausr13"),
    )
    assert "push_token" not in log.changes
    assert "refresh_token" not in log.changes


@pytest.mark.tc("AUSR-14")
@pytest.mark.parametrize(
    "user_id", [persona_id(14), str(uuid.uuid4())], ids=["soft_deleted", "random_uuid"]
)
async def test_revoke_user_device_deleted_or_unknown_user_returns_not_found(
    client: AsyncClient, db: AsyncSession, auth_headers, user_id: str
):
    max_id = await _max_audit_id(db)
    res = await client.delete(
        f"{USERS}/{user_id}/devices/{uuid.uuid4()}", headers=await auth_headers("admin")
    )
    _assert_error(res, 404, "user_not_found")
    assert await _new_audit_logs(db, max_id, action="user.device_revoke") == []


@pytest.mark.tc("AUSR-14")
async def test_revoke_user_device_unknown_or_other_users_device_returns_not_found(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    demo, power = persona_id(3), persona_id(4)
    iphone = await _device_by_name(db, power, "iPhone 15 Pro")
    headers = await auth_headers("admin")
    max_id = await _max_audit_id(db)

    res_random = await client.delete(f"{USERS}/{demo}/devices/{uuid.uuid4()}", headers=headers)
    _assert_error(res_random, 404, "not_found")

    res_other = await client.delete(f"{USERS}/{demo}/devices/{iphone.id}", headers=headers)
    _assert_error(res_other, 404, "not_found")
    assert (await _device_by_name(db, power, "iPhone 15 Pro")).revoked_at is None
    assert await _new_audit_logs(db, max_id, action="user.device_revoke") == []


@pytest.mark.tc("AUSR-14")
async def test_revoke_user_device_already_revoked_returns_conflict_without_changes(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    power = persona_id(4)
    galaxy = await _device_by_name(db, power, "Galaxy S21 (máy cũ)")
    revoked_before = galaxy.revoked_at
    assert revoked_before is not None
    max_id = await _max_audit_id(db)

    res = await client.delete(
        f"{USERS}/{power}/devices/{galaxy.id}", headers=await auth_headers("admin")
    )
    _assert_error(res, 409, "conflict")
    assert (await _device_by_name(db, power, "Galaxy S21 (máy cũ)")).revoked_at == revoked_before
    assert await _new_audit_logs(db, max_id, action="user.device_revoke") == []


@pytest.mark.tc("AUSR-14")
async def test_revoke_user_device_invalid_device_id_returns_validation_error(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    power = persona_id(4)
    max_id = await _max_audit_id(db)
    res = await client.delete(
        f"{USERS}/{power}/devices/not-a-uuid", headers=await auth_headers("admin")
    )
    error = _assert_error(res, 422, "validation_error")
    assert "device_id" in {detail["field"] for detail in error["details"]}
    assert await _new_audit_logs(db, max_id, action="user.device_revoke") == []


async def test_revoke_user_device_without_token_returns_token_invalid(
    client: AsyncClient, db: AsyncSession
):
    power = persona_id(4)
    iphone = await _device_by_name(db, power, "iPhone 15 Pro")
    max_id = await _max_audit_id(db)

    res = await client.delete(f"{USERS}/{power}/devices/{iphone.id}")
    _assert_error(res, 401, "token_invalid")
    assert res.headers["WWW-Authenticate"] == "Bearer"
    assert (await _device_by_name(db, power, "iPhone 15 Pro")).revoked_at is None
    assert await _new_audit_logs(db, max_id, action="user.device_revoke") == []


@pytest.mark.parametrize("persona", ["demo", "editor", "trainer"])
@pytest.mark.usefixtures("perm_cache")
async def test_revoke_user_device_without_permission_returns_permission_denied(
    client: AsyncClient, db: AsyncSession, auth_headers, persona: str
):
    power = persona_id(4)
    iphone = await _device_by_name(db, power, "iPhone 15 Pro")
    max_id = await _max_audit_id(db)

    res = await client.delete(
        f"{USERS}/{power}/devices/{iphone.id}", headers=await auth_headers(persona)
    )
    _assert_error(res, 403, "permission_denied")
    assert (await _device_by_name(db, power, "iPhone 15 Pro")).revoked_at is None
    assert await _new_audit_logs(db, max_id, action="user.device_revoke") == []


# --- GET /users/{user_id}/login-attempts (AUSR-15, AUSR-16) ---
def _assert_page_login_attempts(body: dict[str, Any]) -> list[dict[str, Any]]:
    assert set(body) == {"data", "pagination"}
    assert set(body["pagination"]) == {"next_cursor", "has_more"}
    data = body["data"]
    for item in data:
        assert set(item) == LOGIN_ATTEMPT_OUT_KEYS
        assert type(item["id"]) is int
        assert isinstance(item["is_succeeded"], bool)
        assert isinstance(item["attempted_at"], str) and item["attempted_at"].endswith("Z")
    return data


async def _get_login_attempts_page(
    client: AsyncClient,
    user_id: str,
    headers: dict[str, str],
    params: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    res = await client.get(
        f"{USERS}/{user_id}/login-attempts", params=params, headers=headers
    )
    assert res.status_code == 200, res.text
    body = res.json()
    return _assert_page_login_attempts(body), body["pagination"]


def _assert_attempts_sorted_desc(items: list[dict[str, Any]]) -> None:
    sort_keys = [
        (datetime.fromisoformat(item["attempted_at"]), item["id"]) for item in items
    ]
    assert sort_keys == sorted(sort_keys, reverse=True)


async def _insert_login_attempt(
    db: AsyncSession, user_id: str, attempted_at: datetime, ip_address: str
) -> LoginAttempt:
    row = LoginAttempt(
        user_id=uuid.UUID(user_id),
        email_attempted="newbie@smartworkout.local",
        ip_address=ip_address,
        user_agent="SmartWorkout/1.0 (ios)",
        succeeded=True,
        failure_reason=None,
        attempted_at=attempted_at,
    )
    db.add(row)
    await db.flush()
    return row


@pytest.mark.tc("AUSR-15")
async def test_list_login_attempts_paginates_all_pages_descending(
    client: AsyncClient, auth_headers
):
    power = persona_id(4)
    headers = await auth_headers("admin")
    page_sizes: list[int] = []
    all_items: list[dict[str, Any]] = []
    params: dict[str, Any] = {"limit": 5}

    for _ in range(MAX_PAGES):
        items, pagination = await _get_login_attempts_page(client, power, headers, params)
        page_sizes.append(len(items))
        all_items.extend(items)
        if not pagination["has_more"]:
            assert pagination == {"next_cursor": None, "has_more": False}
            break
        cursor = pagination["next_cursor"]
        assert isinstance(cursor, str) and cursor
        params = {"limit": 5, "cursor": cursor}
    else:
        raise AssertionError(f"Phân trang không kết thúc sau {MAX_PAGES} trang")

    assert page_sizes == [5, 5, 4]
    ids = [item["id"] for item in all_items]
    assert len(ids) == 14
    assert len(set(ids)) == 14
    _assert_attempts_sorted_desc(all_items)


@pytest.mark.tc("AUSR-15")
async def test_list_login_attempts_locked_user_shows_failures_and_account_locked(
    client: AsyncClient, auth_headers
):
    locked = persona_id(12)
    items, pagination = await _get_login_attempts_page(
        client, locked, await auth_headers("admin")
    )
    assert len(items) == 6
    assert pagination == {"next_cursor": None, "has_more": False}
    assert all(item["is_succeeded"] is False for item in items)
    assert items[0]["failure_reason"] == "account_locked"
    assert items[0]["ip_address"] == "14.161.20.30"
    _assert_attempts_sorted_desc(items)


@pytest.mark.tc("AUSR-15")
async def test_list_login_attempts_empty_returns_empty_page(
    client: AsyncClient, auth_headers
):
    newbie = persona_id(8)
    items, pagination = await _get_login_attempts_page(
        client, newbie, await auth_headers("admin")
    )
    assert items == []
    assert pagination == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-15")
async def test_list_login_attempts_same_timestamp_tie_breaks_by_id_desc(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    newbie = persona_id(8)
    headers = await auth_headers("admin")
    same_ts = datetime(2026, 11, 1, 12, 0, 0, tzinfo=timezone.utc)
    first = await _insert_login_attempt(db, newbie, same_ts, "10.0.0.11")
    second = await _insert_login_attempt(db, newbie, same_ts, "10.0.0.12")
    assert second.id > first.id

    page1, pag1 = await _get_login_attempts_page(client, newbie, headers, {"limit": 1})
    assert [item["id"] for item in page1] == [second.id]
    assert pag1["has_more"] is True
    assert isinstance(pag1["next_cursor"], str) and pag1["next_cursor"]

    page2, pag2 = await _get_login_attempts_page(
        client, newbie, headers, {"limit": 1, "cursor": pag1["next_cursor"]}
    )
    assert [item["id"] for item in page2] == [first.id]
    assert pag2 == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-16")
@pytest.mark.parametrize(
    "user_id", [persona_id(14), str(uuid.uuid4())], ids=["soft_deleted", "random_uuid"]
)
async def test_list_login_attempts_deleted_or_unknown_returns_not_found(
    client: AsyncClient, auth_headers, user_id: str
):
    res = await client.get(
        f"{USERS}/{user_id}/login-attempts", headers=await auth_headers("admin")
    )
    _assert_error(res, 404, "user_not_found")


@pytest.mark.tc("AUSR-16")
@pytest.mark.parametrize(
    "case",
    [
        ("abc", {}, "user_id"),
        (persona_id(4), {"limit": 0}, "limit"),
        (persona_id(4), {"limit": 101}, "limit"),
        (persona_id(4), {"cursor": "!!!bad"}, "cursor"),
        (
            persona_id(4),
            {"cursor": encode_cursor({"attempted_at": "2026-01-01T00:00:00Z", "id": "abc"})},
            "cursor",
        ),
    ],
    ids=[
        "invalid_user_id",
        "limit_zero",
        "limit_over_max",
        "malformed_cursor",
        "non_int_cursor_id",
    ],
)
async def test_list_login_attempts_invalid_params_returns_validation_error(
    client: AsyncClient, auth_headers, case: tuple[str, dict[str, Any], str]
):
    user_id, params, expected_field = case
    res = await client.get(
        f"{USERS}/{user_id}/login-attempts",
        params=params,
        headers=await auth_headers("admin"),
    )
    error = _assert_error(res, 422, "validation_error")
    assert expected_field in {detail["field"] for detail in error["details"]}
    if expected_field == "cursor":
        assert any(
            detail["field"] == "cursor" and detail["code"] == "invalid_cursor"
            for detail in error["details"]
        )


async def test_list_login_attempts_without_token_returns_token_invalid(
    client: AsyncClient,
):
    res = await client.get(f"{USERS}/{persona_id(4)}/login-attempts")
    _assert_error(res, 401, "token_invalid")
    assert res.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize("persona", ["demo", "editor", "trainer"])
@pytest.mark.usefixtures("perm_cache")
async def test_list_login_attempts_without_permission_returns_permission_denied(
    client: AsyncClient, auth_headers, persona: str
):
    res = await client.get(
        f"{USERS}/{persona_id(4)}/login-attempts", headers=await auth_headers(persona)
    )
    _assert_error(res, 403, "permission_denied")


# --- Xuyên endpoint (AUSR-17..AUSR-20) ---
AUDIT_LOGS = "/api/v1/audit-logs"


class _UserDbSnapshot(NamedTuple):
    status: UserStatus
    locked_until: datetime | None
    deleted_at: datetime | None
    display_name: str
    pixel_revoked_at: datetime | None


async def _demo_db_snapshot(db: AsyncSession, demo: str) -> _UserDbSnapshot:
    status, locked_until = await _user_state(db, demo)
    deleted_at = await _user_deleted_at(db, demo)
    display_name = await db.scalar(
        select(UserProfile.display_name)
        .where(UserProfile.user_id == uuid.UUID(demo))
        .execution_options(populate_existing=True)
    )
    assert display_name is not None
    pixel = await _device_by_name(db, demo, "Pixel 8 của An")
    return _UserDbSnapshot(
        status=status,
        locked_until=locked_until,
        deleted_at=deleted_at,
        display_name=display_name,
        pixel_revoked_at=pixel.revoked_at,
    )


def _new_endpoint_calls(
    demo: str, pixel_id: uuid.UUID
) -> list[tuple[str, str, dict[str, Any] | None]]:
    return [
        ("PATCH", f"{USERS}/{demo}", {"display_name": "X"}),
        ("DELETE", f"{USERS}/{demo}", None),
        ("GET", f"{USERS}/{demo}/devices", None),
        ("DELETE", f"{USERS}/{demo}/devices/{pixel_id}", None),
        ("GET", f"{USERS}/{demo}/login-attempts", None),
    ]


@pytest.mark.tc("AUSR-17")
async def test_all_new_endpoints_without_token_return_401_without_side_effects(
    client: AsyncClient, db: AsyncSession
):
    demo = persona_id(3)
    pixel = await _device_by_name(db, demo, "Pixel 8 của An")
    assert pixel.revoked_at is None
    snapshot_before = await _demo_db_snapshot(db, demo)
    max_id = await _max_audit_id(db)

    for method, url, payload in _new_endpoint_calls(demo, pixel.id):
        res = await client.request(method, url, json=payload)
        _assert_error(res, 401, "token_invalid")
        assert res.headers["WWW-Authenticate"] == "Bearer"

    assert await _demo_db_snapshot(db, demo) == snapshot_before
    assert await _new_audit_logs(db, max_id) == []


@pytest.mark.tc("AUSR-18")
@pytest.mark.parametrize("persona", ["demo", "editor", "trainer"])
@pytest.mark.usefixtures("perm_cache")
async def test_all_new_endpoints_without_permission_return_403_without_side_effects(
    client: AsyncClient, db: AsyncSession, auth_headers, persona: str
):
    demo = persona_id(3)
    pixel = await _device_by_name(db, demo, "Pixel 8 của An")
    assert pixel.revoked_at is None
    snapshot_before = await _demo_db_snapshot(db, demo)
    max_id = await _max_audit_id(db)
    headers = await auth_headers(persona)

    for method, url, payload in _new_endpoint_calls(demo, pixel.id):
        res = await client.request(method, url, json=payload, headers=headers)
        _assert_error(res, 403, "permission_denied")

    assert await _demo_db_snapshot(db, demo) == snapshot_before
    assert await _new_audit_logs(db, max_id) == []


@pytest.mark.tc("AUSR-19")
async def test_permission_check_user_read_allows_gets_and_denies_writes(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    demo = persona_id(3)
    await _grant_role_permission(db, "content_editor", "user", "read")
    await perm_cache.delete(cache_key(uuid.UUID(persona_id(2))))
    headers = await auth_headers("editor")
    snapshot_before = await _demo_db_snapshot(db, demo)
    max_id = await _max_audit_id(db)

    res_list = await client.get(USERS, params={"limit": 5}, headers=headers)
    assert res_list.status_code == 200, res_list.text
    _assert_page_admin_out(res_list.json())
    await _get_devices_page(client, demo, headers)
    await _get_login_attempts_page(client, demo, headers)

    _assert_error(
        await client.patch(f"{USERS}/{demo}", json={"display_name": "X"}, headers=headers),
        403,
        "permission_denied",
    )
    _assert_error(
        await client.delete(f"{USERS}/{demo}", headers=headers), 403, "permission_denied"
    )
    assert await _demo_db_snapshot(db, demo) == snapshot_before
    assert await _new_audit_logs(db, max_id) == []


@pytest.mark.tc("AUSR-19")
async def test_permission_check_user_update_allows_patch_and_device_revoke_denies_delete(
    client: AsyncClient, db: AsyncSession, auth_headers, perm_cache: Redis
):
    demo = persona_id(3)
    pixel = await _device_by_name(db, demo, "Pixel 8 của An")
    assert pixel.revoked_at is None
    await _grant_role_permission(db, "content_editor", "user", "update")
    await perm_cache.delete(cache_key(uuid.UUID(persona_id(2))))
    headers = await auth_headers("editor")

    res_patch = await client.patch(
        f"{USERS}/{demo}", json={"display_name": "An Edit"}, headers=headers
    )
    _assert_admin_out(res_patch, demo, display_name="An Edit")

    res_revoke = await client.delete(f"{USERS}/{demo}/devices/{pixel.id}", headers=headers)
    assert res_revoke.status_code == 204, res_revoke.text
    assert res_revoke.content == b""
    assert (await _device_by_name(db, demo, "Pixel 8 của An")).revoked_at is not None

    res_delete = await client.delete(f"{USERS}/{demo}", headers=headers)
    _assert_error(res_delete, 403, "permission_denied")
    assert await _user_deleted_at(db, demo) is None


async def _fetch_audit_logs_by_req_id(
    client: AsyncClient,
    headers: dict[str, str],
    params: dict[str, str],
    request_ids: Collection[str],
) -> dict[str, dict[str, Any]]:
    res = await client.get(AUDIT_LOGS, params=params, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == {"data", "pagination"}
    wanted = set(request_ids)
    matched = {item["request_id"]: item for item in body["data"] if item["request_id"] in wanted}
    assert set(matched) == wanted, body["data"]
    return matched


async def _run_e2e_mutations(
    client: AsyncClient, headers: dict[str, str], iphone_id: uuid.UUID
) -> tuple[str, str, str]:
    newbie, power = persona_id(8), persona_id(4)
    req_patch = f"req_ausr20_patch_{uuid.uuid4().hex[:8]}"
    req_revoke = f"req_ausr20_revoke_{uuid.uuid4().hex[:8]}"
    req_delete = f"req_ausr20_delete_{uuid.uuid4().hex[:8]}"

    res_patch = await client.patch(
        f"{USERS}/{newbie}",
        json={"display_name": "Mai E2E"},
        headers={**headers, "X-Request-ID": req_patch},
    )
    _assert_admin_out(res_patch, newbie, display_name="Mai E2E")
    assert res_patch.headers["X-Request-ID"] == req_patch

    res_revoke = await client.delete(
        f"{USERS}/{power}/devices/{iphone_id}",
        headers={**headers, "X-Request-ID": req_revoke},
    )
    assert res_revoke.status_code == 204 and res_revoke.content == b""
    assert res_revoke.headers["X-Request-ID"] == req_revoke

    res_delete = await client.delete(
        f"{USERS}/{newbie}", headers={**headers, "X-Request-ID": req_delete}
    )
    assert res_delete.status_code == 204 and res_delete.content == b""
    assert res_delete.headers["X-Request-ID"] == req_delete
    return req_patch, req_revoke, req_delete


@pytest.mark.tc("AUSR-20")
@pytest.mark.usefixtures("perm_cache")
async def test_admin_mutations_e2e_visible_in_audit_logs_api(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    admin_id, newbie, power = persona_id(1), persona_id(8), persona_id(4)
    iphone = await _device_by_name(db, power, "iPhone 15 Pro")
    headers = await auth_headers("admin")
    req_patch, req_revoke, req_delete = await _run_e2e_mutations(client, headers, iphone.id)

    newbie_logs = await _fetch_audit_logs_by_req_id(
        client, headers, {"resource_type": "user", "resource_id": newbie}, (req_patch, req_delete)
    )
    assert newbie_logs[req_patch]["action"] == "user.update"
    assert newbie_logs[req_delete]["action"] == "user.delete"
    assert newbie_logs[req_patch]["actor"]["id"] == admin_id
    assert newbie_logs[req_delete]["actor"]["id"] == admin_id
    assert newbie_logs[req_patch]["changes"]["after"] == {"display_name": "Mai E2E"}
    assert newbie_logs[req_delete]["changes"]["after"] == {"status": "active", "is_deleted": True}

    revoke_logs = await _fetch_audit_logs_by_req_id(
        client,
        headers,
        {"resource_type": "user", "resource_id": power, "action": "user.device_revoke"},
        (req_revoke,),
    )
    revoke_item = revoke_logs[req_revoke]
    assert revoke_item["action"] == "user.device_revoke"
    assert revoke_item["actor"]["id"] == admin_id
    assert revoke_item["changes"]["device_id"] == str(iphone.id)

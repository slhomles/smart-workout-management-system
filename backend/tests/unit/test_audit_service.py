"""Unit/DB test cho `audit_service.record` (AUDIT-07, AUDIT-08)."""

import uuid
from typing import Any
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.models.auth import AuditLog
from app.services import audit_service
from tests.conftest import persona_id


def _make_request(
    *,
    client: tuple[str, int] | None = None,
    headers: list[tuple[bytes, bytes]] | None = None,
    state_request_id: str | None = None,
) -> Request:
    scope: dict[str, Any] = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/users/test/lock",
        "headers": headers or [],
    }
    if client is not None:
        scope["client"] = client
    request = Request(scope)
    if state_request_id is not None:
        request.state.request_id = state_request_id
    return request


async def _count_audit_logs(db: AsyncSession) -> int:
    return int(await db.scalar(select(func.count()).select_from(AuditLog)) or 0)


@pytest.mark.tc("AUDIT-07")
@pytest.mark.parametrize(
    ("action", "resource_type"),
    [
        ("User.Lock", "user"),
        ("lock", "user"),
        ("user.lock", "User"),
    ],
)
async def test_record_invalid_action_or_resource_raises_value_error(
    db: AsyncSession, action: str, resource_type: str
) -> None:
    before = await _count_audit_logs(db)

    with pytest.raises(ValueError):
        await audit_service.record(
            db,
            actor=uuid.UUID(persona_id(1)),
            action=action,
            resource_type=resource_type,
            resource_id=str(uuid.uuid4()),
            changes={"before": {"status": "active"}, "after": {"status": "locked"}},
            request=None,
        )

    assert await _count_audit_logs(db) == before


@pytest.mark.tc("AUDIT-07")
async def test_record_non_dict_changes_raises_value_error(db: AsyncSession) -> None:
    before = await _count_audit_logs(db)
    invalid_changes: Any = ["not", "a", "dict"]

    with pytest.raises(ValueError):
        await audit_service.record(
            db,
            actor=uuid.UUID(persona_id(1)),
            action="user.lock",
            resource_type="user",
            resource_id=str(uuid.uuid4()),
            changes=invalid_changes,
            request=None,
        )

    assert await _count_audit_logs(db) == before


@pytest.mark.tc("AUDIT-08")
@pytest.mark.parametrize("has_empty_request", [False, True])
async def test_record_missing_request_context_persists_nulls_without_commit(
    db: AsyncSession, monkeypatch: pytest.MonkeyPatch, has_empty_request: bool
) -> None:
    commit_spy = AsyncMock(wraps=db.commit)
    monkeypatch.setattr(db, "commit", commit_spy)

    admin_id = uuid.UUID(persona_id(1))
    resource_id = str(uuid.uuid4())
    changes = {"before": {"status": "active"}, "after": {"status": "locked"}}
    request = _make_request() if has_empty_request else None

    log = await audit_service.record(
        db,
        actor=admin_id,
        action="user.lock",
        resource_type="user",
        resource_id=resource_id,
        changes=changes,
        request=request,
    )

    assert isinstance(log, AuditLog)
    assert isinstance(log.id, int)
    assert db.in_transaction()
    commit_spy.assert_not_called()

    saved = await db.scalar(
        select(AuditLog).where(AuditLog.id == log.id).execution_options(populate_existing=True)
    )
    assert saved is not None
    assert saved.created_at is not None
    assert (
        saved.actor_user_id,
        saved.action,
        saved.resource_type,
        saved.resource_id,
        saved.changes,
        saved.ip_address,
        saved.request_id,
    ) == (admin_id, "user.lock", "user", resource_id, changes, None, None)


@pytest.mark.tc("AUDIT-08")
async def test_record_with_client_and_state_request_id_extracts_metadata(
    db: AsyncSession,
) -> None:
    request = _make_request(
        client=("127.0.0.1", 54321),
        headers=[(b"x-request-id", b"req_from_header")],
        state_request_id="req_from_state",
    )
    resource_id = str(uuid.uuid4())

    log = await audit_service.record(
        db,
        actor=uuid.UUID(persona_id(1)),
        action="user.unlock",
        resource_type="user",
        resource_id=resource_id,
        changes={"before": {"status": "locked"}, "after": {"status": "active"}},
        request=request,
    )

    saved = await db.scalar(
        select(AuditLog).where(AuditLog.id == log.id).execution_options(populate_existing=True)
    )
    assert saved is not None
    assert str(saved.ip_address) == "127.0.0.1"
    assert saved.request_id == "req_from_state"


@pytest.mark.tc("AUDIT-08")
async def test_record_without_state_request_id_falls_back_to_header(
    db: AsyncSession,
) -> None:
    request = _make_request(
        client=("10.0.0.5", 443),
        headers=[(b"x-request-id", b"req_hdr001")],
    )

    log = await audit_service.record(
        db,
        actor=None,
        action="system.sync",
        resource_type="job",
        resource_id=None,
        changes={},
        request=request,
    )

    saved = await db.scalar(
        select(AuditLog).where(AuditLog.id == log.id).execution_options(populate_existing=True)
    )
    assert saved is not None
    assert saved.actor_user_id is None
    assert saved.resource_id is None
    assert str(saved.ip_address) == "10.0.0.5"
    assert saved.request_id == "req_hdr001"

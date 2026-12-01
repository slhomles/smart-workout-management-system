"""Integration test ma trận xác thực và phân quyền cho /api/v1/ai/video-jobs quản trị (ADAI-12..14).

Phủ các tình huống thiếu/sai token, worker token, thiếu permission của persona seed và
kiểm quyền thuần theo permission không so tên role (doc 04 §2.4).
"""

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.services import permission_service
from tests.integration.test_admin_ai_jobs_api import (
    BASE,
    _assert_admin_item_shape,
    _audit_rows,
    _create_job,
    _fail_job,
    _post_retry,
)
from tests.integration.test_video_job_worker_api import WH, WT
from tests.integration.test_video_jobs_api import assert_error, job_state, persona_user_id, squat_sets


@pytest.fixture
def worker_token(monkeypatch: pytest.MonkeyPatch) -> str:
    """Bật AI_WORKER_TOKEN hợp lệ để kiểm chứng X-Worker-Token không thay thế JWT quản trị."""
    monkeypatch.setattr(get_settings(), "AI_WORKER_TOKEN", WT)
    return WT


async def _create_failed_demo_job(client: AsyncClient, auth_headers, db: AsyncSession) -> str:
    """Tạo job trạng thái `failed` thuộc `demo@` và trả `job_id` dạng chuỗi UUID."""
    s1 = (await squat_sets(db))[0]["set_id"]
    job_id = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    await _fail_job(db, job_id, "Lỗi phân tích video")
    return job_id


async def _assert_failed_and_no_audit(db: AsyncSession, job_id: str) -> None:
    """Xác nhận job vẫn giữ trạng thái `failed` và không phát sinh dòng audit nào."""
    assert (await job_state(db, uuid.UUID(job_id)))["status"] == "failed"
    assert await _audit_rows(db, job_id) == []


def _grant_permissions(monkeypatch: pytest.MonkeyPatch, perms: set[str]) -> None:
    """Giả lập tập permission cho `permission_service.get_permissions` (bỏ qua Redis)."""

    async def _only_granted(_db: AsyncSession, _user_id: uuid.UUID) -> set[str]:
        return set(perms)

    monkeypatch.setattr(permission_service, "get_permissions", _only_granted)


# --- ADAI-12 ---
@pytest.mark.tc("ADAI-12")
@pytest.mark.usefixtures("worker_token")
async def test_admin_endpoints_without_valid_jwt_or_with_worker_token_returns_401(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    job_id = await _create_failed_demo_job(client, auth_headers, db)
    invalid_headers_cases: list[dict[str, str]] = [
        {},
        {"Authorization": "Bearer khong-phai-jwt"},
        dict(WH),
    ]

    for headers in invalid_headers_cases:
        res_get = await client.get(BASE, params={"scope": "all"}, headers=headers)
        assert_error(res_get, 401, "token_invalid")
        assert res_get.headers.get("WWW-Authenticate") == "Bearer"

        res_post = await _post_retry(client, headers, job_id)
        assert_error(res_post, 401, "token_invalid")
        assert res_post.headers.get("WWW-Authenticate") == "Bearer"

        await _assert_failed_and_no_audit(db, job_id)


# --- ADAI-13 ---
@pytest.mark.tc("ADAI-13")
async def test_admin_endpoints_without_ai_job_permissions_returns_403(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    job_id = await _create_failed_demo_job(client, auth_headers, db)

    for persona in ("demo", "editor", "trainer"):
        headers = await auth_headers(persona)

        res_get = await client.get(BASE, params={"scope": "all"}, headers=headers)
        assert_error(res_get, 403, "permission_denied")

        res_post = await _post_retry(client, headers, job_id)
        assert_error(res_post, 403, "permission_denied")

        await _assert_failed_and_no_audit(db, job_id)


# --- ADAI-14 ---
async def _assert_read_only_permission(
    client: AsyncClient, db: AsyncSession, headers: dict[str, str], job_id: str
) -> None:
    """Ca (a): chỉ có `ai_job:read` → đọc được `scope=all`, bị chặn `GET` mặc định và `POST retry`."""
    res_list = await client.get(BASE, params={"scope": "all", "status": "failed", "limit": 100}, headers=headers)
    assert res_list.status_code == 200, res_list.text
    by_id = {item["id"]: item for item in res_list.json()["data"]}
    assert job_id in by_id
    _assert_admin_item_shape(by_id[job_id])

    assert_error(await client.get(BASE, headers=headers), 403, "permission_denied")
    assert_error(await _post_retry(client, headers, job_id), 403, "permission_denied")
    await _assert_failed_and_no_audit(db, job_id)


async def _assert_retry_only_permission(
    client: AsyncClient, db: AsyncSession, headers: dict[str, str], job_id: str
) -> None:
    """Ca (b): chỉ có `ai_job:retry` → bị chặn `scope=all`, retry thành công và ghi 1 audit của `editor@`."""
    assert_error(await client.get(BASE, params={"scope": "all"}, headers=headers), 403, "permission_denied")

    res_retry = await _post_retry(client, headers, job_id)
    assert res_retry.status_code == 200, res_retry.text
    retry_body = res_retry.json()
    _assert_admin_item_shape(retry_body)
    assert (retry_body["id"], retry_body["status"]) == (job_id, "queued")
    assert (await job_state(db, uuid.UUID(job_id)))["status"] == "queued"

    rows = await _audit_rows(db, job_id)
    assert len(rows) == 1, rows
    editor_id = await persona_user_id(db, "editor")
    assert {k: rows[0][k] for k in ("action", "resource_type", "resource_id", "actor_user_id")} == {
        "action": "video_job.retry",
        "resource_type": "video_job",
        "resource_id": job_id,
        "actor_user_id": editor_id,
    }


@pytest.mark.tc("ADAI-14")
async def test_admin_endpoints_authorize_by_permission_not_role_name(
    client: AsyncClient, auth_headers, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
):
    job_id = await _create_failed_demo_job(client, auth_headers, db)
    editor_headers = await auth_headers("editor")

    _grant_permissions(monkeypatch, {"ai_job:read"})
    await _assert_read_only_permission(client, db, editor_headers, job_id)

    _grant_permissions(monkeypatch, {"ai_job:retry"})
    await _assert_retry_only_permission(client, db, editor_headers, job_id)

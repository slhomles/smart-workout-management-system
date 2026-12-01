"""Integration test đầu-cuối (worker, audit-logs) và OpenAPI cho quản trị /api/v1/ai/video-jobs (ADAI-15..17).

Phủ luồng retry → worker claim → result, đối chiếu GET /api/v1/audit-logs,
và hợp đồng OpenAPI/Swagger theo spec be-admin-ai-jobs §5.
"""

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.main import app
from tests.integration.test_admin_ai_jobs_api import (
    BASE,
    _assert_admin_item_shape,
    _assert_retry_body,
    _create_job,
    _fail_job,
    _post_retry,
)
from tests.integration.test_video_job_worker_api import (
    WT,
    assert_claimed,
    assert_completed_job,
    claim,
    post_failure,
    post_result,
)
from tests.integration.test_video_jobs_api import (
    job_state,
    persona_user_id,
    set_attempt_count,
    squat_sets,
)

AUDIT_LOGS = "/api/v1/audit-logs"
_EXPECTED_LIST_QUERIES = {
    "scope",
    "status",
    "created_from",
    "created_to",
    "limit",
    "cursor",
    "set_id",
}
_PRESERVED_ROUTES: list[tuple[str, str]] = [
    (BASE, "post"),
    (f"{BASE}/claim", "post"),
    (f"{BASE}/{{job_id}}/source-video", "get"),
    (f"{BASE}/{{job_id}}/result", "post"),
    (f"{BASE}/{{job_id}}/failure", "post"),
]


# --- Fixtures cục bộ (tiền lệ test_video_job_worker_api.py) ---
@pytest.fixture
def worker_token(monkeypatch: pytest.MonkeyPatch) -> str:
    """Token worker giả của test (06 §4: không dùng giá trị thật)."""
    monkeypatch.setattr(get_settings(), "AI_WORKER_TOKEN", WT)
    return WT


@pytest.fixture
def local_storage(tmp_path, monkeypatch: pytest.MonkeyPatch):
    """Kho file local trong tmp_path (tiền lệ test_video_job_worker_api.py)."""
    monkeypatch.setattr(get_settings(), "STORAGE_BACKEND", "local")
    monkeypatch.setattr(get_settings(), "LOCAL_STORAGE_DIR", str(tmp_path))
    return tmp_path


@pytest.fixture
async def queue_clear(db: AsyncSession) -> None:
    """Huỷ job queued có sẵn trên DB dùng chung để không chen vào thứ tự claim (rollback cuối test)."""
    await db.execute(text("UPDATE ai.video_analysis_jobs SET status = 'cancelled' WHERE status = 'queued'"))
    await db.commit()


# --- ADAI-15 ---
async def _prepare_exhausted_failed_job(
    client: AsyncClient, auth_headers, db: AsyncSession
) -> str:
    """Tạo job của demo, worker-01 claim, đặt attempt_count=3/3 rồi báo failure."""
    s1 = (await squat_sets(db))[0]["set_id"]
    job_id = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]

    claimed = assert_claimed(await claim(client, "worker-01"))
    assert claimed["job_id"] == job_id

    jid = uuid.UUID(job_id)
    await set_attempt_count(db, jid, "3")
    state = await job_state(db, jid)
    assert (state["attempt_count"], state["max_attempts"]) == (3, 3)

    res_fail = await post_failure(client, job_id, "Lỗi tạm")
    assert res_fail.status_code == 200, res_fail.text
    assert res_fail.json()["status"] == "failed"
    return job_id


async def _assert_completed_job_in_admin_list(
    client: AsyncClient, admin_headers: dict[str, str], job_id: str
) -> None:
    """Kiểm job đã hoàn tất xuất hiện trong GET ?scope=all với đầy đủ field chuẩn."""
    params = {"scope": "all", "status": "completed", "limit": 100}
    res_list = await client.get(BASE, params=params, headers=admin_headers)
    assert res_list.status_code == 200, res_list.text
    body = res_list.json()
    assert set(body) == {"data", "pagination"}

    by_id: dict[str, dict[str, Any]] = {item["id"]: item for item in body["data"]}
    assert job_id in by_id
    item = by_id[job_id]
    _assert_admin_item_shape(item)
    assert {k: item[k] for k in ("status", "attempt_count", "max_attempts", "error_message")} == {
        "status": "completed",
        "attempt_count": 4,
        "max_attempts": 4,
        "error_message": None,
    }
    assert isinstance(item["finished_at"], str) and item["finished_at"].endswith("Z")


@pytest.mark.tc("ADAI-15")
@pytest.mark.usefixtures("worker_token", "local_storage", "queue_clear")
async def test_retry_exhausted_job_worker_claim_and_result_completes_job(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    job_id = await _prepare_exhausted_failed_job(client, auth_headers, db)
    admin_headers = await auth_headers("admin")

    res_retry = await _post_retry(client, admin_headers, job_id)
    assert res_retry.status_code == 200, res_retry.text
    _assert_retry_body(
        res_retry.json(),
        {"id": job_id, "status": "queued", "attempt_count": 3, "max_attempts": 4},
    )

    claimed_again = assert_claimed(await claim(client, "worker-02"))
    assert (claimed_again["job_id"], claimed_again["attempt_count"]) == (job_id, 4)

    completed = assert_completed_job(await post_result(client, job_id), job_id)
    assert completed["detected_rep_count"] == 3

    await _assert_completed_job_in_admin_list(client, admin_headers, job_id)


# --- ADAI-16 ---
def _assert_retry_audit_log_item(item: dict[str, Any], admin_id: str, job_id: str) -> None:
    """Kiểm từng field bắt buộc của bản ghi audit `video_job.retry` trả từ `GET /audit-logs`."""
    assert item["actor"]["id"] == admin_id
    assert {k: item[k] for k in ("action", "resource_type", "resource_id", "request_id")} == {
        "action": "video_job.retry",
        "resource_type": "video_job",
        "resource_id": job_id,
        "request_id": "req_adai16",
    }
    assert item["changes"]["before"]["status"] == "failed"
    assert item["changes"]["after"]["status"] == "queued"


@pytest.mark.tc("ADAI-16")
async def test_retry_job_records_queryable_entry_in_audit_logs_api(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1 = (await squat_sets(db))[0]["set_id"]
    job_id = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    await _fail_job(db, job_id, "Lỗi phân tích video")

    admin_headers = await auth_headers("admin")
    res_retry = await _post_retry(client, admin_headers, job_id, request_id="req_adai16")
    assert res_retry.status_code == 200, res_retry.text

    params = {"resource_type": "video_job", "resource_id": job_id, "action": "video_job.retry"}
    res_audit = await client.get(AUDIT_LOGS, params=params, headers=admin_headers)
    assert res_audit.status_code == 200, res_audit.text
    body = res_audit.json()
    assert set(body) == {"data", "pagination"}
    assert isinstance(body["data"], list)
    assert len(body["data"]) == 1

    admin_id = str(await persona_user_id(db, "admin"))
    _assert_retry_audit_log_item(body["data"][0], admin_id, job_id)


# --- ADAI-17 ---
@pytest.mark.tc("ADAI-17")
def test_openapi_list_video_jobs_documents_tag_permissions_queries_and_responses():
    operation = app.openapi()["paths"][BASE]["get"]

    assert operation["tags"] == ["AI"]
    assert isinstance(operation["summary"], str) and 0 < len(operation["summary"]) <= 80
    assert "ai:use" in operation["description"] and "ai_job:read" in operation["description"]
    query_names = {p["name"] for p in operation["parameters"] if p["in"] == "query"}
    assert _EXPECTED_LIST_QUERIES <= query_names
    assert {"200", "401", "403", "422"} <= set(operation["responses"])


@pytest.mark.tc("ADAI-17")
def test_openapi_retry_video_job_documents_tag_permission_schema_and_responses():
    operation = app.openapi()["paths"][f"{BASE}/{{job_id}}/retry"]["post"]

    assert operation["tags"] == ["AI"]
    assert isinstance(operation["summary"], str) and 0 < len(operation["summary"]) <= 80
    assert "ai_job:retry" in operation["description"]
    assert {"200", "401", "403", "404", "409", "422"} <= set(operation["responses"])
    schema = operation["responses"]["200"]["content"]["application/json"]["schema"]
    assert schema["$ref"].endswith("/AdminVideoJobResponse")


@pytest.mark.tc("ADAI-17")
@pytest.mark.parametrize(("path", "method"), _PRESERVED_ROUTES)
def test_openapi_existing_user_and_worker_video_job_routes_remain_registered(
    path: str, method: str
):
    paths = app.openapi()["paths"]

    assert path in paths
    assert method in paths[path]

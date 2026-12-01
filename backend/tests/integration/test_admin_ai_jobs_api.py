"""Integration test quản trị /api/v1/ai/video-jobs (spec be-admin-ai-jobs §5) trên PostgreSQL thật.

Tái sử dụng helper đích danh từ test_video_jobs_api và test_video_job_worker_api.
Dữ liệu chuẩn bị được `db.commit()` (release savepoint của fixture `db`), cuối test vẫn rollback.
"""

import uuid
from datetime import datetime
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.base import encode_cursor
from app.schemas.video_job import VideoJobFailureRequest
from app.services import video_job_service
from tests.integration.test_video_job_worker_api import soft_delete_session
from tests.integration.test_video_jobs_api import (
    KEYS_VJ,
    REPS3,
    assert_error,
    job_state,
    make_video,
    persona_user_id,
    post_job,
    power_set,
    result_request,
    squat_sets,
)

BASE = "/api/v1/ai/video-jobs"
KEYS_ADMIN_VJ = {
    "id", "user_id", "status", "attempt_count", "max_attempts", "error_message",
    "queued_at", "started_at", "finished_at", "created_at", "updated_at",
}
_FORBIDDEN_ADMIN_KEYS = {
    "source_video_media_id", "result_video_media_id", "worker_id", "url",
    "object_key", "bucket", "pose_analysis_id", "set_id", "session_id", "feedback_summary",
}
_ADMIN_TIME_KEYS = ("queued_at", "started_at", "finished_at", "created_at", "updated_at")


# --- Helpers ---
async def _create_job(
    client: AsyncClient, auth_headers, db: AsyncSession, owner_and_set: tuple[str, int]
) -> dict[str, Any]:
    """Tạo video available của `persona` và POST tạo job cho `set_id`; trả body 202."""
    persona, set_id = owner_and_set
    uid = await persona_user_id(db, persona)
    media_id = await make_video(db, uid)
    res = await post_job(client, await auth_headers(persona), set_id, media_id)
    assert res.status_code == 202, res.text
    return res.json()


async def _fail_job(db: AsyncSession, job_id: str, message: str, worker_id: str = "worker-01") -> None:
    """Chuyển job qua processing rồi failed bằng video_job_service."""
    jid = uuid.UUID(job_id)
    await video_job_service.start_job(db, jid, worker_id)
    await video_job_service.record_failure(db, jid, VideoJobFailureRequest(error_message=message))


async def _set_job_times(db: AsyncSession, job_id: str, iso_utc: str, failed: bool = False) -> None:
    """Đặt created_at = queued_at (và started_at/finished_at nếu đã failed để thoả CHECK thời gian)."""
    if failed:
        sql = """
        UPDATE ai.video_analysis_jobs
        SET created_at = :ts, queued_at = :ts, started_at = :ts, finished_at = :ts
        WHERE id = :id
        """
    else:
        sql = "UPDATE ai.video_analysis_jobs SET created_at = :ts, queued_at = :ts WHERE id = :id"
    ts = datetime.fromisoformat(iso_utc.replace("Z", "+00:00"))
    await db.execute(text(sql), {"ts": ts, "id": job_id})
    await db.commit()


async def _soft_delete_user(db: AsyncSession, user_id: uuid.UUID) -> None:
    await db.execute(text("UPDATE auth.users SET deleted_at = now() WHERE id = :id"), {"id": user_id})
    await db.commit()


def _assert_page_envelope(res: Response) -> dict[str, Any]:
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == {"data", "pagination"}
    assert set(body["pagination"]) == {"next_cursor", "has_more"}
    return body


def _assert_admin_item_shape(item: dict[str, Any]) -> None:
    assert set(item) == KEYS_ADMIN_VJ
    assert not (set(item) & _FORBIDDEN_ADMIN_KEYS)
    times = [item[k] for k in _ADMIN_TIME_KEYS if item[k] is not None]
    assert all(isinstance(v, str) and v.endswith("Z") for v in times), item


def _order_key(item: dict[str, Any]) -> tuple[datetime, uuid.UUID]:
    return datetime.fromisoformat(item["created_at"].replace("Z", "+00:00")), uuid.UUID(item["id"])


def _assert_desc_order(items: list[dict[str, Any]]) -> None:
    keys = [_order_key(item) for item in items]
    assert keys == sorted(keys, reverse=True)


# --- ADAI-01 ---
@pytest.mark.tc("ADAI-01")
async def test_list_admin_jobs_returns_all_users_without_media_fields(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1 = (await squat_sets(db))[0]["set_id"]
    p_set = await power_set(db)
    demo_id, power_id = await persona_user_id(db, "demo"), await persona_user_id(db, "power")
    j_demo = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    j_power = (await _create_job(client, auth_headers, db, ("power", p_set)))["id"]
    err_msg = "Không giải mã được video H.265"
    await _fail_job(db, j_demo, err_msg)

    res = await client.get(BASE, params={"scope": "all", "limit": 100}, headers=await auth_headers("admin"))
    body = _assert_page_envelope(res)
    assert "tests/srt/" not in res.text and "smart-workout-media" not in res.text
    for item in body["data"]:
        _assert_admin_item_shape(item)
    _assert_desc_order(body["data"])

    by_id = {item["id"]: item for item in body["data"]}
    _assert_failed_admin_item(by_id[j_demo], demo_id, err_msg)
    _assert_queued_admin_item(by_id[j_power], power_id)


def _assert_failed_admin_item(item: dict[str, Any], user_id: uuid.UUID, err_msg: str) -> None:
    assert {k: item[k] for k in ("user_id", "status", "attempt_count", "max_attempts", "error_message")} == {
        "user_id": str(user_id), "status": "failed", "attempt_count": 1, "max_attempts": 3, "error_message": err_msg,
    }
    assert item["started_at"] is not None and item["finished_at"] is not None


def _assert_queued_admin_item(item: dict[str, Any], user_id: uuid.UUID) -> None:
    keys = ("user_id", "status", "attempt_count", "max_attempts", "error_message", "started_at", "finished_at")
    assert {k: item[k] for k in keys} == {
        "user_id": str(user_id), "status": "queued", "attempt_count": 0, "max_attempts": 3,
        "error_message": None, "started_at": None, "finished_at": None,
    }


# --- ADAI-02 ---
@pytest.mark.tc("ADAI-02")
async def test_list_admin_jobs_filters_by_status_and_created_range(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1, s2 = await squat_sets(db)
    job_a = (await _create_job(client, auth_headers, db, ("demo", s1["set_id"])))["id"]
    job_b = (await _create_job(client, auth_headers, db, ("demo", s2["set_id"])))["id"]
    job_c = (await _create_job(client, auth_headers, db, ("power", await power_set(db))))["id"]
    await _fail_job(db, job_b, "Lỗi B")
    await _fail_job(db, job_c, "Lỗi C")
    await _set_job_times(db, job_a, "2001-05-01T00:00:00Z")
    await _set_job_times(db, job_b, "2001-05-02T00:00:00Z", failed=True)
    await _set_job_times(db, job_c, "2001-05-03T00:00:00Z", failed=True)

    headers = await auth_headers("admin")
    base_range = {"scope": "all", "created_from": "2001-05-01T00:00:00Z", "created_to": "2001-05-04T00:00:00Z"}
    body_a = _assert_page_envelope(await client.get(BASE, params=base_range, headers=headers))
    body_b = _assert_page_envelope(await client.get(BASE, params={**base_range, "status": "failed"}, headers=headers))
    half_open = {"scope": "all", "created_from": "2001-05-02T00:00:00Z", "created_to": "2001-05-03T00:00:00Z"}
    body_c = _assert_page_envelope(await client.get(BASE, params=half_open, headers=headers))
    body_d = _assert_page_envelope(await client.get(BASE, params={**base_range, "status": "completed"}, headers=headers))

    assert [x["id"] for x in body_a["data"]] == [job_c, job_b, job_a]
    assert [x["id"] for x in body_b["data"]] == [job_c, job_b]
    assert [x["id"] for x in body_c["data"]] == [job_b]
    assert body_d == {"data": [], "pagination": {"next_cursor": None, "has_more": False}}


# --- ADAI-03 ---
@pytest.mark.tc("ADAI-03")
async def test_list_admin_jobs_cursor_pagination_with_identical_created_at(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1, s2 = await squat_sets(db)
    ids = [
        (await _create_job(client, auth_headers, db, ("demo", s1["set_id"])))["id"],
        (await _create_job(client, auth_headers, db, ("demo", s2["set_id"])))["id"],
        (await _create_job(client, auth_headers, db, ("power", await power_set(db))))["id"],
    ]
    for jid in ids:
        await _set_job_times(db, jid, "2001-06-01T12:00:00Z")

    headers = await auth_headers("admin")
    params = {"scope": "all", "created_from": "2001-06-01T00:00:00Z", "created_to": "2001-06-02T00:00:00Z", "limit": 2}
    p1 = _assert_page_envelope(await client.get(BASE, params=params, headers=headers))
    assert len(p1["data"]) == 2
    assert p1["pagination"]["has_more"] is True and isinstance(p1["pagination"]["next_cursor"], str)

    p2 = _assert_page_envelope(
        await client.get(BASE, params={**params, "cursor": p1["pagination"]["next_cursor"]}, headers=headers)
    )
    assert len(p2["data"]) == 1
    assert p2["pagination"] == {"next_cursor": None, "has_more": False}

    combined = [item["id"] for item in p1["data"] + p2["data"]]
    assert combined == sorted(ids, key=uuid.UUID, reverse=True)


# --- ADAI-04 ---
@pytest.mark.tc("ADAI-04")
async def test_list_admin_jobs_excludes_soft_deleted_session_and_user(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1, s2 = await squat_sets(db)
    j_keep = (await _create_job(client, auth_headers, db, ("demo", s1["set_id"])))["id"]
    j_del_sess = (await _create_job(client, auth_headers, db, ("demo", s2["set_id"])))["id"]
    j_del_user = (await _create_job(client, auth_headers, db, ("power", await power_set(db))))["id"]
    for jid in (j_keep, j_del_sess, j_del_user):
        await _set_job_times(db, jid, "2001-07-01T10:00:00Z")

    await soft_delete_session(db, s2["session_id"])
    await _soft_delete_user(db, await persona_user_id(db, "power"))

    params = {"scope": "all", "created_from": "2001-07-01T00:00:00Z", "created_to": "2001-07-02T00:00:00Z"}
    body = _assert_page_envelope(await client.get(BASE, params=params, headers=await auth_headers("admin")))
    assert [item["id"] for item in body["data"]] == [j_keep]


# --- ADAI-05 ---
@pytest.mark.tc("ADAI-05")
async def test_list_jobs_default_and_own_scope_keeps_user_response_behavior(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1 = (await squat_sets(db))[0]["set_id"]
    j_demo = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    admin_headers = await auth_headers("admin")
    demo_headers = await auth_headers("demo")

    for params in ({}, {"scope": "own"}):
        admin_body = _assert_page_envelope(await client.get(BASE, params=params, headers=admin_headers))
        assert admin_body["data"] == [] and admin_body["pagination"]["has_more"] is False

        demo_body = _assert_page_envelope(await client.get(BASE, params=params, headers=demo_headers))
        by_id = {item["id"]: item for item in demo_body["data"]}
        assert set(by_id[j_demo]) == KEYS_VJ
        assert not ({"user_id", "error_message", "attempt_count"} & set(by_id[j_demo]))


# --- ADAI-06 ---
_INVALID_QUERY_CASES: list[tuple[dict[str, Any], str]] = [
    ({"scope": "invalid"}, "scope"),
    ({"scope": "all", "limit": 0}, "limit"),
    ({"scope": "all", "limit": 101}, "limit"),
    ({"scope": "all", "status": "done"}, "status"),
    ({"scope": "all", "cursor": "!!!bad"}, "cursor"),
    ({"scope": "all", "cursor": encode_cursor({"foo": 1})}, "cursor"),
    ({"scope": "all", "created_from": "khong-phai-ngay"}, "created_from"),
    ({"scope": "all", "created_from": "2026-11-30T10:00:00"}, "created_from"),
    ({"scope": "all", "created_from": "2026-11-30T10:00:00Z", "created_to": "2026-11-30T10:00:00Z"}, "created_to"),
    ({"scope": "all", "created_from": "2026-11-30T12:00:00Z", "created_to": "2026-11-30T10:00:00Z"}, "created_to"),
    ({"scope": "all", "set_id": 1}, "set_id"),
]


@pytest.mark.tc("ADAI-06")
async def test_list_jobs_invalid_query_params_returns_422(client: AsyncClient, auth_headers):
    admin_headers = await auth_headers("admin")
    for params, expected_field in _INVALID_QUERY_CASES:
        err = assert_error(await client.get(BASE, params=params, headers=admin_headers), 422, "validation_error")
        assert expected_field in {d["field"] for d in err["details"]}, (params, err)

    own_created_from = {"created_from": "2026-11-30T00:00:00Z"}
    for persona in ("demo", "admin"):
        err = assert_error(
            await client.get(BASE, params=own_created_from, headers=await auth_headers(persona)),
            422,
            "validation_error",
        )
        assert "created_from" in {d["field"] for d in err["details"]}, (persona, err)


# --- Kiểm tra bảo vệ endpoint scope=all (doc 05 §10) ---
async def test_list_admin_jobs_unauthenticated_returns_401(client: AsyncClient):
    res = await client.get(BASE, params={"scope": "all"})
    assert_error(res, 401, "token_invalid")
    assert res.headers.get("WWW-Authenticate") == "Bearer"


async def test_list_admin_jobs_without_permission_returns_403(client: AsyncClient, auth_headers):
    for persona in ("demo", "editor"):
        res = await client.get(BASE, params={"scope": "all", "set_id": 1}, headers=await auth_headers(persona))
        assert_error(res, 403, "permission_denied")


# --- Helpers cho POST /{job_id}/retry ---
async def _post_retry(
    client: AsyncClient, headers: dict[str, str], job_id: str, request_id: str | None = None
) -> Response:
    req_headers = {**headers, "X-Request-ID": request_id} if request_id else headers
    return await client.post(f"{BASE}/{job_id}/retry", headers=req_headers)


async def _audit_rows(db: AsyncSession, job_id: str) -> list[dict[str, Any]]:
    """Các dòng auth.audit_logs của `resource_type='video_job'` cho `job_id`."""
    sql = """
    SELECT action, resource_type, resource_id, actor_user_id, request_id,
           host(ip_address) AS ip_address, changes
    FROM auth.audit_logs
    WHERE resource_type = 'video_job' AND resource_id = :rid
    ORDER BY id
    """
    return [dict(row) for row in (await db.execute(text(sql), {"rid": job_id})).mappings().all()]


def _assert_retry_body(body: dict[str, Any], expected: dict[str, Any]) -> None:
    _assert_admin_item_shape(body)
    assert {k: body[k] for k in expected} == expected


async def _assert_queued_db_state(
    db: AsyncSession, job_id: uuid.UUID, attempt_count: int, max_attempts: int
) -> dict[str, Any]:
    state = await job_state(db, job_id)
    assert {k: state[k] for k in ("status", "attempt_count", "max_attempts", "started_at", "finished_at", "worker_id", "error_message")} == {
        "status": "queued",
        "attempt_count": attempt_count,
        "max_attempts": max_attempts,
        "started_at": None,
        "finished_at": None,
        "worker_id": None,
        "error_message": None,
    }
    return state


async def _assert_single_retry_audit(
    db: AsyncSession, job_id: str, expected: dict[str, Any]
) -> None:
    rows = await _audit_rows(db, job_id)
    assert len(rows) == 1, rows
    row = rows[0]
    assert {k: row[k] for k in expected} == expected


# --- ADAI-07 ---
@pytest.mark.tc("ADAI-07")
async def test_retry_job_failed_with_remaining_attempts_requeues_and_audits(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1 = (await squat_sets(db))[0]["set_id"]
    demo_id, admin_id = await persona_user_id(db, "demo"), await persona_user_id(db, "admin")
    created = await _create_job(client, auth_headers, db, ("demo", s1))
    job_id, jid = created["id"], uuid.UUID(created["id"])
    await _fail_job(db, job_id, "Timeout YOLOv8", "worker-01")
    before_queued_at = (await job_state(db, jid))["queued_at"]

    res = await _post_retry(client, await auth_headers("admin"), job_id, "req_adai07")
    assert res.status_code == 200, res.text
    _assert_retry_body(res.json(), {
        "id": job_id, "user_id": str(demo_id), "status": "queued", "attempt_count": 1,
        "max_attempts": 3, "error_message": None, "started_at": None, "finished_at": None,
        "queued_at": created["queued_at"],
    })
    state = await _assert_queued_db_state(db, jid, attempt_count=1, max_attempts=3)
    assert state["queued_at"] == before_queued_at
    await _assert_single_retry_audit(db, job_id, {
        "action": "video_job.retry", "resource_type": "video_job", "resource_id": job_id,
        "actor_user_id": admin_id, "request_id": "req_adai07", "ip_address": "127.0.0.1",
        "changes": {
            "before": {"status": "failed", "attempt_count": 1, "max_attempts": 3},
            "after": {"status": "queued", "attempt_count": 1, "max_attempts": 3},
        },
    })


# --- ADAI-08 ---
@pytest.mark.tc("ADAI-08")
async def test_retry_job_exhausted_attempts_increments_max_attempts(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1 = (await squat_sets(db))[0]["set_id"]
    admin_id = await persona_user_id(db, "admin")
    job_id = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    jid = uuid.UUID(job_id)
    await video_job_service.start_job(db, jid, "worker-02")
    await db.execute(
        text("UPDATE ai.video_analysis_jobs SET attempt_count = 3, max_attempts = 3 WHERE id = :id"),
        {"id": jid},
    )
    await db.commit()
    await video_job_service.record_failure(db, jid, VideoJobFailureRequest(error_message="OOM"))

    res = await _post_retry(client, await auth_headers("admin"), job_id, "req_adai08")
    assert res.status_code == 200, res.text
    _assert_retry_body(res.json(), {
        "status": "queued", "attempt_count": 3, "max_attempts": 4,
        "started_at": None, "finished_at": None, "error_message": None,
    })
    await _assert_queued_db_state(db, jid, attempt_count=3, max_attempts=4)
    await _assert_single_retry_audit(db, job_id, {
        "action": "video_job.retry", "resource_type": "video_job", "resource_id": job_id,
        "actor_user_id": admin_id, "request_id": "req_adai08", "ip_address": "127.0.0.1",
        "changes": {
            "before": {"status": "failed", "attempt_count": 3, "max_attempts": 3},
            "after": {"status": "queued", "attempt_count": 3, "max_attempts": 4},
        },
    })


# --- ADAI-09 ---
@pytest.mark.tc("ADAI-09")
async def test_retry_job_failed_with_zero_attempts_requeues_and_audits(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s1 = (await squat_sets(db))[0]["set_id"]
    job_id = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    jid = uuid.UUID(job_id)
    await video_job_service.record_failure(db, jid, VideoJobFailureRequest(error_message="Lỗi chuẩn bị"))

    res = await _post_retry(client, await auth_headers("admin"), job_id)
    assert res.status_code == 200, res.text
    _assert_retry_body(res.json(), {
        "status": "queued", "attempt_count": 0, "max_attempts": 3,
        "started_at": None, "finished_at": None, "error_message": None,
    })
    await _assert_queued_db_state(db, jid, attempt_count=0, max_attempts=3)
    await _assert_single_retry_audit(db, job_id, {
        "action": "video_job.retry", "resource_type": "video_job", "resource_id": job_id,
        "changes": {
            "before": {"status": "failed", "attempt_count": 0, "max_attempts": 3},
            "after": {"status": "queued", "attempt_count": 0, "max_attempts": 3},
        },
    })


# --- ADAI-10 ---
async def _prepare_non_failed_jobs(
    client: AsyncClient, auth_headers, db: AsyncSession
) -> list[str]:
    s1 = (await squat_sets(db))[0]["set_id"]
    ids = [(await _create_job(client, auth_headers, db, ("demo", s1)))["id"] for _ in range(4)]
    await video_job_service.start_job(db, uuid.UUID(ids[1]), "worker-01")
    await video_job_service.start_job(db, uuid.UUID(ids[2]), "worker-01")
    v_sys = await make_video(db, None)
    await video_job_service.record_result(db, uuid.UUID(ids[2]), result_request(v_sys, REPS3))
    await db.execute(text("UPDATE ai.video_analysis_jobs SET status = 'cancelled' WHERE id = :id"), {"id": ids[3]})
    await db.commit()
    return ids


@pytest.mark.tc("ADAI-10")
async def test_retry_job_non_failed_or_already_retried_returns_409_without_audit(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    non_failed_ids = await _prepare_non_failed_jobs(client, auth_headers, db)
    snapshots = {jid: await job_state(db, uuid.UUID(jid)) for jid in non_failed_ids}
    headers = await auth_headers("admin")

    for jid in non_failed_ids:
        err = assert_error(await _post_retry(client, headers, jid), 409, "conflict")
        assert err["details"] == []
        assert await job_state(db, uuid.UUID(jid)) == snapshots[jid]
        assert await _audit_rows(db, jid) == []

    s1 = (await squat_sets(db))[0]["set_id"]
    retried_id = (await _create_job(client, auth_headers, db, ("demo", s1)))["id"]
    await _fail_job(db, retried_id, "Lỗi tạm")
    assert (await _post_retry(client, headers, retried_id)).status_code == 200
    err_again = assert_error(await _post_retry(client, headers, retried_id), 409, "conflict")
    assert err_again["details"] == []
    assert len(await _audit_rows(db, retried_id)) == 1


# --- ADAI-11 ---
@pytest.mark.tc("ADAI-11")
async def test_retry_job_missing_deleted_or_invalid_id_returns_404_and_422(
    client: AsyncClient, auth_headers, db: AsyncSession
):
    s2 = (await squat_sets(db))[1]
    j_del_sess = (await _create_job(client, auth_headers, db, ("demo", s2["set_id"])))["id"]
    await _fail_job(db, j_del_sess, "Lỗi S2")
    await soft_delete_session(db, s2["session_id"])

    j_del_user = (await _create_job(client, auth_headers, db, ("power", await power_set(db))))["id"]
    await _fail_job(db, j_del_user, "Lỗi power")
    await _soft_delete_user(db, await persona_user_id(db, "power"))

    headers = await auth_headers("admin")
    missing_id = str(uuid.uuid4())
    for target_id in (missing_id, j_del_sess, j_del_user):
        err = assert_error(await _post_retry(client, headers, target_id), 404, "not_found")
        assert err["details"] == [] and await _audit_rows(db, target_id) == []

    assert (await job_state(db, uuid.UUID(j_del_sess)))["status"] == "failed"
    assert (await job_state(db, uuid.UUID(j_del_user)))["status"] == "failed"

    err_bad = assert_error(await _post_retry(client, headers, "khong-phai-uuid"), 422, "validation_error")
    assert "job_id" in {d["field"] for d in err_bad["details"]}
    assert await _audit_rows(db, "khong-phai-uuid") == []


# --- Kiểm tra bảo vệ endpoint retry (doc 05 §10) ---
async def test_retry_job_unauthenticated_returns_401(client: AsyncClient):
    res = await client.post(f"{BASE}/{uuid.uuid4()}/retry")
    assert_error(res, 401, "token_invalid")
    assert res.headers.get("WWW-Authenticate") == "Bearer"


async def test_retry_job_without_permission_returns_403(client: AsyncClient, auth_headers):
    target = str(uuid.uuid4())
    for persona in ("demo", "editor"):
        res = await client.post(f"{BASE}/{target}/retry", headers=await auth_headers(persona))
        assert_error(res, 403, "permission_denied")

"""Integration test GET /api/v1/reports/system-summary (spec be-system-reports §5) trên PostgreSQL thật.

Số liệu tự chèn trong transaction của fixture `db` (rollback cuối test), đặt ở năm 2001 để không trùng seed.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import persona_id

URL = "/api/v1/reports/system-summary"
TOP_KEYS = {"start_date", "end_date", "timezone", "generated_at", "users", "workouts", "ai_usage", "daily"}
DAILY_KEYS = {
    "date", "new_users", "completed_sessions", "total_volume_kg", "pose_analyses", "equipment_scans", "video_jobs",
}
USER_STATUS_KEYS = {"pending_verification", "active", "locked", "disabled"}
JOB_STATUS_KEYS = {"queued", "processing", "completed", "failed", "cancelled"}


async def _get_summary(client: AsyncClient, headers: dict[str, str], params: dict[str, str] | None = None) -> dict:
    res = await client.get(URL, params=params, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def _daily_dates(body: dict) -> list[str]:
    return [item["date"] for item in body["daily"]]


@pytest.mark.tc("SYSR-01")
async def test_get_system_summary_without_params_returns_last_30_utc_days(client: AsyncClient, auth_headers) -> None:
    body = await _get_summary(client, await auth_headers("admin"))

    today = datetime.now(UTC).date()
    start = today - timedelta(days=29)
    assert body["end_date"] == today.isoformat()
    assert body["start_date"] == start.isoformat()
    assert body["timezone"] == "UTC"
    assert _daily_dates(body) == [(start + timedelta(days=i)).isoformat() for i in range(30)]
    assert body["generated_at"].endswith("Z")
    generated_at = datetime.fromisoformat(body["generated_at"])
    assert generated_at.utcoffset() == timedelta(0)


@pytest.mark.tc("SYSR-02")
async def test_get_system_summary_structure_has_exact_keys_without_personal_data(
    client: AsyncClient, auth_headers
) -> None:
    res = await client.get(URL, headers=await auth_headers("admin"))

    assert res.status_code == 200
    body = res.json()
    assert set(body) == TOP_KEYS
    assert not {"data", "pagination", "success"} & set(body)
    _assert_section_keys(body)
    _assert_daily_keys(body)
    assert "@" not in res.text
    assert all(persona_id(nn) not in res.text for nn in range(1, 17))


def _assert_section_keys(body: dict) -> None:
    assert set(body["users"]) == {"by_status", "total", "new_total"}
    assert set(body["users"]["by_status"]) == USER_STATUS_KEYS
    assert body["users"]["total"] == sum(body["users"]["by_status"].values())
    assert set(body["workouts"]) == {"completed_sessions_total", "total_volume_kg"}
    assert isinstance(body["workouts"]["total_volume_kg"], float)
    assert set(body["ai_usage"]) == {
        "pose_analyses_total", "equipment_scans_total", "video_jobs_total", "video_jobs_by_status",
    }
    assert set(body["ai_usage"]["video_jobs_by_status"]) == JOB_STATUS_KEYS


def _assert_daily_keys(body: dict) -> None:
    assert body["daily"]
    assert all(set(item) == DAILY_KEYS for item in body["daily"])
    assert all(isinstance(item["total_volume_kg"], float) for item in body["daily"])


async def _get_validation_error(client: AsyncClient, headers: dict[str, str], params: dict[str, str]) -> dict:
    res = await client.get(URL, params=params, headers=headers)
    assert res.status_code == 422, res.text
    error = res.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"]
    return error


@pytest.mark.tc("SYSR-09")
async def test_get_system_summary_range_without_data_returns_zero_counts(client: AsyncClient, auth_headers) -> None:
    body = await _get_summary(client, await auth_headers("admin"), {"from": "2001-02-01", "to": "2001-02-03"})

    assert _daily_dates(body) == ["2001-02-01", "2001-02-02", "2001-02-03"]
    _assert_daily_all_zero(body)
    assert body["users"]["new_total"] == 0
    assert body["workouts"] == {"completed_sessions_total": 0, "total_volume_kg": 0.0}
    assert isinstance(body["workouts"]["total_volume_kg"], float)
    ai_usage = body["ai_usage"]
    assert ai_usage["pose_analyses_total"] == ai_usage["equipment_scans_total"] == ai_usage["video_jobs_total"] == 0
    assert ai_usage["video_jobs_by_status"] == dict.fromkeys(JOB_STATUS_KEYS, 0)
    # by_status là ảnh chụp hiện tại, không lọc theo khoảng ngày nên vẫn có user seed.
    assert body["users"]["total"] > 0
    assert body["users"]["total"] == sum(body["users"]["by_status"].values())


def _assert_daily_all_zero(body: dict) -> None:
    for item in body["daily"]:
        assert all(value == 0 for key, value in item.items() if key != "date"), item
        assert item["total_volume_kg"] == 0.0
        assert isinstance(item["total_volume_kg"], float)


@pytest.mark.tc("SYSR-11")
async def test_get_system_summary_exactly_90_days_returns_90_daily_items(client: AsyncClient, auth_headers) -> None:
    body = await _get_summary(client, await auth_headers("admin"), {"from": "2001-01-01", "to": "2001-03-31"})

    assert body["start_date"] == "2001-01-01"
    assert body["end_date"] == "2001-03-31"
    assert len(body["daily"]) == 90
    assert _daily_dates(body)[0] == "2001-01-01"
    assert _daily_dates(body)[-1] == "2001-03-31"


@pytest.mark.tc("SYSR-12")
async def test_get_system_summary_range_over_90_days_returns_422(client: AsyncClient, auth_headers) -> None:
    error = await _get_validation_error(
        client, await auth_headers("admin"), {"from": "2001-01-01", "to": "2001-04-01"}
    )

    assert error["details"][0]["field"] == "from"
    assert error["details"][0]["code"] == "value_error"


@pytest.mark.tc("SYSR-13")
async def test_get_system_summary_from_after_to_returns_422(client: AsyncClient, auth_headers) -> None:
    error = await _get_validation_error(
        client, await auth_headers("admin"), {"from": "2001-03-10", "to": "2001-03-01"}
    )

    assert error["details"][0]["field"] == "from"
    assert error["details"][0]["code"] == "value_error"


@pytest.mark.tc("SYSR-14")
async def test_get_system_summary_invalid_date_format_returns_422(client: AsyncClient, auth_headers) -> None:
    error = await _get_validation_error(client, await auth_headers("admin"), {"from": "2001-13-01"})

    assert any(detail["field"] == "from" for detail in error["details"])


@pytest.mark.tc("SYSR-10")
async def test_get_system_summary_single_day_returns_one_daily_item(client: AsyncClient, auth_headers) -> None:
    body = await _get_summary(client, await auth_headers("admin"), {"from": "2001-03-10", "to": "2001-03-10"})

    assert body["start_date"] == body["end_date"] == "2001-03-10"
    assert _daily_dates(body) == ["2001-03-10"]


@pytest.mark.tc("SYSR-15")
async def test_get_system_summary_only_to_defaults_from_to_29_days_before(client: AsyncClient, auth_headers) -> None:
    body = await _get_summary(client, await auth_headers("admin"), {"to": "2001-03-31"})

    assert body["start_date"] == "2001-03-02"
    assert body["end_date"] == "2001-03-31"
    assert len(body["daily"]) == 30
    assert _daily_dates(body)[0] == "2001-03-02"
    assert _daily_dates(body)[-1] == "2001-03-31"
    assert date.fromisoformat(_daily_dates(body)[-1]) - date.fromisoformat(_daily_dates(body)[0]) == timedelta(29)


@pytest.mark.tc("SYSR-20")
async def test_openapi_system_summary_documents_utc_permission_and_object_schema(client: AsyncClient) -> None:
    res = await client.get("/openapi.json")

    assert res.status_code == 200
    operation = res.json()["paths"]["/api/v1/reports/system-summary"]["get"]
    assert "UTC" in operation["description"]
    assert "system_report:read" in operation["description"]
    query_names = {p["name"] for p in operation["parameters"] if p["in"] == "query"}
    assert {"from", "to"} <= query_names
    ref = operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"]
    assert ref.endswith("/SystemSummaryResponse")
    assert "Page" not in ref


async def _assert_permission_denied(client: AsyncClient, headers: dict[str, str]) -> None:
    res = await client.get(URL, headers=headers)
    assert res.status_code == 403, res.text
    error = res.json()["error"]
    assert set(error) == {"code", "message", "details", "request_id"}
    assert error["code"] == "permission_denied"


@pytest.mark.tc("SYSR-16")
async def test_get_system_summary_without_token_returns_401(client: AsyncClient) -> None:
    res = await client.get(URL)

    assert res.status_code == 401
    assert res.json()["error"]["code"] == "token_invalid"
    assert res.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.tc("SYSR-17")
async def test_get_system_summary_as_content_editor_returns_403(client: AsyncClient, auth_headers) -> None:
    await _assert_permission_denied(client, await auth_headers("editor"))


@pytest.mark.tc("SYSR-18")
async def test_get_system_summary_as_user_returns_403_not_422(client: AsyncClient, auth_headers) -> None:
    # 403 (không phải 422) chứng minh "/system-summary" không bị route "/{report_id}" bắt nhầm.
    await _assert_permission_denied(client, await auth_headers("demo"))


@pytest.mark.tc("SYSR-19")
async def test_get_system_summary_with_expired_editor_role_returns_403(client: AsyncClient, auth_headers) -> None:
    await _assert_permission_denied(client, await auth_headers("trainer"))


@pytest.mark.tc("SYSR-21")
async def test_list_reports_after_system_summary_route_returns_page(client: AsyncClient, auth_headers) -> None:
    res = await client.get("/api/v1/reports", headers=await auth_headers("demo"))

    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == {"data", "pagination"}
    assert isinstance(body["data"], list)
    assert {"has_more", "next_cursor"} <= set(body["pagination"])
    assert isinstance(body["pagination"]["has_more"], bool)


# ---------------------------------------------------------------------------
# SYSR-03..06: số liệu user và buổi tập, dữ liệu tự chèn ở tháng 3/2001
# ---------------------------------------------------------------------------

MARCH_2001 = {"from": "2001-03-01", "to": "2001-03-31"}
DEMO_ID = persona_id(3)
DELETED_ID = persona_id(14)
SQUAT_SLUG = "barbell-back-squat"


def _march(day: int, hour: int, minute: int = 0) -> datetime:
    """Mốc aware UTC trong tháng 3/2001 (asyncpg cần datetime, không nhận chuỗi cho timestamptz)."""
    return datetime(2001, 3, day, hour, minute, tzinfo=UTC)


def _daily_by_date(body: dict, key: str) -> dict[str, int | float]:
    return {item["date"]: item[key] for item in body["daily"]}


def _march_days_with(values: dict[str, int | float], default: int | float) -> dict[str, int | float]:
    days = [(date(2001, 3, 1) + timedelta(days=i)).isoformat() for i in range(31)]
    return {day: values.get(day, default) for day in days}


async def _use_vietnam_session_timezone(db: AsyncSession) -> None:
    # Đổi TimeZone của phiên DB (chỉ trong transaction test) để chứng minh ngày chia theo UTC, không theo phiên.
    await db.execute(text("SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh'"))


async def _insert_user(
    db: AsyncSession, status: str, created_at: datetime, deleted_at: datetime | None = None
) -> None:
    sql = text(
        "INSERT INTO auth.users (email, status, created_at, updated_at, deleted_at)"
        " VALUES (:email, CAST(:status AS auth.user_status), :created_at, :created_at, :deleted_at)"
    )
    params = {
        "email": f"sysr-{uuid.uuid4().hex[:12]}@example.com",
        "status": status,
        "created_at": created_at,
        "deleted_at": deleted_at,
    }
    await db.execute(sql, params)


async def _count_alive_users_by_status(db: AsyncSession) -> dict[str, int]:
    """SQL độc lập với crud, chạy trong cùng transaction; trạng thái vắng nhận 0."""
    sql = text("SELECT status::text AS status, count(*) AS n FROM auth.users WHERE deleted_at IS NULL GROUP BY status")
    rows = (await db.execute(sql)).mappings().all()
    counts = {row["status"]: int(row["n"]) for row in rows}
    return {status: counts.get(status, 0) for status in USER_STATUS_KEYS}


@pytest.mark.tc("SYSR-03")
async def test_get_system_summary_after_insert_users_by_status_matches_alive_users(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    headers = await auth_headers("admin")
    before = (await _get_summary(client, headers))["users"]

    await _insert_user(db, "locked", _march(5, 8))
    await _insert_user(db, "disabled", _march(5, 9), deleted_at=_march(6, 9))
    after = (await _get_summary(client, headers))["users"]

    assert after["by_status"] == await _count_alive_users_by_status(db)
    assert after["by_status"]["locked"] == before["by_status"]["locked"] + 1
    assert after["by_status"]["disabled"] == before["by_status"]["disabled"]
    assert after["total"] == sum(after["by_status"].values())
    assert after["total"] == before["total"] + 1


@pytest.mark.tc("SYSR-04")
async def test_get_system_summary_new_users_split_by_utc_day_excluding_deleted(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    await _use_vietnam_session_timezone(db)
    await _insert_user(db, "active", _march(10, 23, 30))
    await _insert_user(db, "active", _march(11, 0, 30))
    await _insert_user(db, "active", _march(10, 12), deleted_at=_march(12, 0))

    body = await _get_summary(client, await auth_headers("admin"), MARCH_2001)

    # Theo Asia/Ho_Chi_Minh cả hai user đều rơi vào ngày 11; theo UTC mỗi ngày 10 và 11 có một user.
    expected = _march_days_with({"2001-03-10": 1, "2001-03-11": 1}, 0)
    assert _daily_by_date(body, "new_users") == expected
    assert body["users"]["new_total"] == 2


@dataclass(frozen=True)
class _SessionSpec:
    """Một buổi tập chèn bằng SQL; mỗi hiệp là (set_type, reps, weight_kg, is_completed)."""

    user_id: str
    started_at: datetime
    ended_at: datetime
    sets: tuple[tuple[str, int, float, bool], ...]
    status: str = "completed"
    deleted_at: datetime | None = None


async def _squat_exercise_id(db: AsyncSession) -> int:
    exercise_id = await db.scalar(text("SELECT id FROM catalog.exercises WHERE slug = :slug"), {"slug": SQUAT_SLUG})
    assert exercise_id is not None, f"seed thiếu bài {SQUAT_SLUG}"
    return int(exercise_id)


async def _insert_session_row(db: AsyncSession, spec: _SessionSpec) -> str:
    sql = text(
        "INSERT INTO training.workout_sessions"
        " (user_id, name, status, started_at, ended_at, created_at, updated_at, deleted_at)"
        " VALUES (:user_id, 'SYSR test', CAST(:status AS training.session_status), :started_at, :ended_at,"
        " :started_at, :ended_at, :deleted_at) RETURNING id::text"
    )
    params = {
        "user_id": spec.user_id,
        "status": spec.status,
        "started_at": spec.started_at,
        "ended_at": spec.ended_at,
        "deleted_at": spec.deleted_at,
    }
    return str(await db.scalar(sql, params))


async def _insert_sets(db: AsyncSession, session_exercise_id: str, spec: _SessionSpec) -> list[int]:
    """Chèn các hiệp theo `spec`, trả `id` theo thứ tự `set_no`."""
    sql = text(
        "INSERT INTO training.exercise_sets"
        " (session_exercise_id, set_no, set_type, reps, weight_kg, completed_at, created_at, updated_at)"
        " VALUES (:seid, :set_no, CAST(:set_type AS training.set_type), :reps, :weight_kg, :completed_at, :at, :at)"
        " RETURNING id"
    )
    set_ids: list[int] = []
    for set_no, (set_type, reps, weight_kg, is_completed) in enumerate(spec.sets, start=1):
        params = {
            "seid": session_exercise_id,
            "set_no": set_no,
            "set_type": set_type,
            "reps": reps,
            "weight_kg": weight_kg,
            "completed_at": spec.started_at if is_completed else None,
            "at": spec.started_at,
        }
        set_ids.append(int(await db.scalar(sql, params)))
    return set_ids


async def _insert_session(db: AsyncSession, spec: _SessionSpec) -> list[int]:
    """Chèn buổi tập + một bài `barbell-back-squat` + các hiệp theo `spec`; trả `id` các hiệp."""
    session_id = await _insert_session_row(db, spec)
    session_exercise_id = await db.scalar(
        text(
            "INSERT INTO training.session_exercises (session_id, exercise_id, order_no, created_at, updated_at)"
            " VALUES (:sid, :eid, 1, :at, :at) RETURNING id::text"
        ),
        {"sid": session_id, "eid": await _squat_exercise_id(db), "at": spec.started_at},
    )
    return await _insert_sets(db, str(session_exercise_id), spec)


async def _insert_sysr05_sessions(db: AsyncSession) -> None:
    """Buổi (a) ngày 10: chỉ hiệp working đã xong tính volume (1000 kg); buổi (b) vắt qua nửa đêm UTC (400 kg)."""
    session_a_sets = (("working", 10, 100.0, True), ("warmup", 10, 20.0, True), ("working", 5, 100.0, False))
    await _insert_session(db, _SessionSpec(DEMO_ID, _march(10, 10), _march(10, 11), session_a_sets))
    session_b_sets = (("working", 8, 50.0, True),)
    await _insert_session(db, _SessionSpec(DEMO_ID, _march(10, 23, 30), _march(11, 0, 10), session_b_sets))


@pytest.mark.tc("SYSR-05")
async def test_get_system_summary_completed_sessions_grouped_by_utc_ended_day_with_view_volume(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    await _use_vietnam_session_timezone(db)
    await _insert_sysr05_sessions(db)

    body = await _get_summary(client, await auth_headers("admin"), MARCH_2001)

    volumes = _daily_by_date(body, "total_volume_kg")
    assert _daily_by_date(body, "completed_sessions") == _march_days_with({"2001-03-10": 1, "2001-03-11": 1}, 0)
    assert volumes == _march_days_with({"2001-03-10": 1000.0, "2001-03-11": 400.0}, 0.0)
    assert all(isinstance(value, float) for value in volumes.values())
    assert body["workouts"] == {"completed_sessions_total": 2, "total_volume_kg": 1400.0}
    assert isinstance(body["workouts"]["total_volume_kg"], float)


async def _insert_excluded_sessions(db: AsyncSession) -> None:
    """Ba buổi trong ngày 10 không được tính: abandoned, completed đã xoá mềm, completed của user đã xoá."""
    working_set = (("working", 10, 60.0, True),)
    excluded = (
        _SessionSpec(DEMO_ID, _march(10, 13), _march(10, 14), working_set, status="abandoned"),
        _SessionSpec(DEMO_ID, _march(10, 15), _march(10, 16), working_set, deleted_at=_march(10, 17)),
        _SessionSpec(DELETED_ID, _march(10, 18), _march(10, 19), working_set),
    )
    for spec in excluded:
        await _insert_session(db, spec)


@pytest.mark.tc("SYSR-06")
async def test_get_system_summary_excludes_abandoned_deleted_and_deleted_user_sessions(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    await _insert_sysr05_sessions(db)
    await _insert_excluded_sessions(db)

    body = await _get_summary(client, await auth_headers("admin"), MARCH_2001)

    assert _daily_by_date(body, "completed_sessions")["2001-03-10"] == 1
    assert _daily_by_date(body, "total_volume_kg")["2001-03-10"] == 1000.0
    assert _daily_by_date(body, "completed_sessions")["2001-03-11"] == 1
    assert body["workouts"] == {"completed_sessions_total": 2, "total_volume_kg": 1400.0}


# ---------------------------------------------------------------------------
# SYSR-07..08: lượt dùng AI, dữ liệu tự chèn ở tháng 3–4/2001
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class _VideoJobSpec:
    """Một job video chèn bằng SQL; `created_at` = `queued_at` để thoả ck_video_analysis_jobs_times."""

    status: str
    queued_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    error_message: str | None = None


async def _insert_demo_set(db: AsyncSession) -> int:
    """Một buổi tập completed của demo@ ngày 10/3/2001 với một hiệp working; trả `id` hiệp."""
    working_set = (("working", 5, 60.0, True),)
    set_ids = await _insert_session(db, _SessionSpec(DEMO_ID, _march(10, 7), _march(10, 7, 45), working_set))
    return set_ids[0]


async def _insert_pose_analysis(db: AsyncSession, set_id: int, mode: str, created_at: datetime) -> str:
    # Bản realtime_edge bắt buộc có analyzed_at (ck_pose_analyses_realtime_done); bản video chưa phân tích xong.
    analyzed_at = created_at if mode == "realtime_edge" else None
    sql = text(
        "INSERT INTO ai.pose_analyses (set_id, mode, model_name, model_version, analyzed_at, created_at, updated_at)"
        " VALUES (:set_id, CAST(:mode AS ai.analysis_mode), 'yolov8_pose', '8.2.0', :analyzed_at, :at, :at)"
        " RETURNING id::text"
    )
    params = {"set_id": set_id, "mode": mode, "analyzed_at": analyzed_at, "at": created_at}
    return str(await db.scalar(sql, params))


async def _insert_video_media(db: AsyncSession) -> str:
    sql = text(
        "INSERT INTO media.media_files (uploaded_by_user_id, bucket, object_key, mime_type, size_bytes,"
        " checksum_sha256, status)"
        " VALUES (:owner, 'smart-workout-media', :key, 'video/mp4', 1000, repeat('a', 64), 'available')"
        " RETURNING id::text"
    )
    return str(await db.scalar(sql, {"owner": DEMO_ID, "key": f"tests/sysr/{uuid.uuid4()}.mp4"}))


async def _insert_video_job(db: AsyncSession, set_id: int, spec: _VideoJobSpec) -> None:
    """Chèn một `pose_analysis` video_server riêng + video gốc (+ video kết quả nếu completed) + job."""
    pose_analysis_id = await _insert_pose_analysis(db, set_id, "video_server", spec.queued_at)
    result_media_id = await _insert_video_media(db) if spec.status == "completed" else None
    sql = text(
        "INSERT INTO ai.video_analysis_jobs (pose_analysis_id, source_video_media_id, result_video_media_id, status,"
        " queued_at, started_at, finished_at, error_message, created_at, updated_at)"
        " VALUES (:pa_id, :source_id, :result_id, CAST(:status AS util.job_status), :queued_at, :started_at,"
        " :finished_at, :error_message, :queued_at, :updated_at)"
    )
    params = {
        "pa_id": pose_analysis_id,
        "source_id": await _insert_video_media(db),
        "result_id": result_media_id,
        "status": spec.status,
        "queued_at": spec.queued_at,
        "started_at": spec.started_at,
        "finished_at": spec.finished_at,
        "error_message": spec.error_message,
        "updated_at": spec.finished_at or spec.queued_at,
    }
    await db.execute(sql, params)


async def _insert_equipment_scan(db: AsyncSession, user_id: str, scanned_at: datetime) -> None:
    sql = text(
        "INSERT INTO ai.equipment_scans (user_id, model_name, model_version, scanned_at)"
        " VALUES (:uid, 'yolov8_cls_gym', '1.0.0', :scanned_at)"
    )
    await db.execute(sql, {"uid": user_id, "scanned_at": scanned_at})


async def _insert_sysr07_ai_usage(db: AsyncSession) -> None:
    set_id = await _insert_demo_set(db)
    await _insert_pose_analysis(db, set_id, "realtime_edge", _march(10, 8))
    await _insert_video_job(db, set_id, _VideoJobSpec("queued", _march(10, 9)))
    await _insert_equipment_scan(db, DEMO_ID, _march(11, 1))
    # Lượt quét của user đã xoá mềm phải bị loại (spec §6 ý 8).
    await _insert_equipment_scan(db, DELETED_ID, _march(10, 5))


@pytest.mark.tc("SYSR-07")
async def test_get_system_summary_ai_usage_grouped_by_utc_day_without_double_count(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    await _insert_sysr07_ai_usage(db)

    body = await _get_summary(client, await auth_headers("admin"), MARCH_2001)

    assert _daily_by_date(body, "pose_analyses") == _march_days_with({"2001-03-10": 1}, 0)
    assert _daily_by_date(body, "video_jobs") == _march_days_with({"2001-03-10": 1}, 0)
    assert _daily_by_date(body, "equipment_scans") == _march_days_with({"2001-03-11": 1}, 0)
    ai_usage = body["ai_usage"]
    # Bản video_server không tính vào pose_analyses_total, chỉ tính qua video_jobs (spec §6 ý 10).
    assert ai_usage["pose_analyses_total"] == 1
    assert ai_usage["equipment_scans_total"] == 1
    assert ai_usage["video_jobs_total"] == 1


async def _insert_sysr08_video_jobs(db: AsyncSession) -> None:
    set_id = await _insert_demo_set(db)
    await _insert_video_job(db, set_id, _VideoJobSpec("queued", _march(12, 8)))
    failed = _VideoJobSpec(
        "failed", _march(13, 8), started_at=_march(13, 8, 5), finished_at=_march(13, 8, 10),
        error_message="Không phát hiện được người trong video",
    )
    await _insert_video_job(db, set_id, failed)
    april_at = datetime(2001, 4, 5, 8, tzinfo=UTC)
    completed = _VideoJobSpec(
        "completed", april_at, started_at=april_at + timedelta(minutes=1), finished_at=april_at + timedelta(minutes=5)
    )
    await _insert_video_job(db, set_id, completed)


@pytest.mark.tc("SYSR-08")
async def test_get_system_summary_video_jobs_by_status_counts_only_jobs_created_in_range(
    client: AsyncClient, db: AsyncSession, auth_headers
) -> None:
    await _insert_sysr08_video_jobs(db)

    body = await _get_summary(client, await auth_headers("admin"), MARCH_2001)

    ai_usage = body["ai_usage"]
    assert ai_usage["video_jobs_by_status"] == {
        "queued": 1, "processing": 0, "completed": 0, "failed": 1, "cancelled": 0,
    }
    # Job completed ngày 2001-04-05 nằm ngoài khoảng nên không được đếm.
    assert ai_usage["video_jobs_total"] == 2
    assert _daily_by_date(body, "video_jobs") == _march_days_with({"2001-03-12": 1, "2001-03-13": 1}, 0)
    assert ai_usage["pose_analyses_total"] == 0

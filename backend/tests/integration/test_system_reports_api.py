"""Integration test GET /api/v1/reports/system-summary (spec be-system-reports §5) trên PostgreSQL thật.

Số liệu tự chèn trong transaction của fixture `db` (rollback cuối test), đặt ở năm 2001 để không trùng seed.
"""

from datetime import UTC, date, datetime, timedelta

import pytest
from httpx import AsyncClient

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

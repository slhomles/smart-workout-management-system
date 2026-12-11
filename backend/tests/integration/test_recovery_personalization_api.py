"""Integration test cá nhân hoá phục hồi: bằng chứng theo nhóm cơ, hệ số k, gửi và lưu `personal_factor`.

Chạy trên PostgreSQL thật đã `alembic upgrade head`, mỗi test trong transaction rollback (fixture `db`).
Test case theo spec docs/features/be-recovery-personalization.md §5 (mã BERP-xx). Dữ liệu chèn cho newbie (…08).
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.schemas.recovery import RecoveryPredictionInput, RecoveryPredictionOutput
from app.services import recovery_ai_client
from tests.integration.test_recovery_base_v2_api import NEWBIE_ID, Set, WORK_5, _add_sets, _insert_session

SESSIONS = "/api/v1/workout-sessions"
T0 = datetime(2026, 10, 1, 10, 0, tzinfo=UTC)
GAP = timedelta(hours=48)
RPE6 = ("working", 5, 100.0, 6.0)  # RPE dưới 7: không tạo nhãn


async def _series(db, count: int, last_ended: datetime, last_sets: list[Set] | None = None) -> list[tuple[str, datetime]]:
    """SERIES(n, t_last): n buổi leg-extension cách nhau 48 giờ; buổi cuối dùng `last_sets` nếu có."""
    sessions = []
    for index in range(count):
        ended = last_ended - GAP * (count - 1 - index)
        session_id = await _insert_session(db, NEWBIE_ID, ended)
        sets = last_sets if last_sets is not None and index == count - 1 else [WORK_5]
        await _add_sets(db, session_id, "leg-extension", sets)
        sessions.append((session_id, ended))
    return sessions


async def _pred(db, session: tuple[str, datetime], hours: float, factor: float, code: str = "quads") -> None:
    """PRED(S, h, k): dự đoán cho nhóm cơ `code` của buổi S, hồi phục sau h giờ, hệ số k."""
    session_id, ended = session
    await db.execute(
        text(
            "INSERT INTO training.recovery_predictions (session_id, muscle_group_id, model_version, fatigue_score,"
            " recovered_at, personal_factor) SELECT :sid, mg.id, 'test-v2', 50, :recovered, :factor"
            " FROM catalog.muscle_groups mg WHERE mg.code = :code"
        ),
        {"sid": session_id, "recovered": ended + timedelta(hours=hours), "factor": factor, "code": code},
    )


async def _evidence(db) -> list[dict[str, Any]]:
    rows = await db.execute(
        text(
            "SELECT mg.code, e.session_id::text AS session_id, e.ratio::float AS ratio,"
            " e.evidence_log::float AS evidence_log FROM training.v_recovery_muscle_evidence e"
            " JOIN catalog.muscle_groups mg ON mg.id = e.muscle_group_id WHERE e.user_id = :uid"
        ),
        {"uid": NEWBIE_ID},
    )
    return [dict(row) for row in rows.mappings()]


async def _factors(db) -> dict[str, tuple[int, float]]:
    rows = await db.execute(
        text(
            "SELECT mg.code, f.evidence_count, f.personal_factor::float AS personal_factor"
            " FROM training.v_recovery_personal_factors f JOIN catalog.muscle_groups mg ON mg.id = f.muscle_group_id"
            " WHERE f.user_id = :uid"
        ),
        {"uid": NEWBIE_ID},
    )
    return {row.code: (row.evidence_count, row.personal_factor) for row in rows}


@pytest.mark.tc("BERP-01")
@pytest.mark.parametrize(("factor", "ratio", "evidence_log"), [
    pytest.param(1.00, 0.8, -0.2231, id="a-base-prediction"),
    pytest.param(1.25, 1.0, 0.0, id="b-personalised-prediction-scaled-back"),
])
async def test_evidence_recovered_label(db, factor: float, ratio: float, evidence_log: float):
    sessions = await _series(db, 4, T0, [("working", 4, 100.0, 8.0)])
    await _pred(db, sessions[2], 60, factor)
    assert await _evidence(db) == [
        {"code": "quads", "session_id": sessions[3][0], "ratio": ratio, "evidence_log": evidence_log},
    ]


@pytest.mark.tc("BERP-02")
async def test_evidence_not_recovered_label(db):
    sessions = await _series(db, 4, T0, [("working", 1, 100.0, 8.0)])
    await _pred(db, sessions[2], 40, 1.00)
    assert await _evidence(db) == [
        {"code": "quads", "session_id": sessions[3][0], "ratio": 1.2, "evidence_log": 0.3646},
    ]


@pytest.mark.tc("BERP-03")
@pytest.mark.parametrize(("last_sets", "predicted_index"), [
    pytest.param([("working", 4, 100.0, 8.0)], 1, id="latest-muscle-session-has-no-prediction"),
    pytest.param([("working", 3, 100.0, 8.0)], 2, id="uncertain-label"),
])
async def test_evidence_skipped(db, last_sets: list[Set], predicted_index: int):
    sessions = await _series(db, 4, T0, last_sets)
    await _pred(db, sessions[predicted_index], 60, 1.00)
    assert await _evidence(db) == []


@pytest.mark.tc("BERP-04")
@pytest.mark.parametrize(("count", "days_ago", "expected"), [
    pytest.param(7, 1, {"quads": (4, 0.91)}, id="a-four-labels"),
    pytest.param(5, 1, {"quads": (2, 1.0)}, id="b-below-three-labels"),
    pytest.param(7, 200, {}, id="c-outside-180-days"),
])
async def test_personal_factor_from_recent_evidence(db, count: int, days_ago: int, expected: dict):
    now = await db.scalar(text("SELECT now()"))
    for session in await _series(db, count, now - timedelta(days=days_ago)):
        await _pred(db, session, 60, 1.00)
    assert await _factors(db) == expected


class _CaptureAi:
    """Thay `recovery_ai_client.predict_recovery`: ghi payload, trả dự đoán cho mọi nhóm cơ đã gửi."""

    def __init__(self) -> None:
        self.calls: list[RecoveryPredictionInput] = []

    async def __call__(self, payload: RecoveryPredictionInput) -> RecoveryPredictionOutput:
        self.calls.append(payload)
        predictions = [{"muscle_group_id": load.muscle_group_id, "fatigue_score": 50.0,
                        "recovered_at": payload.trained_at + timedelta(hours=10)} for load in payload.muscle_loads]
        return RecoveryPredictionOutput.model_validate({"model_version": "test-v2", "predictions": predictions})


@pytest.fixture
def capture_ai(monkeypatch) -> _CaptureAi:
    capture = _CaptureAi()
    monkeypatch.setattr(recovery_ai_client, "predict_recovery", capture)
    return capture


async def _session_b(db, slugs: tuple[str, ...]) -> str:
    """Buổi B kết thúc lúc now(), mỗi bài trong `slugs` một set RPE 6 (không tạo nhãn mới); trả id."""
    session_b = await _insert_session(db, NEWBIE_ID, await db.scalar(text("SELECT now()")))
    for slug in slugs:
        await _add_sets(db, session_b, slug, [RPE6])
    return session_b


async def _sent_factors(db, payload: RecoveryPredictionInput) -> dict[str, float]:
    """`personal_factor` đã gửi AI, khoá theo `muscle_groups.code`."""
    codes = {row.id: row.code for row in await db.execute(text("SELECT id, code FROM catalog.muscle_groups"))}
    return {codes[load.muscle_group_id]: load.personal_factor for load in payload.muscle_loads}


async def _stored_factors(db, session_id: str) -> dict[str, float | None]:
    rows = await db.execute(
        text(
            "SELECT mg.code, rp.personal_factor::float AS personal_factor FROM training.recovery_predictions rp"
            " JOIN catalog.muscle_groups mg ON mg.id = rp.muscle_group_id WHERE rp.session_id = :sid"
        ),
        {"sid": session_id},
    )
    return {row.code: row.personal_factor for row in rows}


@pytest.mark.tc("BERP-05")
async def test_predict_sends_and_stores_personal_factor(client: AsyncClient, db, auth_headers, capture_ai):
    now = await db.scalar(text("SELECT now()"))
    for session in await _series(db, 7, now - timedelta(days=1)):
        await _pred(db, session, 60, 1.00)
    session_b = await _session_b(db, ("leg-extension", "barbell-bench-press"))
    res = await client.post(f"{SESSIONS}/{session_b}/predict-recovery", headers=await auth_headers("newbie"))
    assert res.status_code == 200, res.text
    sent = await _sent_factors(db, capture_ai.calls[-1])
    assert (sent["quads"], sent["chest"]) == (0.91, 1.0)
    stored = await _stored_factors(db, session_b)
    assert (stored["quads"], stored["chest"]) == (0.91, 1.0)


@pytest.mark.tc("BERP-06")
async def test_personal_factor_check_constraint(db):
    session = (await _series(db, 1, T0))[0]
    with pytest.raises(IntegrityError):
        async with db.begin_nested():
            await _pred(db, session, 60, 2.5)


@pytest.mark.tc("BERP-07")
async def test_predict_without_evidence_sends_factor_one(client: AsyncClient, db, auth_headers, capture_ai):
    session_b = await _session_b(db, ("leg-extension",))
    res = await client.post(f"{SESSIONS}/{session_b}/predict-recovery", headers=await auth_headers("newbie"))
    assert res.status_code == 200, res.text
    assert (await _sent_factors(db, capture_ai.calls[-1]))["quads"] == 1.0
    assert (await _stored_factors(db, session_b))["quads"] == 1.0

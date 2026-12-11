"""Integration test bộ nền phục hồi v2: `previous_trained_at` gửi AI, đường cong mũ, nhãn hiệu suất buổi sau.

Chạy trên PostgreSQL thật đã `alembic upgrade head`, mỗi test trong transaction rollback (fixture `db`).
Test case theo spec docs/features/be-recovery-base-v2.md §5 (mã BERB-xx). Dữ liệu buổi tập do test tự chèn
cho newbie (…08, persona trống), nên không lẫn với lịch sử seed của demo/power.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text

from app.schemas.recovery import RecoveryPredictionInput, RecoveryPredictionOutput
from app.services import recovery_ai_client

NEWBIE_ID = "5eed0000-0000-4000-8000-000000000008"
POWER_ID = "5eed0000-0000-4000-8000-000000000004"
SESSIONS = "/api/v1/workout-sessions"
MUSCLES = "/api/v1/recovery/muscle-groups"
# Mốc cố định cho chuỗi buổi của view nhãn: view không phụ thuộc now().
T0 = datetime(2026, 10, 1, 10, 0, tzinfo=UTC)
Set = tuple[str, int, float, float | None]  # (set_type, reps, weight_kg, rpe)
WORK_5 = ("working", 5, 100.0, 8.0)  # e1RM = 100 × (1 + 7/30) = 123,3


async def _insert_session(db, user_id: str, ended_at: datetime, deleted: bool = False) -> str:
    """Buổi `completed` kết thúc lúc `ended_at`, dài 1 giờ; trả id."""
    return await db.scalar(
        text(
            "INSERT INTO training.workout_sessions (user_id, name, status, started_at, ended_at, deleted_at)"
            " VALUES (:uid, 'Phục hồi v2 test', 'completed', CAST(:ended AS timestamptz) - interval '1 hour',"
            " CAST(:ended AS timestamptz), CASE WHEN CAST(:deleted AS boolean) THEN now() END) RETURNING id::text"
        ),
        {"uid": user_id, "ended": ended_at, "deleted": deleted},
    )


async def _add_sets(db, session_id: str, slug: str, sets: list[Set]) -> None:
    """Thêm bài `slug` vào buổi (thứ tự kế tiếp) với các hiệp đã hoàn thành lúc kết thúc buổi."""
    session_exercise = await db.scalar(
        text(
            "INSERT INTO training.session_exercises (session_id, exercise_id, order_no)"
            " SELECT :sid, e.id, coalesce((SELECT max(order_no) FROM training.session_exercises"
            " WHERE session_id = :sid), 0) + 1 FROM catalog.exercises e WHERE e.slug = :slug RETURNING id"
        ),
        {"sid": session_id, "slug": slug},
    )
    for set_no, (set_type, reps, weight, rpe) in enumerate(sets, start=1):
        await db.execute(
            text(
                "INSERT INTO training.exercise_sets"
                " (session_exercise_id, set_no, set_type, reps, weight_kg, rpe, completed_at)"
                " SELECT :seid, :no, CAST(:type AS training.set_type), :reps, :weight, :rpe, s.ended_at"
                " FROM training.workout_sessions s WHERE s.id = :sid"
            ),
            {"seid": session_exercise, "no": set_no, "type": set_type, "reps": reps, "weight": weight,
             "rpe": rpe, "sid": session_id},
        )


async def _session_with(db, user_id: str, ended_at: datetime, slugs: tuple[str, ...], deleted: bool = False) -> str:
    """Buổi có mỗi bài trong `slugs` một hiệp WORK_5."""
    session_id = await _insert_session(db, user_id, ended_at, deleted)
    for slug in slugs:
        await _add_sets(db, session_id, slug, [WORK_5])
    return session_id


async def _muscle_id(db, code: str) -> int:
    return await db.scalar(text("SELECT id FROM catalog.muscle_groups WHERE code = :code"), {"code": code})


async def _insert_prediction(db, session_id: str, code: str, recovered_at: datetime, version: str) -> None:
    await db.execute(
        text(
            "INSERT INTO training.recovery_predictions (session_id, muscle_group_id, model_version, fatigue_score,"
            " recovered_at) SELECT :sid, mg.id, :version, 50, :recovered FROM catalog.muscle_groups mg"
            " WHERE mg.code = :code"
        ),
        {"sid": session_id, "code": code, "version": version, "recovered": recovered_at},
    )


class _CaptureAi:
    """Thay `recovery_ai_client.predict_recovery`: ghi payload, trả kết quả rỗng hợp lệ."""

    def __init__(self) -> None:
        self.calls: list[RecoveryPredictionInput] = []

    async def __call__(self, payload: RecoveryPredictionInput) -> RecoveryPredictionOutput:
        self.calls.append(payload)
        return RecoveryPredictionOutput(model_version="recovery-test-v2", predictions=[])


async def _history_for_berb01(db, t: datetime) -> tuple[str, datetime]:
    """Buổi A (t − 3 ngày, ngực) và các buổi không được tính; trả (id buổi B, ended_at của A)."""
    a_ended = t - timedelta(days=3)
    await _session_with(db, NEWBIE_ID, a_ended, ("barbell-bench-press",))
    await _session_with(db, NEWBIE_ID, t - timedelta(days=1), ("barbell-bench-press",), deleted=True)
    await _session_with(db, POWER_ID, t - timedelta(days=1), ("barbell-bench-press", "leg-extension"))
    await _session_with(db, NEWBIE_ID, t + timedelta(hours=2), ("barbell-bench-press", "leg-extension"))
    session_b = await _session_with(db, NEWBIE_ID, t, ("barbell-bench-press", "leg-extension"))
    return session_b, a_ended


@pytest.mark.tc("BERB-01")
async def test_predict_recovery_sends_previous_trained_at(client: AsyncClient, db, auth_headers, monkeypatch):
    capture = _CaptureAi()
    monkeypatch.setattr(recovery_ai_client, "predict_recovery", capture)
    t = datetime.now(UTC).replace(microsecond=0) - timedelta(days=1)
    session_b, a_ended = await _history_for_berb01(db, t)
    res = await client.post(f"{SESSIONS}/{session_b}/predict-recovery", headers=await auth_headers("newbie"))
    assert res.status_code == 200, res.text
    assert len(capture.calls) == 1 and capture.calls[0].trained_at == t
    sent = {load.muscle_group_id: load.previous_trained_at for load in capture.calls[0].muscle_loads}
    assert sent[await _muscle_id(db, "chest")] == a_ended
    assert sent[await _muscle_id(db, "quads")] is None
    wire = capture.calls[0].model_dump(mode="json")["muscle_loads"]
    assert all("previous_trained_at" in load for load in wire)


@pytest.mark.tc("BERB-02")
async def test_fn_recovery_pct_follows_exponential_curve(db):
    trained = T0
    recovered = T0 + timedelta(hours=100)
    expected = {0: 0, 10: 27, 40: 74, 50: 82, 100: 100, -1: 0}
    for hours, pct in expected.items():
        value = await db.scalar(
            text("SELECT training.fn_recovery_pct(:t, :r, :at)"),
            {"t": trained, "r": recovered, "at": trained + timedelta(hours=hours)},
        )
        assert int(value) == pct, (hours, value)
    assert int(await db.scalar(text("SELECT training.fn_recovery_pct(:t, NULL, :t)"), {"t": trained})) == 100


@pytest.mark.tc("BERB-03")
async def test_heatmap_uses_exponential_curve(client: AsyncClient, db, auth_headers):
    now = await db.scalar(text("SELECT now()"))
    session_id = await _insert_session(db, NEWBIE_ID, now - timedelta(hours=40))
    await _insert_prediction(db, session_id, "chest", now + timedelta(hours=60), "test-v2")
    res = await client.get(MUSCLES, params={"limit": 100}, headers=await auth_headers("newbie"))
    assert res.status_code == 200, res.text
    chest = next(item for item in res.json()["data"] if item["muscle_code"] == "chest")
    assert (chest["recovery_pct"], chest["recovery_status"]) == (74, "recovering")


async def _series(db, last_sets: list[Set]) -> list[str]:
    """4 buổi leg-extension cách nhau 2 ngày: 3 buổi đầu WORK_5, buổi thứ tư `last_sets`; trả id theo thứ tự."""
    ids = []
    for index in range(4):
        session_id = await _insert_session(db, NEWBIE_ID, T0 + timedelta(days=2 * index))
        await _add_sets(db, session_id, "leg-extension", last_sets if index == 3 else [WORK_5])
        ids.append(session_id)
    return ids


async def _observations(db) -> dict[str, dict[str, Any]]:
    """Các dòng của view cho newbie, khoá theo session_id; số Decimal đổi sang float."""
    rows = await db.execute(
        text("SELECT * FROM training.v_recovery_performance_observations WHERE user_id = :uid"),
        {"uid": NEWBIE_ID},
    )
    result: dict[str, dict[str, Any]] = {}
    for row in rows.mappings():
        values = {key: (float(v) if key.endswith(("_kg", "_pct")) and v is not None else v) for key, v in row.items()}
        result[str(row["session_id"])] = values
    return result


def _pick(obj: dict, keys: tuple[str, ...]) -> dict:
    return {key: obj[key] for key in keys}


LABEL_KEYS = ("e1rm_kg", "ref_e1rm_kg", "ref_session_count", "change_pct", "recovered_threshold_pct", "recovery_label")


@pytest.mark.tc("BERB-04")
async def test_observation_view_labels_next_session_performance(db):
    last = [("working", 4, 100.0, 8.0), ("warmup", 5, 140.0, 8.0), ("working", 5, 140.0, 6.0)]
    ids = await _series(db, last)
    rows = await _observations(db)
    assert set(rows) == set(ids[1:])
    assert _pick(rows[ids[3]], LABEL_KEYS) == {
        "e1rm_kg": 120.0, "ref_e1rm_kg": 123.3, "ref_session_count": 3, "change_pct": -2.7,
        "recovered_threshold_pct": -5.0, "recovery_label": "recovered",
    }
    assert (str(rows[ids[3]]["prev_session_id"]), rows[ids[3]]["hours_since_prev"]) == (ids[2], 48.0)
    assert _pick(rows[ids[1]], ("ref_session_count", "change_pct", "recovery_label")) == {
        "ref_session_count": 1, "change_pct": None, "recovery_label": None,
    }
    assert rows[ids[3]]["predicted_recovery_pct"] is None


async def _set_profile(db, rank: int) -> None:
    await db.execute(
        text(
            "INSERT INTO body.user_body_profiles (user_id, date_of_birth, experience_level_id)"
            " SELECT :uid, DATE '1995-05-01', dl.id FROM catalog.difficulty_levels dl WHERE dl.rank = :rank"
        ),
        {"uid": NEWBIE_ID, "rank": rank},
    )


@pytest.mark.tc("BERB-05")
@pytest.mark.parametrize(
    ("rank", "reps", "expected"),
    [
        (2, 3, (116.7, -5.4, -5.0, "uncertain")),
        (1, 3, (116.7, -5.4, -8.0, "recovered")),
        (2, 1, (110.0, -10.8, -5.0, "not_recovered")),
    ],
)
async def test_observation_label_threshold_depends_on_profile(db, rank: int, reps: int, expected: tuple):
    await _set_profile(db, rank)
    ids = await _series(db, [("working", reps, 100.0, 8.0)])
    row = (await _observations(db))[ids[3]]
    assert _pick(row, ("e1rm_kg", "change_pct", "recovered_threshold_pct", "recovery_label")) == dict(
        zip(("e1rm_kg", "change_pct", "recovered_threshold_pct", "recovery_label"), expected, strict=True)
    )


@pytest.mark.tc("BERB-06")
async def test_observation_carries_predicted_recovery_at_next_session(db):
    ids = await _series(db, [("working", 4, 100.0, 8.0)])
    trained_3 = T0 + timedelta(days=4)
    await _insert_prediction(db, ids[2], "quads", trained_3 + timedelta(hours=100), "test-v2")
    row = (await _observations(db))[ids[3]]
    assert (row["predicted_recovery_pct"], row["prediction_model_version"]) == (80.0, "test-v2")


@pytest.mark.tc("BERB-07")
async def test_chest_base_recovery_hours_is_48(db):
    hours = await db.scalar(text("SELECT base_recovery_hours FROM catalog.muscle_groups WHERE code = 'chest'"))
    assert hours == 48

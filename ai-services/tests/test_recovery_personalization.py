"""Test hệ số cá nhân `personal_factor` (AIRZ-01–07; spec docs/features/ai-recovery-personalization.md §5).

Quy ước như ai-recovery-base-v2 §5: `T0`, `BODY` (= `_body`), `L2k` (= `_l2k`), OK-BODY, ERR. Giá trị mong đợi tính tay
theo công thức §6 ý 1, không gọi lại code đang test.
"""

import itertools
import json
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.contracts import MuscleLoad, RecoveryPredictionOutput
from app.recovery.heuristic import predict_recovery
from app.recovery.schemas import MuscleLoadRequest, RecoveryPredictRequest

PREDICT_PATH = "/recovery/predict"
T0 = "2026-11-27T01:00:00Z"
T0_UTC = datetime(2026, 11, 27, 1, 0, tzinfo=timezone.utc)
T0_MINUS_7D = "2026-11-20T01:00:00Z"
_UNSET = object()
AIRZ04_HEADERS = {"X-Request-ID": "req_airz0004"}


def _l2k(muscle_group_id: int, eff: float, rpe: float | None, base: int, reps: int = 40,
         prev: str | None = T0_MINUS_7D, k: Any = _UNSET) -> dict[str, Any]:
    """`L2(…)` của ai-recovery-base-v2 kèm `personal_factor = k`; `k=_UNSET` bỏ hẳn key."""
    load = {"muscle_group_id": muscle_group_id, "direct_sets": 4, "effective_sets": eff, "total_reps": reps,
            "weighted_volume_kg": 2000.0, "avg_rpe": rpe, "base_recovery_hours": base, "previous_trained_at": prev}
    if k is not _UNSET:
        load["personal_factor"] = k
    return load


def _doc(k: Any = _UNSET) -> dict[str, Any]:
    """Phần tử tải của ví dụ 06 §2.3 (có lịch sử 7 ngày), kèm `personal_factor` nếu có."""
    load = {"muscle_group_id": 1, "direct_sets": 4, "effective_sets": 5.5, "total_reps": 40,
            "weighted_volume_kg": 2400.0, "avg_rpe": 8.0, "base_recovery_hours": 72,
            "previous_trained_at": T0_MINUS_7D}
    if k is not _UNSET:
        load["personal_factor"] = k
    return load


def _body(loads: list[dict[str, Any]], trained_at: str = T0) -> dict[str, Any]:
    return {"session_id": "7c1e9a52-3b8d-4f60-a2e4-9d5b1c7f3a10", "user_id": "00000000-0000-0000-0000-000000000003",
            "trained_at": trained_at, "muscle_loads": loads}


def _predict_one(client: TestClient, load: dict[str, Any]) -> tuple[float, str]:
    """Gửi 1 phần tử tải, kiểm `200` + OK-BODY + `heuristic-v2`, trả (`fatigue_score`, `recovered_at`)."""
    res = client.post(PREDICT_PATH, json=_body([load]))
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == {"model_version", "predictions"} and body["model_version"] == "heuristic-v2"
    RecoveryPredictionOutput.model_validate(body)
    [prediction] = body["predictions"]
    assert prediction["recovered_at"].endswith("Z")
    return prediction["fatigue_score"], prediction["recovered_at"]


def _assert_validation_error(res: Any, field: str) -> None:
    assert res.status_code == 422, res.text
    assert set(res.json()) == {"error"}
    error = res.json()["error"]
    assert set(error) == {"code", "message", "details", "request_id"}
    assert (error["code"], error["request_id"]) == ("validation_error", "req_airz0004")
    assert res.headers["X-Request-ID"] == "req_airz0004" and "Traceback" not in res.text
    assert field in [detail["field"] for detail in error["details"]]


@pytest.mark.tc("AIRZ-01")
@pytest.mark.parametrize("k", [pytest.param(_UNSET, id="a-absent"), pytest.param(1.0, id="b-one")])
def test_predict_factor_one_or_absent_keeps_base_v2_result(client: TestClient, k: Any) -> None:
    assert _predict_one(client, _doc(k)) == (35.2, "2026-11-29T03:41:17Z")


@pytest.mark.tc("AIRZ-02")
@pytest.mark.parametrize(("load", "expected"), [
    pytest.param(_l2k(13, 4.0, 8.0, 60, k=0.91), (32.5, "2026-11-28T12:29:24Z"), id="a-faster-recovery"),
    pytest.param(_doc(1.5), (35.2, "2026-11-30T05:01:55Z"), id="b-slower-recovery"),
    pytest.param(_l2k(13, 4.0, 8.0, 60, k=0.5), (32.5, "2026-11-27T20:30:00Z"), id="c-lower-bound"),
])
def test_predict_factor_scales_hours_and_keeps_fatigue(client: TestClient, load: dict[str, Any],
                                                       expected: tuple[float, str]) -> None:
    assert _predict_one(client, load) == expected


@pytest.mark.tc("AIRZ-03")
def test_predict_factor_two_with_max_fatigue_reaches_time_limit(client: TestClient) -> None:
    load = _l2k(13, 64.0, 10.0, 168, prev=None, k=2.0)
    assert _predict_one(client, load) == (100.0, "2026-12-25T01:00:00Z")


@pytest.mark.tc("AIRZ-04")
@pytest.mark.parametrize("value", [
    pytest.param(0.49, id="a-below-0-5"),
    pytest.param(2.01, id="b-above-2"),
    pytest.param(None, id="c-null"),
    pytest.param("abc", id="d-not-number"),
])
def test_predict_invalid_personal_factor_returns_validation_error(client: TestClient, value: Any) -> None:
    res = client.post(PREDICT_PATH, json=_body([_l2k(13, 4.0, 8.0, 60, k=value)]), headers=AIRZ04_HEADERS)
    _assert_validation_error(res, "muscle_loads.0.personal_factor")


@pytest.mark.tc("AIRZ-04")
def test_predict_nan_personal_factor_returns_validation_error(client: TestClient) -> None:
    raw_body = json.dumps(_body([_l2k(13, 4.0, 8.0, 60, k=float("nan"))]))
    assert '"personal_factor": NaN' in raw_body

    res = client.post(PREDICT_PATH, content=raw_body, headers={"Content-Type": "application/json", **AIRZ04_HEADERS})

    _assert_validation_error(res, "muscle_loads.0.personal_factor")


def _seconds_after_t0(load: dict[str, Any]) -> tuple[float, float]:
    """(`fatigue_score`, số giây từ T0 tới `recovered_at`) khi gọi thẳng `predict_recovery`."""
    [prediction] = predict_recovery(RecoveryPredictRequest.model_validate(_body([load]))).predictions
    return prediction.fatigue_score, (prediction.recovered_at - T0_UTC).total_seconds()


@pytest.mark.tc("AIRZ-05")
def test_predict_factor_grid_scales_time_only() -> None:
    grid = itertools.product((0, 0.5, 3, 8, 12, 40), (None, 1.0, 6.5, 8.0, 9.5, 10.0), (12, 60, 168), (0, 40),
                             (None, T0_MINUS_7D))
    mismatches = []
    for eff, rpe, base, reps, prev in grid:
        results = {k: _seconds_after_t0(_l2k(1, eff, rpe, base, reps, prev, k)) for k in (0.5, 1.0, 2.0)}
        scores = {score for score, _ in results.values()}
        seconds = [results[k][1] for k in (0.5, 1.0, 2.0)]
        scaled_ok = all(abs(results[k][1] - k * results[1.0][1]) <= 1 for k in (0.5, 2.0))
        if len(scores) != 1 or not scaled_ok or seconds != sorted(seconds):
            mismatches.append((eff, rpe, base, reps, prev))
    assert mismatches == []


@pytest.mark.tc("AIRZ-06")
def test_module_load_model_matches_contract_with_optional_personal_factor() -> None:
    assert set(MuscleLoadRequest.model_fields) == set(MuscleLoad.model_fields)
    for model in (MuscleLoadRequest, MuscleLoad):
        field = model.model_fields["personal_factor"]
        assert (field.is_required(), field.default) == (False, 1.0)


@pytest.mark.tc("AIRZ-07")
def test_predict_trained_at_overflowing_new_time_limit_returns_validation_error(client: TestClient) -> None:
    # Cộng 336 giờ (giới hạn cũ) vẫn trong năm 9999, cộng 672 giờ thì vượt `datetime.max`.
    assert datetime(9999, 12, 10, tzinfo=timezone.utc) + timedelta(hours=336) < datetime.max.replace(tzinfo=timezone.utc)
    res = client.post(PREDICT_PATH, json=_body([_doc()], "9999-12-10T00:00:00Z"), headers=AIRZ04_HEADERS)
    _assert_validation_error(res, "trained_at")

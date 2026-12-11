"""Unit test cho thuật toán `heuristic-v2` (AIRP-10, AIRB-07) và việc đăng ký model `recovery` (AIRP-11, AIRB-08).

Quy ước theo spec docs/features/ai-recovery-predict.md §5 và ai-recovery-base-v2.md §5: `T0`, `BODY` (= `_body`),
`L` (= `_muscle_load`). UUID trong body là dữ liệu giả lập lấy từ ví dụ 06-ai-contracts.md §2.3.
"""

import copy
import itertools
from datetime import datetime, timedelta, timezone
from typing import Any, NamedTuple

import pytest
from fastapi.testclient import TestClient

from app.contracts import PredictedRecovery, RecoveryPredictionOutput
from app.core.models import registry
from app.recovery.heuristic import predict_recovery, register_recovery_model
from app.recovery.schemas import RecoveryPredictRequest

T0 = "2026-11-27T01:00:00Z"
T0_UTC = datetime(2026, 11, 27, 1, 0, tzinfo=timezone.utc)
T0_MINUS_7D = "2026-11-20T01:00:00Z"
DEFAULT_MUSCLE_GROUP_ID = 1

# Lưới AIRB-07 (spec ai-recovery-base-v2 §5).
EFFECTIVE_SETS_GRID = (0, 0.5, 3, 8, 12, 40)
AVG_RPE_GRID = (None, 1.0, 6.5, 8.0, 9.5, 10.0)
ORDERED_AVG_RPE = (1.0, 6.5, 8.0, 9.5, 10.0)
BASE_RECOVERY_HOURS_GRID = (12, 60, 168)
TOTAL_REPS_GRID = (0, 40)
PREVIOUS_TRAINED_AT_GRID = (None, T0_MINUS_7D)
GRID_SIZE = 6 * 6 * 3 * 2 * 2


class LoadCase(NamedTuple):
    """Các field của một phần tử tải mà `heuristic-v2` dùng khi tính (cộng `weighted_volume_kg` để kiểm ý (6))."""

    effective_sets: float
    avg_rpe: float | None
    base_recovery_hours: int
    total_reps: int = 40
    previous_trained_at: str | None = T0_MINUS_7D
    weighted_volume_kg: float = 2000.0


def _body(loads: list[dict[str, Any]], trained_at: str = T0) -> dict[str, Any]:
    return {"session_id": "7c1e9a52-3b8d-4f60-a2e4-9d5b1c7f3a10", "user_id": "00000000-0000-0000-0000-000000000003",
            "trained_at": trained_at, "muscle_loads": loads}


def _muscle_load(case: LoadCase, muscle_group_id: int = DEFAULT_MUSCLE_GROUP_ID) -> dict[str, Any]:
    return {"muscle_group_id": muscle_group_id, "direct_sets": 4, "effective_sets": case.effective_sets,
            "total_reps": case.total_reps, "weighted_volume_kg": case.weighted_volume_kg, "avg_rpe": case.avg_rpe,
            "base_recovery_hours": case.base_recovery_hours, "previous_trained_at": case.previous_trained_at}


def _predict_single(case: LoadCase, trained_at: str = T0) -> PredictedRecovery:
    request = RecoveryPredictRequest.model_validate(_body([_muscle_load(case)], trained_at))
    output = predict_recovery(request)
    assert output.model_version == "heuristic-v2"
    assert [prediction.muscle_group_id for prediction in output.predictions] == [DEFAULT_MUSCLE_GROUP_ID]
    return output.predictions[0]


def _adjacent_pairs(cases: list[LoadCase], field: str, ordered_values: tuple[Any, ...]) -> list[tuple[LoadCase, LoadCase]]:
    """Cặp tổ hợp chỉ khác nhau ở `field`, với giá trị liền kề tăng dần trong `ordered_values`."""
    return [(case, case._replace(**{field: higher}))
            for case in cases
            for lower, higher in itertools.pairwise(ordered_values)
            if getattr(case, field) == lower]


def _score_decreases(grid: dict[LoadCase, PredictedRecovery],
                     pairs: list[tuple[LoadCase, LoadCase]]) -> list[tuple[LoadCase, LoadCase]]:
    return [(lower, higher) for lower, higher in pairs if grid[higher].fatigue_score < grid[lower].fatigue_score]


@pytest.fixture(scope="module")
def grid_predictions() -> dict[LoadCase, PredictedRecovery]:
    """Kết quả `predict_recovery` cho đủ lưới tổ hợp của AIRB-07, mỗi tổ hợp gọi với 1 phần tử tải."""
    grid = itertools.product(EFFECTIVE_SETS_GRID, AVG_RPE_GRID, BASE_RECOVERY_HOURS_GRID, TOTAL_REPS_GRID,
                             PREVIOUS_TRAINED_AT_GRID)
    return {LoadCase(*values): _predict_single(LoadCase(*values)) for values in grid}


@pytest.mark.tc("AIRP-10")
def test_predict_recovery_doc_example_returns_locked_score_and_time() -> None:
    request = RecoveryPredictRequest.model_validate(_body([_muscle_load(LoadCase(5.5, 8.0, 72, 40, T0_MINUS_7D,
                                                                                  2400.0))]))

    output = predict_recovery(request)

    assert isinstance(output, RecoveryPredictionOutput)
    # m = 0,65 × (5,5/4)^0,25 = 0,7045 → 35,2 điểm; phục hồi 72 × 35,2/50 = 50,688 giờ (ví dụ 06 §2.3).
    assert output.model_dump(mode="json") == {
        "model_version": "heuristic-v2",
        "predictions": [{"muscle_group_id": 1, "fatigue_score": 35.2, "recovered_at": "2026-11-29T03:41:17Z"}],
    }


@pytest.mark.tc("AIRP-10")
def test_predict_recovery_multiple_loads_keeps_input_order_and_values() -> None:
    loads = [_muscle_load(LoadCase(4.0, 8.0, 60, previous_trained_at=None), 13),
             _muscle_load(LoadCase(2.4, None, 60, previous_trained_at=None), 1),
             _muscle_load(LoadCase(12.0, 10.0, 72, previous_trained_at=None), 7),
             _muscle_load(LoadCase(0.5, 8.0, 48, previous_trained_at=None), 20),
             _muscle_load(LoadCase(0.0, 8.0, 36), 22)]

    output = predict_recovery(RecoveryPredictRequest.model_validate(_body(loads)))

    assert output.model_dump(mode="json")["predictions"] == [
        {"muscle_group_id": 13, "fatigue_score": 48.8, "recovered_at": "2026-11-29T11:33:36Z"},
        {"muscle_group_id": 1, "fatigue_score": 42.9, "recovered_at": "2026-11-29T04:28:48Z"},
        {"muscle_group_id": 7, "fatigue_score": 100.0, "recovered_at": "2026-12-03T01:00:00Z"},
        {"muscle_group_id": 20, "fatigue_score": 34.1, "recovered_at": "2026-11-28T09:44:10Z"},
        # Đã quen bài (lịch sử 7 ngày): m = 0,65 × 0,7 = 0,455; 50 × m tính bằng float là 22,7499… nên làm tròn 22,7.
        {"muscle_group_id": 22, "fatigue_score": 22.7, "recovered_at": "2026-11-27T17:20:38Z"},
    ]


@pytest.mark.tc("AIRP-10", "AIRB-07")
def test_predict_recovery_any_grid_load_returns_score_in_range_with_one_decimal(
        grid_predictions: dict[LoadCase, PredictedRecovery]) -> None:
    scores = {case: prediction.fatigue_score for case, prediction in grid_predictions.items()}

    assert len(scores) == GRID_SIZE == 432
    assert [case for case, score in scores.items() if not 0 <= score <= 100] == []
    assert [case for case, score in scores.items() if round(score, 1) != score] == []
    assert max(scores.values()) == 100.0


@pytest.mark.tc("AIRB-07")
def test_predict_recovery_any_grid_load_recovers_within_quarter_to_double_base(
        grid_predictions: dict[LoadCase, PredictedRecovery]) -> None:
    earliest = {case: T0_UTC + timedelta(hours=0.25 * case.base_recovery_hours) for case in grid_predictions}
    latest = {case: T0_UTC + timedelta(hours=2 * case.base_recovery_hours) for case in grid_predictions}

    outside = [case for case, prediction in grid_predictions.items()
               if not earliest[case] <= prediction.recovered_at <= latest[case]]

    assert outside == []
    assert grid_predictions[LoadCase(40, 10.0, 168, 40, None)].recovered_at == latest[LoadCase(40, 10.0, 168, 40, None)]


@pytest.mark.tc("AIRP-10", "AIRB-07")
def test_predict_recovery_any_grid_load_returns_recovered_at_in_utc(
        grid_predictions: dict[LoadCase, PredictedRecovery]) -> None:
    not_utc = [case for case, prediction in grid_predictions.items()
               if prediction.recovered_at.utcoffset() != timedelta(0)]
    same_instant_in_plus_seven = _predict_single(LoadCase(4.0, 8.0, 60), "2026-11-27T08:00:00+07:00")

    assert not_utc == []
    assert same_instant_in_plus_seven.recovered_at.utcoffset() == timedelta(0)
    # Đã quen bài: m = 0,65 → 32,5 điểm, 39 giờ sau T0.
    assert same_instant_in_plus_seven.recovered_at == datetime(2026, 11, 28, 16, 0, tzinfo=timezone.utc)


@pytest.mark.tc("AIRB-07")
def test_predict_recovery_more_sets_or_higher_rpe_never_lowers_score(
        grid_predictions: dict[LoadCase, PredictedRecovery]) -> None:
    cases = list(grid_predictions)
    sets_pairs = _adjacent_pairs(cases, "effective_sets", EFFECTIVE_SETS_GRID)
    rpe_pairs = _adjacent_pairs(cases, "avg_rpe", ORDERED_AVG_RPE)

    # 5 cặp liền kề của effective_sets × 72 tổ hợp còn lại; 4 cặp của avg_rpe (không gồm null) × 72.
    assert (len(sets_pairs), len(rpe_pairs)) == (360, 288)
    assert _score_decreases(grid_predictions, sets_pairs) == []
    assert _score_decreases(grid_predictions, rpe_pairs) == []


@pytest.mark.tc("AIRB-07")
def test_predict_recovery_without_history_never_scores_lower_than_with_recent_history(
        grid_predictions: dict[LoadCase, PredictedRecovery]) -> None:
    pairs = [(case, case._replace(previous_trained_at=None))
             for case in grid_predictions if case.previous_trained_at is not None]

    assert len(pairs) == GRID_SIZE // 2
    assert [(recent, novel) for recent, novel in pairs
            if grid_predictions[novel].fatigue_score < grid_predictions[recent].fatigue_score] == []


@pytest.mark.tc("AIRB-07")
@pytest.mark.parametrize("case", [LoadCase(4.0, 8.0, 60), LoadCase(12.0, 10.0, 72, 40, None), LoadCase(0, None, 12, 0)])
def test_predict_recovery_weighted_volume_does_not_change_result(case: LoadCase) -> None:
    no_volume = _predict_single(case._replace(weighted_volume_kg=0.0))
    huge_volume = _predict_single(case._replace(weighted_volume_kg=100000.0))

    assert no_volume == huge_volume


@pytest.mark.tc("AIRP-11", "AIRB-08")
def test_register_recovery_model_called_twice_keeps_single_required_ready_entry() -> None:
    assert registry.models == {}

    register_recovery_model()
    assert registry.versions() == {"recovery": "heuristic-v2"}
    assert registry.models["recovery"].required is True
    state_after_first_call = copy.deepcopy(registry.models)

    register_recovery_model()

    assert registry.models == state_after_first_call
    assert registry.versions() == {"recovery": "heuristic-v2"}
    assert registry.models["recovery"].required is True


@pytest.mark.tc("AIRP-11", "AIRB-08")
def test_health_after_registering_recovery_model_returns_ok_with_version(client: TestClient) -> None:
    register_recovery_model()
    register_recovery_model()

    res = client.get("/health")

    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["models"] == {"recovery": "heuristic-v2"}

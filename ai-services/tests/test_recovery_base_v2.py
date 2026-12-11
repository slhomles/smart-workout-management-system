"""Test bộ nền `heuristic-v2` (AIRB-01–06, 09, 10; spec docs/features/ai-recovery-base-v2.md §5).

Quy ước: `T0`, `BODY` (= `_body`), `L2` (= `_l2`), OK-BODY, ERR như spec ai-recovery-predict §5. Giá trị mong đợi
tính tay theo công thức §6 ý 1, không gọi lại code đang test. AIRB-09 đọc `shared/constants/recovery-provenance.json`
(đường dẫn tính từ gốc repo) để giữ `params.py` khớp nguồn tài liệu.
"""

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.contracts import MuscleLoad, RecoveryPredictionOutput
from app.recovery import params
from app.recovery.heuristic import MODEL_VERSION
from app.recovery.schemas import REQUEST_EXAMPLE, MuscleLoadRequest

PREDICT_PATH = "/recovery/predict"
T0 = "2026-11-27T01:00:00Z"
T0_MINUS_7D = "2026-11-20T01:00:00Z"
PROVENANCE_PATH = Path(__file__).resolve().parents[2] / "shared" / "constants" / "recovery-provenance.json"
EVIDENCE_LEVELS = {"A", "B", "C"}
_UNSET = object()


def _l2(muscle_group_id: int, eff: float, rpe: float | None, base: int, reps: int = 40,
        prev: Any = T0_MINUS_7D) -> dict[str, Any]:
    """`L2(id, eff, rpe, base, reps=40, prev="T0-7d")` của spec; `prev=_UNSET` bỏ hẳn key."""
    load = {"muscle_group_id": muscle_group_id, "direct_sets": 4, "effective_sets": eff, "total_reps": reps,
            "weighted_volume_kg": 2000.0, "avg_rpe": rpe, "base_recovery_hours": base}
    if prev is not _UNSET:
        load["previous_trained_at"] = prev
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
    assert set(prediction) == {"muscle_group_id", "fatigue_score", "recovered_at"}
    assert prediction["recovered_at"].endswith("Z")
    return prediction["fatigue_score"], prediction["recovered_at"]


@pytest.mark.tc("AIRB-01")
@pytest.mark.parametrize(("prev", "expected"), [
    pytest.param(T0_MINUS_7D, (35.2, "2026-11-29T03:41:17Z"), id="a-history-7-days"),
    pytest.param(_UNSET, (52.8, "2026-11-30T05:01:55Z"), id="b-no-field-novel"),
])
def test_predict_contract_example_with_or_without_history(client: TestClient, prev: Any,
                                                          expected: tuple[float, str]) -> None:
    load = {**REQUEST_EXAMPLE["muscle_loads"][0]}
    load.pop("previous_trained_at")
    if prev is not _UNSET:
        load["previous_trained_at"] = prev
    assert _predict_one(client, load) == expected


@pytest.mark.tc("AIRB-02")
@pytest.mark.parametrize(("load", "expected"), [
    pytest.param(_l2(13, 4.0, 6.0, 60), (20.0, "2026-11-28T01:00:00Z"), id="a-rpe-6"),
    pytest.param(_l2(13, 4.0, 9.0, 60), (45.0, "2026-11-29T07:00:00Z"), id="b-rpe-9"),
    pytest.param(_l2(13, 4.0, None, 60), (32.5, "2026-11-28T16:00:00Z"), id="c-rpe-null-uses-8"),
    pytest.param(_l2(13, 4.0, 10.0, 72, reps=32), (50.0, "2026-11-30T01:00:00Z"), id="d-m-1-equals-base"),
])
def test_predict_rpe_factor(client: TestClient, load: dict[str, Any], expected: tuple[float, str]) -> None:
    assert _predict_one(client, load) == expected


@pytest.mark.tc("AIRB-03")
@pytest.mark.parametrize(("load", "expected"), [
    pytest.param(_l2(13, 4.0, 10.0, 48, reps=40), (60.0, "2026-11-29T10:36:00Z"), id="a-10-reps-per-set"),
    pytest.param(_l2(13, 4.0, 10.0, 48, reps=36), (50.0, "2026-11-29T01:00:00Z"), id="b-9-reps-per-set"),
    pytest.param(_l2(13, 4.0, 9.0, 48, reps=40), (45.0, "2026-11-28T20:12:00Z"), id="c-rpe-below-9-5"),
])
def test_predict_long_set_to_failure(client: TestClient, load: dict[str, Any], expected: tuple[float, str]) -> None:
    assert _predict_one(client, load) == expected


@pytest.mark.tc("AIRB-04")
@pytest.mark.parametrize(("prev", "expected"), [
    pytest.param("2026-10-31T01:00:00Z", (50.0, "2026-11-30T01:00:00Z"), id="a-27-days"),
    pytest.param("2026-10-30T01:00:00Z", (75.0, "2026-12-01T13:00:00Z"), id="b-exactly-28-days"),
    pytest.param(None, (75.0, "2026-12-01T13:00:00Z"), id="c-null"),
])
def test_predict_unaccustomed_muscle(client: TestClient, prev: str | None, expected: tuple[float, str]) -> None:
    assert _predict_one(client, _l2(13, 4.0, 10.0, 72, reps=32, prev=prev)) == expected


@pytest.mark.tc("AIRB-05")
def test_predict_multiplier_capped_at_two(client: TestClient) -> None:
    assert _predict_one(client, _l2(13, 64.0, 10.0, 72, prev=None)) == (100.0, "2026-12-03T01:00:00Z")


@pytest.mark.tc("AIRB-06")
@pytest.mark.parametrize(("prev", "expected_field"), [
    pytest.param("2026-11-27T01:00:01Z", "muscle_loads", id="a-after-trained-at"),
    pytest.param("2026-11-20T01:00:00", "muscle_loads.0.previous_trained_at", id="b-naive"),
    pytest.param("abc", "muscle_loads.0.previous_trained_at", id="c-invalid"),
])
def test_predict_invalid_previous_trained_at_returns_validation_error(
        client: TestClient, prev: str, expected_field: str) -> None:
    res = client.post(PREDICT_PATH, json=_body([_l2(13, 4.0, 8.0, 60, prev=prev)]),
                      headers={"X-Request-ID": "req_airb0006"})

    assert res.status_code == 422, res.text
    error = res.json()["error"]
    assert set(res.json()) == {"error"} and set(error) == {"code", "message", "details", "request_id"}
    assert (error["code"], error["request_id"]) == ("validation_error", "req_airb0006")
    assert res.headers["X-Request-ID"] == "req_airb0006" and "Traceback" not in res.text
    assert expected_field in [detail["field"] for detail in error["details"]]


@pytest.mark.tc("AIRB-06")
def test_predict_previous_trained_at_equal_to_trained_at_is_accepted(client: TestClient) -> None:
    # Ngay sát mốc ca (a): bằng `trained_at` là hợp lệ (không muộn hơn), khoảng cách 0 ngày nên đã quen bài.
    assert _predict_one(client, _l2(13, 4.0, 8.0, 60, prev=T0)) == (32.5, "2026-11-28T16:00:00Z")


def _provenance() -> dict[str, Any]:
    return json.loads(PROVENANCE_PATH.read_text(encoding="utf-8"))


def _used_ref_ids(node: Any) -> set[str]:
    """Mọi `ref_id` xuất hiện ở bất kỳ đâu trong provenance."""
    if isinstance(node, dict):
        found = {node["ref_id"]} if isinstance(node.get("ref_id"), str) else set()
        return found.union(*(_used_ref_ids(value) for value in node.values()))
    if isinstance(node, list):
        return set().union(*(_used_ref_ids(value) for value in node))
    return set()


def _evidence_items(node: Any) -> list[dict[str, Any]]:
    """Mọi mục có `evidence_level` (tham số, giờ nền, đường cong...)."""
    if isinstance(node, dict):
        own = [node] if "evidence_level" in node else []
        return own + [item for value in node.values() for item in _evidence_items(value)]
    if isinstance(node, list):
        return [item for value in node for item in _evidence_items(value)]
    return []


@pytest.mark.tc("AIRB-09")
def test_provenance_matches_params_and_model_version() -> None:
    provenance = _provenance()

    assert provenance["model_version"] == MODEL_VERSION
    for name, entry in provenance["params"].items():
        assert hasattr(params, name), name
        constant = getattr(params, name)
        if name == "RPE_FACTOR_POINTS":
            assert [list(point) for point in constant] == entry["value"]
        else:
            assert constant == entry["value"], name
    assert {name for name in vars(params) if name.isupper()} == set(provenance["params"])


@pytest.mark.tc("AIRB-09")
def test_provenance_references_and_evidence_levels_are_valid() -> None:
    provenance = _provenance()
    known_refs = set(provenance["references"])
    items = _evidence_items({key: value for key, value in provenance.items() if key != "evidence_levels"})

    assert _used_ref_ids(provenance) - known_refs == set()
    assert items and {item["evidence_level"] for item in items} <= EVIDENCE_LEVELS
    assert [item for item in items
            if item["evidence_level"] == "C" and item.get("literature") and not item.get("note")] == []


@pytest.mark.tc("AIRB-10")
def test_module_load_model_matches_contract_and_has_previous_trained_at() -> None:
    assert set(MuscleLoadRequest.model_fields) == set(MuscleLoad.model_fields)
    assert "previous_trained_at" in MuscleLoadRequest.model_fields
    assert MuscleLoadRequest.model_fields["previous_trained_at"].is_required() is False
    assert MuscleLoad.model_fields["previous_trained_at"].is_required() is False

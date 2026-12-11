"""Unit test cho nền tảng `app.eval.pose_accuracy`: hợp đồng C3 (`predictions`) và thống kê (`stats`)."""

from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_accuracy.predictions import (
    CONDITIONS,
    MODEL_ID_PATTERN,
    PRED_SCHEMA,
    PROTOCOLS,
    RUN_ID_PATTERN,
    WARMUP_CALLS,
    PredRecord,
    model_key,
    parse_pred_record,
    pred_file_name,
    read_predictions,
    run_dir,
    write_predictions,
)
from app.eval.pose_accuracy.stats import (
    CI,
    EXACT_MAX_CLUSTERS,
    SIGN_FLIP_MC_DRAWS,
    Comparison,
    bootstrap_ci,
    cluster_key,
    paired_compare,
)
from app.eval.pose_data.errors import EvalConfigError, EvalContractError

EXPECTED_PRED_FIELD_ORDER = [
    "schema",
    "run_id",
    "sample_id",
    "video_id",
    "frame_idx",
    "model_id",
    "condition",
    "protocol",
    "detected",
    "joints",
    "latency_ms",
    "is_warmup",
]

SAMPLE_MODEL_ID = "blazepose-full@0.10.14+5134a3aad27a"
YOLO_NOHASH_MODEL_ID = "yolov8n-pose@8.2.0+nohash"


def _sample_pred_dict(**overrides: Any) -> dict[str, Any]:
    joints = [[float(i * 10 + 1), float(i * 10 + 2), 0.9] for i in range(12)]
    record: dict[str, Any] = {
        "schema": PRED_SCHEMA,
        "run_id": "20261213-e1-base",
        "sample_id": "penn:0001:000000",
        "video_id": "0001",
        "frame_idx": 0,
        "model_id": SAMPLE_MODEL_ID,
        "condition": "clean",
        "protocol": "full_frame",
        "detected": True,
        "joints": joints,
        "latency_ms": 12.5,
        "is_warmup": False,
    }
    record.update(overrides)
    return record


# --- PKEV-04: bootstrap_ci theo cụm ------------------------------------------------------------------------------


@pytest.mark.tc("PKEV-04")
def test_bootstrap_ci_same_seed_is_deterministic_and_brackets_value() -> None:
    values_by_cluster = {
        "vid_01": [1.0, 1.0, 0.0],
        "vid_02": [0.0, 1.0, 0.0, 0.0],
        "vid_03": [1.0, 1.0, 1.0, 1.0, 1.0],
        "vid_04": [0.0, 0.0, 1.0, 0.0, 0.0, 1.0],
        "vid_05": [1.0, 0.0, 1.0, 1.0],
        "vid_06": [1.0, 1.0, 0.0, 1.0, 0.0],
    }

    first = bootstrap_ci(values_by_cluster, np.mean, n_boot=200, seed=42)
    second = bootstrap_ci(values_by_cluster, np.mean, n_boot=200, seed=42)
    reordered = dict(reversed(list(values_by_cluster.items())))
    from_reordered = bootstrap_ci(reordered, np.mean, n_boot=200, seed=42)
    different_seed = bootstrap_ci(values_by_cluster, np.mean, n_boot=200, seed=99)

    assert isinstance(first, CI)
    assert first == second == from_reordered
    assert first.insufficient is False
    assert first.value is not None and first.lo is not None and first.hi is not None
    assert first.lo <= first.value <= first.hi
    assert first.to_json_dict() == {"value": first.value, "lo": first.lo, "hi": first.hi}
    assert (different_seed.lo, different_seed.hi) != (first.lo, first.hi)


@pytest.mark.tc("PKEV-04")
def test_bootstrap_ci_single_cluster_or_empty_returns_insufficient() -> None:
    one_video = bootstrap_ci({"vid_01": [0.2, 0.4, 0.6], "empty_vid": []}, np.mean, n_boot=200, seed=0)
    assert one_video.insufficient is True
    assert one_video.value == pytest.approx(0.4)
    assert one_video.lo is None
    assert one_video.hi is None

    no_data = bootstrap_ci({"empty_vid": []}, np.mean, n_boot=200, seed=0)
    assert no_data == CI(value=None, lo=None, hi=None, insufficient=True)


# --- PKEV-05: paired_compare kiểm định đổi dấu -------------------------------------------------------------------


@pytest.mark.tc("PKEV-05")
def test_paired_compare_ten_positive_clusters_exact_sign_flip() -> None:
    a_scores = {f"vid_{i:02d}": 0.8 + 0.01 * i for i in range(10)}
    b_scores = {f"vid_{i:02d}": 0.6 + 0.005 * i for i in range(10)}
    # Cụm chỉ có ở một bên phải bị loại khỏi so sánh cặp.
    a_scores["only_in_a"] = 1.0
    b_scores["only_in_b"] = 0.0

    result = paired_compare(a_scores, b_scores, n_boot=500, seed=7)

    # Hiệu của 10 cụm là 0.2 + 0.005 * i (i = 0..9) -> trung bình = 0.2 + 0.005 * 4.5 = 0.2225.
    expected_mean = 0.2225
    assert (result.n_pairs, result.method, result.n_boot, result.seed) == (
        10,
        "sign_flip_exact",
        500,
        7,
    )
    assert result.mean_diff == pytest.approx(expected_mean)
    assert result.p_value == pytest.approx(2 / 1024)
    assert result.ci95 is not None
    assert result.ci95[0] <= expected_mean <= result.ci95[1]


@pytest.mark.tc("PKEV-05")
def test_paired_compare_identical_inputs_returns_zero_diff_and_unit_pvalue() -> None:
    scores = {f"vid_{i:02d}": 0.5 + 0.03 * i for i in range(10)}

    result = paired_compare(scores, dict(scores), n_boot=300, seed=3)

    assert result == Comparison(
        n_pairs=10,
        mean_diff=0.0,
        ci95=(0.0, 0.0),
        p_value=1.0,
        method="sign_flip_exact",
        n_boot=300,
        seed=3,
    )


def test_paired_compare_monte_carlo_branch_is_deterministic() -> None:
    a_scores = {f"vid_{i:02d}": 0.75 + 0.01 * (i % 4) for i in range(20)}
    b_scores = {f"vid_{i:02d}": 0.65 + 0.005 * (i % 3) for i in range(20)}

    first = paired_compare(a_scores, b_scores, n_boot=400, seed=11)
    second = paired_compare(a_scores, b_scores, n_boot=400, seed=11)

    assert (EXACT_MAX_CLUSTERS, SIGN_FLIP_MC_DRAWS, first.n_pairs, first.method) == (
        16,
        10_000,
        20,
        "sign_flip_monte_carlo",
    )
    assert first == second
    assert first.p_value is not None
    assert 0.0 < first.p_value <= 1.0
    assert first.ci95 is not None
    assert first.mean_diff is not None
    assert first.ci95[0] <= first.mean_diff <= first.ci95[1]


def test_stats_invalid_n_boot_raises_config_error() -> None:
    with pytest.raises(EvalConfigError):
        bootstrap_ci({"v1": [1.0], "v2": [2.0]}, np.mean, n_boot=0, seed=0)
    with pytest.raises(EvalConfigError):
        paired_compare({"v1": 1.0}, {"v1": 0.5}, n_boot=0, seed=0)


def test_paired_compare_zero_and_single_pair_edge_cases() -> None:
    empty = paired_compare({"a": 0.5}, {"b": 0.6}, n_boot=100, seed=0)
    assert empty == Comparison(
        n_pairs=0,
        mean_diff=None,
        ci95=None,
        p_value=None,
        method="sign_flip_exact",
        n_boot=100,
        seed=0,
    )

    single = paired_compare({"v1": 0.9}, {"v1": 0.4}, n_boot=100, seed=0)
    assert single.n_pairs == 1
    assert single.mean_diff == pytest.approx(0.5)
    assert single.ci95 is None
    assert single.p_value == 1.0
    assert single.method == "sign_flip_exact"


def test_cluster_key_prefers_video_id_and_falls_back_to_sample_id() -> None:
    assert cluster_key("0001", "penn:0001:000000") == "0001"
    assert cluster_key(None, "coco:000000123456:1") == "coco:000000123456:1"


# --- Hợp đồng C3: predictions.py ---------------------------------------------------------------------------------


def test_predictions_constants_match_contract() -> None:
    assert PRED_SCHEMA == "sw-pred/v1"
    assert PROTOCOLS == ("full_frame", "gt_crop")
    assert CONDITIONS == (
        "clean",
        "low_light",
        "motion_blur",
        "camera_shake",
        "occlusion",
        "combined_gym",
        "jpeg_q10",
        "downscale_0.5",
        "downscale_0.25",
    )
    assert WARMUP_CALLS == 10
    assert RUN_ID_PATTERN.fullmatch("20261213-e1-base") is not None
    assert MODEL_ID_PATTERN.fullmatch(SAMPLE_MODEL_ID) is not None
    assert MODEL_ID_PATTERN.fullmatch(YOLO_NOHASH_MODEL_ID) is not None


def test_write_and_read_predictions_roundtrip_preserves_records_and_order(tmp_path: Path) -> None:
    detected_rec = parse_pred_record({**_sample_pred_dict(), "ignored_extra": 123})
    undetected_rec = parse_pred_record(
        _sample_pred_dict(
            sample_id="coco:000000000001:0",
            video_id=None,
            frame_idx=None,
            model_id=YOLO_NOHASH_MODEL_ID,
            condition="low_light",
            protocol="gt_crop",
            detected=False,
            joints=None,
            latency_ms=None,
            is_warmup=True,
        )
    )
    assert list(detected_rec.to_json_dict().keys()) == EXPECTED_PRED_FIELD_ORDER
    assert list(undetected_rec.to_json_dict().keys()) == EXPECTED_PRED_FIELD_ORDER

    out_file = tmp_path / "preds.jsonl"
    write_predictions(out_file, [detected_rec, undetected_rec])
    loaded = read_predictions(out_file)

    assert loaded == [detected_rec, undetected_rec]
    assert isinstance(loaded[0], PredRecord)


@pytest.mark.parametrize(
    ("overrides", "expected_path"),
    [
        ({"schema": "sw-pred/v2"}, "schema"),
        ({"run_id": "AB"}, "run_id"),
        ({"sample_id": "  "}, "sample_id"),
        ({"video_id": 123}, "video_id"),
        ({"frame_idx": -1}, "frame_idx"),
        ({"model_id": "blazepose-full@0.10.14+short"}, "model_id"),
        ({"condition": "fog"}, "condition"),
        ({"protocol": "crop"}, "protocol"),
        ({"detected": 1}, "detected"),
        ({"joints": [[0.0, 0.0, 0.5]] * 11}, "joints"),
        ({"joints": [[0.0, 0.0]] + [[0.0, 0.0, 0.5]] * 11}, "joints[0]"),
        (
            {"joints": [[0.0, 0.0, 1.2]] + [[0.0, 0.0, 0.5]] * 11},
            "joints[0][2]",
        ),
        ({"detected": False}, "joints"),
        ({"detected": True, "joints": None}, "joints"),
        ({"latency_ms": -1}, "latency_ms"),
        ({"is_warmup": 1}, "is_warmup"),
    ],
)
def test_parse_pred_record_invalid_field_raises_contract_error_with_path(
    overrides: dict[str, Any], expected_path: str
) -> None:
    payload = _sample_pred_dict(**overrides)
    with pytest.raises(EvalContractError) as exc_info:
        parse_pred_record(payload)
    assert exc_info.value.path == expected_path


def test_model_key_pred_file_name_and_run_dir_helpers(tmp_path: Path) -> None:
    assert model_key(SAMPLE_MODEL_ID) == "blazepose-full"
    assert model_key(YOLO_NOHASH_MODEL_ID) == "yolov8n-pose"
    assert (
        pred_file_name(SAMPLE_MODEL_ID, "clean", "full_frame")
        == "pred-blazepose-full-clean-full_frame.jsonl"
    )

    target_dir = run_dir(tmp_path, "20261213-e1-base")
    assert target_dir == tmp_path / "runs" / "20261213-e1-base"
    assert not target_dir.exists()

    with pytest.raises(EvalConfigError):
        run_dir(tmp_path, "INVALID")
    with pytest.raises(EvalConfigError):
        model_key("missing-at-symbol")
    with pytest.raises(EvalConfigError):
        pred_file_name(SAMPLE_MODEL_ID, "fog", "full_frame")
    with pytest.raises(EvalConfigError):
        pred_file_name(SAMPLE_MODEL_ID, "clean", "crop")

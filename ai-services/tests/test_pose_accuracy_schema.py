"""Unit test cho độ trễ, hợp đồng C7 `sw-metrics/v1` và `sw-compare/v1` (PKEV-13)."""

import copy
import json
import math
from typing import Any

import pytest

from app.eval.pose_accuracy.agreement import score_angles
from app.eval.pose_accuracy.latency import LatencySummary, summarize_latency
from app.eval.pose_accuracy.metrics_keypoint import ScoreOptions, pair_with_gt, score_keypoints
from app.eval.pose_accuracy.metrics_schema import (
    COMPARE_METRICS,
    COMPARE_SCHEMA,
    COMPARE_UNIT,
    METRICS_SCHEMA,
    CompareMeta,
    MetricsHeader,
    build_compare,
    build_metrics,
    parse_compare,
    parse_metrics,
)
from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_accuracy.stats import METHOD_SIGN_FLIP_EXACT, paired_compare
from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.records import GtRecord
from app.video_worker.rules import load_pose_rules
from tests.pose_accuracy_fixtures import (
    DEFAULT_MODEL_ID,
    GtJoint,
    make_gt,
    make_pred,
    pred_joints_from_gt,
    torso_100_gt_joints,
)

FAST_OPTIONS = ScoreOptions(include_occluded=False, n_boot=50, seed=0)

EXPECTED_METRICS_KEYS = [
    "schema",
    "model_id",
    "dataset",
    "split",
    "condition",
    "protocol",
    "n_videos",
    "n_frames",
    "n_excluded_torso",
    "detection_rate",
    "pck",
    "pck_detected",
    "pck_fliptol",
    "n_flipped_frames",
    "pdj",
    "pck_per_joint",
    "nme",
    "nme_per_joint",
    "strata",
    "angles",
    "latency_ms",
]

EXPECTED_COMPARE_KEYS = [
    "schema",
    "metric",
    "unit",
    "a",
    "b",
    "n_pairs",
    "mean_diff",
    "ci95",
    "p_value",
    "method",
    "n_boot",
    "seed",
]


def _squat_joints_for_angle(knee_deg: float) -> list[GtJoint]:
    rad = math.radians(knee_deg)
    ankle_x = 160.0 + 100.0 * math.sin(rad)
    ankle_y = 260.0 - 100.0 * math.cos(rad)
    return torso_100_gt_joints({
        "left_knee": (100.0, 260.0, 2),
        "right_knee": (160.0, 260.0, 2),
        "left_ankle": (100.0, 360.0, 2),
        "right_ankle": (ankle_x, ankle_y, 2),
    })


def _make_sample_records() -> tuple[list[GtRecord], list[PredRecord]]:
    specs: list[tuple[str, float, float | None]] = [
        ("v1", 90.0, 92.0),
        ("v1", 110.0, 108.0),
        ("v2", 130.0, 133.0),
        ("v2", 150.0, 148.0),
    ]
    gts: list[GtRecord] = []
    preds: list[PredRecord] = []
    for idx, (vid, gt_deg, pred_deg) in enumerate(specs):
        gt = make_gt(
            _squat_joints_for_angle(gt_deg),
            video_id=vid,
            frame_idx=idx,
            exercise_slug="barbell-back-squat",
            view="side",
        )
        pred_joints = None if pred_deg is None else pred_joints_from_gt(_squat_joints_for_angle(pred_deg))
        gts.append(gt)
        preds.append(make_pred(gt, pred_joints, latency_ms=10.0 + idx * 5.0))
    return gts, preds


def _default_header() -> MetricsHeader:
    return MetricsHeader(
        model_id=DEFAULT_MODEL_ID,
        dataset="penn_action",
        split="test",
        condition="clean",
        protocol="full_frame",
    )


def _build_valid_metrics_payload() -> dict[str, Any]:
    gts, preds = _make_sample_records()
    pairs = pair_with_gt(gts, preds)
    keypoints = score_keypoints(pairs, FAST_OPTIONS)
    angles = score_angles(pairs, load_pose_rules(), FAST_OPTIONS)
    latency = summarize_latency(preds)
    return build_metrics(_default_header(), keypoints, angles, latency)


# --- PKEV-13: tóm tắt độ trễ bỏ 10 khung warm-up -----------------------------------------------------------------


def _make_fifteen_latency_preds() -> list[PredRecord]:
    gt_joints = torso_100_gt_joints()
    preds = [
        make_pred(
            make_gt(gt_joints, video_id="v1", frame_idx=idx),
            pred_joints_from_gt(gt_joints),
            latency_ms=1000.0,
            is_warmup=True,
        )
        for idx in range(10)
    ]
    for offset, ms in enumerate((10.0, 20.0, 30.0, 40.0, 50.0)):
        gt = make_gt(gt_joints, video_id="v2", frame_idx=offset)
        joints = None if offset == 0 else pred_joints_from_gt(gt_joints)
        preds.append(make_pred(gt, joints, latency_ms=ms, is_warmup=False))
    return preds


@pytest.mark.tc("PKEV-13")
def test_summarize_latency_fifteen_preds_ten_warmup_excludes_warmup_in_c7() -> None:
    summary = summarize_latency(_make_fifteen_latency_preds())

    expected_lat = {"p50": 30.0, "p95": pytest.approx(48.0), "mean": 30.0, "n": 5, "warmup_excluded": 10}
    assert summary == LatencySummary(p50=30.0, p95=pytest.approx(48.0), mean=30.0, n=5, warmup_excluded=10)
    assert [type(summary.p50), type(summary.p95), type(summary.mean)] == [float, float, float]

    gts, base_preds = _make_sample_records()
    pairs = pair_with_gt(gts, base_preds)
    metrics = build_metrics(
        _default_header(),
        score_keypoints(pairs, FAST_OPTIONS),
        score_angles(pairs, load_pose_rules(), FAST_OPTIONS),
        summary,
    )
    assert list(metrics["latency_ms"]) == ["p50", "p95", "mean", "n", "warmup_excluded"]
    assert metrics["latency_ms"] == expected_lat
    assert parse_metrics(metrics) == metrics


def test_summarize_latency_skips_null_and_handles_all_warmup() -> None:
    gt = make_gt(torso_100_gt_joints(), video_id="v1", frame_idx=0)
    joints = pred_joints_from_gt(torso_100_gt_joints())
    mixed = [
        make_pred(gt, joints, latency_ms=500.0, is_warmup=True),
        make_pred(gt, joints, latency_ms=None, is_warmup=False),
        make_pred(gt, joints, latency_ms=12.0, is_warmup=False),
        make_pred(gt, joints, latency_ms=28.0, is_warmup=False),
    ]
    result = summarize_latency(mixed)
    assert result == LatencySummary(p50=20.0, p95=pytest.approx(27.2), mean=20.0, n=2, warmup_excluded=1)

    all_warmup = [make_pred(gt, joints, latency_ms=99.0, is_warmup=True) for _ in range(3)]
    empty = summarize_latency(all_warmup)
    assert empty == LatencySummary(p50=None, p95=None, mean=None, n=0, warmup_excluded=3)


# --- Hợp đồng C7 sw-metrics/v1 ------------------------------------------------------------------------------------


def test_build_metrics_valid_inputs_matches_spec_key_order_and_ignores_extra() -> None:
    metrics = _build_valid_metrics_payload()

    assert metrics["schema"] == METRICS_SCHEMA
    assert list(metrics) == EXPECTED_METRICS_KEYS
    assert len(metrics["strata"]) >= 1
    assert len(metrics["angles"]) >= 1

    encoded = json.dumps(metrics)
    assert parse_metrics(json.loads(encoded)) == metrics

    with_extra = copy.deepcopy(metrics)
    with_extra["unexpected_root_key"] = "ignored"
    with_extra["latency_ms"]["extra_nested"] = 123
    assert parse_metrics(with_extra) == metrics


def _mutate_missing_latency(payload: dict[str, Any]) -> None:
    del payload["latency_ms"]


def _mutate_pck_out_of_range(payload: dict[str, Any]) -> None:
    payload["pck"]["torso"]["0.2"]["value"] = 1.5


def _mutate_pck_lo_gt_hi(payload: dict[str, Any]) -> None:
    payload["pck"]["bbox"]["0.05"] = {"value": 0.5, "lo": 0.8, "hi": 0.2}


def _mutate_missing_joint(payload: dict[str, Any]) -> None:
    del payload["pck_per_joint"]["torso"]["0.2"]["left_knee"]


def _mutate_stratum_insufficient(payload: dict[str, Any]) -> None:
    payload["strata"][0]["insufficient"] = "yes"


def _mutate_angle_loa_len(payload: dict[str, Any]) -> None:
    payload["angles"][0]["loa"] = [1.0, 2.0, 3.0]


def _mutate_angle_fit_slope(payload: dict[str, Any]) -> None:
    payload["angles"][0]["fit"]["slope"] = "x"


def _mutate_latency_n_neg(payload: dict[str, Any]) -> None:
    payload["latency_ms"]["n"] = -1


def _mutate_wrong_schema(payload: dict[str, Any]) -> None:
    payload["schema"] = "sw-metrics/v2"


def _mutate_unknown_condition(payload: dict[str, Any]) -> None:
    payload["condition"] = "fog"


def _mutate_pck_half_null_ci(payload: dict[str, Any]) -> None:
    payload["pck"]["torso"]["0.1"] = {"value": 0.5, "lo": None, "hi": 0.6}


@pytest.mark.parametrize(
    ("mutator", "expected_path"),
    [
        (_mutate_missing_latency, "latency_ms"),
        (_mutate_pck_out_of_range, "pck.torso.0.2.value"),
        (_mutate_pck_lo_gt_hi, "pck.bbox.0.05.lo"),
        (_mutate_pck_half_null_ci, "pck.torso.0.1.lo"),
        (_mutate_missing_joint, "pck_per_joint.torso.0.2.left_knee"),
        (_mutate_stratum_insufficient, "strata[0].insufficient"),
        (_mutate_angle_loa_len, "angles[0].loa"),
        (_mutate_angle_fit_slope, "angles[0].fit.slope"),
        (_mutate_latency_n_neg, "latency_ms.n"),
        (_mutate_wrong_schema, "schema"),
        (_mutate_unknown_condition, "condition"),
    ],
)
def test_parse_metrics_invalid_field_raises_contract_error_with_path(
    mutator: Any,
    expected_path: str,
) -> None:
    payload = copy.deepcopy(_build_valid_metrics_payload())
    mutator(payload)

    with pytest.raises(EvalContractError) as exc_info:
        parse_metrics(payload)
    assert exc_info.value.path == expected_path


# --- Hợp đồng so sánh cặp sw-compare/v1 --------------------------------------------------------------------------


def test_build_compare_paired_clusters_follows_contract() -> None:
    a_scores = {f"v{idx:02d}": 0.9 for idx in range(10)}
    b_scores = {f"v{idx:02d}": 0.8 for idx in range(10)}
    comparison = paired_compare(a_scores, b_scores, n_boot=100, seed=0)
    meta = CompareMeta(
        metric="pck_torso@0.2",
        a="20261213-e1/pred-blazepose-clean-full_frame.jsonl",
        b="20261213-e1/pred-yolo-clean-full_frame.jsonl",
    )

    payload = build_compare(comparison, meta)

    assert (payload["schema"], payload["unit"], payload["method"]) == (
        COMPARE_SCHEMA,
        COMPARE_UNIT,
        METHOD_SIGN_FLIP_EXACT,
    )
    assert list(payload) == EXPECTED_COMPARE_KEYS
    assert isinstance(payload["ci95"], list)
    assert len(payload["ci95"]) == 2
    assert parse_compare(payload) == payload


def test_build_compare_empty_overlap_returns_null_stats() -> None:
    meta = CompareMeta(
        metric="pck_torso@0.2",
        a="20261213-e1/pred-a.jsonl",
        b="20261213-e1/pred-b.jsonl",
    )
    empty_cmp = paired_compare({"v1": 0.9}, {"v2": 0.8}, n_boot=50, seed=0)
    payload = build_compare(empty_cmp, meta)

    assert (payload["n_pairs"], payload["mean_diff"], payload["ci95"], payload["p_value"]) == (
        0,
        None,
        None,
        None,
    )
    assert parse_compare(payload) == payload


def test_build_compare_unknown_metric_raises_config_error() -> None:
    assert COMPARE_METRICS == ("pck_torso@0.2", "pck_bbox@0.2", "nme_torso")
    comparison = paired_compare({"v1": 0.9, "v2": 0.8}, {"v1": 0.7, "v2": 0.6}, n_boot=50, seed=0)
    bad_meta = CompareMeta(metric="unknown_metric", a="run/a.jsonl", b="run/b.jsonl")

    with pytest.raises(EvalConfigError):
        build_compare(comparison, bad_meta)


@pytest.mark.parametrize(
    ("field", "bad_value", "expected_path"),
    [
        ("unit", "frame", "unit"),
        ("ci95", [2.0, 1.0], "ci95"),
        ("p_value", 1.5, "p_value"),
        ("method", "t_test", "method"),
    ],
)
def test_parse_compare_invalid_field_raises_contract_error_with_path(
    field: str,
    bad_value: Any,
    expected_path: str,
) -> None:
    comparison = paired_compare(
        {"v1": 0.9, "v2": 0.85, "v3": 0.8},
        {"v1": 0.7, "v2": 0.75, "v3": 0.7},
        n_boot=50,
        seed=0,
    )
    payload = build_compare(comparison, CompareMeta(metric="nme_torso", a="run/a.jsonl", b="run/b.jsonl"))
    payload[field] = bad_value

    with pytest.raises(EvalContractError) as exc_info:
        parse_compare(payload)
    assert exc_info.value.path == expected_path

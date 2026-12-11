"""Hợp đồng C7 `sw-metrics/v1` và so sánh cặp `sw-compare/v1`: dựng payload và parser (spec §2.9)."""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from app.eval.pose_accuracy.agreement import AngleAgreement
from app.eval.pose_accuracy.contract_checks import (
    expect_ci,
    expect_exact_str,
    expect_nullable_number,
    expect_nullable_pair,
)
from app.eval.pose_accuracy.latency import LatencySummary
from app.eval.pose_accuracy.metrics_blocks import (
    parse_angles,
    parse_latency,
    parse_nme,
    parse_nme_per_joint,
    parse_pck_matrix,
    parse_pck_per_joint,
    parse_strata,
)
from app.eval.pose_accuracy.metrics_keypoint import KeypointMetrics
from app.eval.pose_accuracy.predictions import CONDITIONS, MODEL_ID_PATTERN, PROTOCOLS
from app.eval.pose_accuracy.stats import (
    METHOD_SIGN_FLIP_EXACT,
    METHOD_SIGN_FLIP_MC,
    Comparison,
)
from app.eval.pose_data.checks import (
    expect_enum,
    expect_int,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.records import GT_DATASETS, GT_SPLITS

METRICS_SCHEMA = "sw-metrics/v1"
COMPARE_SCHEMA = "sw-compare/v1"
COMPARE_UNIT = "video"
COMPARE_METRICS: tuple[str, ...] = ("pck_torso@0.2", "pck_bbox@0.2", "nme_torso")
COMPARE_METHODS: tuple[str, ...] = (METHOD_SIGN_FLIP_EXACT, METHOD_SIGN_FLIP_MC)


@dataclass(frozen=True)
class MetricsHeader:
    """Siêu dữ liệu định danh tổ hợp đánh giá cho một file C7 `sw-metrics/v1`."""

    model_id: str
    dataset: str
    split: str
    condition: str
    protocol: str


@dataclass(frozen=True)
class CompareMeta:
    """Thông tin phép so sánh cặp giữa hai bộ dự đoán `a` và `b` trên một `metric`."""

    metric: str
    a: str
    b: str


def _parse_model_id(value: object, path: str) -> str:
    text = expect_str(value, path)
    if MODEL_ID_PATTERN.fullmatch(text) is None:
        fail(path, "phải có dạng <tên>@<phiên bản>+<sha12|nohash>")
    return text


def _parse_metrics_header(raw: dict[str, object]) -> dict[str, str]:
    return {
        "schema": expect_exact_str(require_key(raw, "schema"), METRICS_SCHEMA, "schema"),
        "model_id": _parse_model_id(require_key(raw, "model_id"), "model_id"),
        "dataset": expect_enum(require_key(raw, "dataset"), GT_DATASETS, "dataset"),
        "split": expect_enum(require_key(raw, "split"), GT_SPLITS, "split"),
        "condition": expect_enum(require_key(raw, "condition"), CONDITIONS, "condition"),
        "protocol": expect_enum(require_key(raw, "protocol"), PROTOCOLS, "protocol"),
    }


def parse_metrics(obj: object) -> dict[str, Any]:
    """Kiểm cấu trúc C7 `sw-metrics/v1`; trả dict mới đúng thứ tự khoá spec §2.9, bỏ qua key lạ."""
    raw = expect_object(obj, "")
    header = _parse_metrics_header(raw)
    return {
        **header,
        "n_videos": expect_int(require_key(raw, "n_videos"), "n_videos", min_value=0),
        "n_frames": expect_int(require_key(raw, "n_frames"), "n_frames", min_value=0),
        "n_excluded_torso": expect_int(
            require_key(raw, "n_excluded_torso"), "n_excluded_torso", min_value=0
        ),
        "detection_rate": expect_ci(
            require_key(raw, "detection_rate"), "detection_rate", min_value=0.0, max_value=1.0
        ),
        "pck": parse_pck_matrix(require_key(raw, "pck"), "pck"),
        "pck_detected": parse_pck_matrix(require_key(raw, "pck_detected"), "pck_detected"),
        "pck_fliptol": parse_pck_matrix(require_key(raw, "pck_fliptol"), "pck_fliptol"),
        "n_flipped_frames": expect_int(
            require_key(raw, "n_flipped_frames"), "n_flipped_frames", min_value=0
        ),
        "pdj": expect_ci(require_key(raw, "pdj"), "pdj", min_value=0.0, max_value=1.0),
        "pck_per_joint": parse_pck_per_joint(require_key(raw, "pck_per_joint"), "pck_per_joint"),
        "nme": parse_nme(require_key(raw, "nme"), "nme"),
        "nme_per_joint": parse_nme_per_joint(require_key(raw, "nme_per_joint"), "nme_per_joint"),
        "strata": parse_strata(require_key(raw, "strata"), "strata"),
        "angles": parse_angles(require_key(raw, "angles"), "angles"),
        "latency_ms": parse_latency(require_key(raw, "latency_ms"), "latency_ms"),
    }


def build_metrics(
    header: MetricsHeader,
    keypoints: KeypointMetrics,
    angles: Sequence[AngleAgreement],
    latency: LatencySummary,
) -> dict[str, Any]:
    """Gộp header, chỉ số khớp, đồng thuận góc và độ trễ thành payload C7 đã kiểm hợp lệ."""
    payload: dict[str, Any] = {
        "schema": METRICS_SCHEMA,
        "model_id": header.model_id,
        "dataset": header.dataset,
        "split": header.split,
        "condition": header.condition,
        "protocol": header.protocol,
        **keypoints.to_json_dict(),
        "angles": [angle.to_json_dict() for angle in angles],
        "latency_ms": latency.to_json_dict(),
    }
    return parse_metrics(payload)


def parse_compare(obj: object) -> dict[str, Any]:
    """Kiểm cấu trúc `sw-compare/v1`; trả dict mới đúng thứ tự khoá spec §2.9, bỏ qua key lạ."""
    raw = expect_object(obj, "")
    return {
        "schema": expect_exact_str(require_key(raw, "schema"), COMPARE_SCHEMA, "schema"),
        "metric": expect_enum(require_key(raw, "metric"), COMPARE_METRICS, "metric"),
        "unit": expect_exact_str(require_key(raw, "unit"), COMPARE_UNIT, "unit"),
        "a": expect_str(require_key(raw, "a"), "a"),
        "b": expect_str(require_key(raw, "b"), "b"),
        "n_pairs": expect_int(require_key(raw, "n_pairs"), "n_pairs", min_value=0),
        "mean_diff": expect_nullable_number(require_key(raw, "mean_diff"), "mean_diff"),
        "ci95": expect_nullable_pair(require_key(raw, "ci95"), "ci95"),
        "p_value": expect_nullable_number(
            require_key(raw, "p_value"), "p_value", min_value=0.0, max_value=1.0
        ),
        "method": expect_enum(require_key(raw, "method"), COMPARE_METHODS, "method"),
        "n_boot": expect_int(require_key(raw, "n_boot"), "n_boot", min_value=1),
        "seed": expect_int(require_key(raw, "seed"), "seed", min_value=0),
    }


def build_compare(comparison: Comparison, meta: CompareMeta) -> dict[str, Any]:
    """Dựng payload `sw-compare/v1` từ `Comparison` và `CompareMeta`, kiểm hợp lệ trước khi trả."""
    if meta.metric not in COMPARE_METRICS:
        raise EvalConfigError(
            f'metric so sánh không hợp lệ: "{meta.metric}" (chỉ nhận {", ".join(COMPARE_METRICS)})'
        )
    payload: dict[str, Any] = {
        "schema": COMPARE_SCHEMA,
        "metric": meta.metric,
        "unit": COMPARE_UNIT,
        "a": meta.a,
        "b": meta.b,
        "n_pairs": comparison.n_pairs,
        "mean_diff": comparison.mean_diff,
        "ci95": None if comparison.ci95 is None else list(comparison.ci95),
        "p_value": comparison.p_value,
        "method": comparison.method,
        "n_boot": comparison.n_boot,
        "seed": comparison.seed,
    }
    return parse_compare(payload)

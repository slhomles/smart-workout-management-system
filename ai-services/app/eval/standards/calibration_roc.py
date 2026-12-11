"""Hiệu chỉnh ngưỡng theo ROC trên tập EC3D train đã chiếu nghiêng (spec ai-pose-standards-v3 §2.6)."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from app.eval.pose_accuracy import angles, stats
from app.eval.pose_accuracy.angles import Measurement
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import SW12_COUNT, sw12_to_coco17
from app.eval.standards import roc
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.projection import CameraSpec, build_body_frame, project_2d
from app.eval.standards.provenance_model import expected_items
from app.video_worker.geometry import round_half_up
from app.video_worker.rules import PoseRules

ROC_DATASET = "ec3d"
ROC_SPLIT = "train"
EC3D_UP_AXIS = 2
DEFAULT_BOOT_DRAWS = 1000
DEFAULT_BOOT_SEED = 0
FLOAT_DIGITS = 4

FEATURE_MIN = "min"
FEATURE_MAX = "max"
FEATURE_MIN_BOTH_SIDES = "min_both_sides"

_SIDE_CAMERA = CameraSpec(0.0, 0.0)


@dataclass(frozen=True)
class RocTask:
    """Đặc tả một tác vụ hiệu chỉnh ROC ánh xạ nhãn lỗi EC3D sang mục luật và field ngưỡng."""

    act: str
    positive_label: str
    exercise_slug: str
    item_key: str
    field: str
    feature: str
    direction: str
    approximate: bool = False


# Bảng 6 dòng chuẩn từ spec §2.6.
ROC_TASKS: tuple[RocTask, ...] = (
    RocTask("SQUAT", "not_low_enough", "barbell-back-squat", "SQUAT_SHALLOW_DEPTH", "partial_deg", FEATURE_MIN, "greater", False),
    RocTask("SQUAT", "front_bent", "barbell-back-squat", "SQUAT_BACK_ROUNDING", "min_deg", FEATURE_MIN, "less", False),
    RocTask("SQUAT", "front_bent", "goblet-squat", "GOBLET_TORSO_LEAN", "max_deg", FEATURE_MAX, "greater", False),
    RocTask("Lunges", "not_low_enough", "walking-lunge", "rep", "flexed_deg", FEATURE_MIN_BOTH_SIDES, "greater", False),
    RocTask("Plank", "arched_back", "plank", "PLANK_HIP_SAG", "min_deg", FEATURE_MIN, "less", False),
    RocTask("Plank", "hunch_back", "plank", "PLANK_HIP_PIKE", "max_deg", FEATURE_MAX, "greater", True),
)

# Các nhãn EC3D không có check góc quay nghiêng tương ứng (cố định theo nhãn có thật trong EC3D).
UNCOVERED_EC3D_LABELS: tuple[tuple[str, str], ...] = (
    ("Lunges", "knee_passes_toe"),
    ("SQUAT", "feet_too_wide"),
    ("SQUAT", "knees_inward"),
)

ROC_TASK_BY_KEY: Mapping[tuple[str, str, str], RocTask] = {
    (task.exercise_slug, task.item_key, task.field): task for task in ROC_TASKS
}


def round4(value: float) -> float:
    """Làm tròn nửa lên tới 4 chữ số thập phân để JSON tất định."""
    return round_half_up(float(value), FLOAT_DIGITS)


def _project_pose17(frame3d: np.ndarray) -> np.ndarray | None:
    body_frame = build_body_frame(frame3d, up_axis=EC3D_UP_AXIS)
    if body_frame is None:
        return None
    pts2d = project_2d(frame3d, body_frame, _SIDE_CAMERA)
    if pts2d is None:
        return None
    sw12 = np.column_stack((pts2d, np.ones(SW12_COUNT, dtype=np.float64)))
    return sw12_to_coco17(sw12)


def _measure_bilateral_min(pose17: np.ndarray, measurement: Measurement, min_vis: float) -> float | None:
    left_res = angles.measure(angles.mask_other_side(pose17, "left"), measurement, min_vis)
    right_res = angles.measure(angles.mask_other_side(pose17, "right"), measurement, min_vis)
    vals = [res.value for res in (left_res, right_res) if res is not None]
    return min(vals) if vals else None


def _measure_frame_feature(
    frame3d: np.ndarray, measurement: Measurement, feature: str, min_vis: float
) -> float | None:
    pose17 = _project_pose17(frame3d)
    if pose17 is None:
        return None
    if feature == FEATURE_MIN_BOTH_SIDES:
        return _measure_bilateral_min(pose17, measurement, min_vis)
    res = angles.measure(pose17, measurement, min_vis)
    return None if res is None else res.value


def _sequence_feature(
    seq: Sequence3D, measurement: Measurement, feature: str, min_vis: float
) -> float | None:
    joints = seq.joints3d
    if not isinstance(joints, np.ndarray) or joints.ndim != 3 or joints.shape[1:] != (SW12_COUNT, 3):
        raise EvalConfigError(f"joints3d của {seq.sequence_id!r} phải có shape (T, {SW12_COUNT}, 3)")
    values = [
        val
        for frame in joints
        if (val := _measure_frame_feature(frame, measurement, feature, min_vis)) is not None
    ]
    if not values:
        return None
    return max(values) if feature == FEATURE_MAX else min(values)


def _extract_task_samples(
    task: RocTask,
    measurement: Measurement,
    train_sequences: Sequence[Sequence3D],
    min_vis: float,
) -> tuple[list[tuple[str, float]], list[tuple[str, float]]]:
    pos: list[tuple[str, float]] = []
    neg: list[tuple[str, float]] = []
    for seq in train_sequences:
        if seq.act != task.act or seq.label_name not in (task.positive_label, "correct"):
            continue
        value = _sequence_feature(seq, measurement, task.feature, min_vis)
        if value is None:
            continue
        if seq.label_name == task.positive_label:
            pos.append((seq.subject_id, value))
        else:
            neg.append((seq.subject_id, value))
    return pos, neg


def _auc_for_direction(pos_vals: Sequence[float], neg_vals: Sequence[float], direction: str) -> float:
    if direction == "greater":
        return roc.auc(pos_vals, neg_vals)
    return roc.auc([-val for val in pos_vals], [-val for val in neg_vals])


def _bootstrap_auc_ci(
    pos_samples: Sequence[tuple[str, float]],
    neg_samples: Sequence[tuple[str, float]],
    direction: str,
) -> list[float] | None:
    combined: list[tuple[float, bool]] = [
        *((val, True) for _, val in pos_samples),
        *((val, False) for _, val in neg_samples),
    ]
    clusters: dict[str, list[float]] = {}
    for idx, (subject_id, _) in enumerate(pos_samples):
        clusters.setdefault(subject_id, []).append(float(idx))
    offset = len(pos_samples)
    for idx, (subject_id, _) in enumerate(neg_samples):
        clusters.setdefault(subject_id, []).append(float(offset + idx))

    def _stat(indices: np.ndarray) -> float:
        pos_draw: list[float] = []
        neg_draw: list[float] = []
        for raw_idx in indices:
            val, is_pos = combined[int(round(float(raw_idx)))]
            (pos_draw if is_pos else neg_draw).append(val)
        if not pos_draw or not neg_draw:
            return float("nan")
        return _auc_for_direction(pos_draw, neg_draw, direction)

    ci = stats.bootstrap_ci(clusters, _stat, n_boot=DEFAULT_BOOT_DRAWS, seed=DEFAULT_BOOT_SEED)
    if ci.insufficient or ci.lo is None or ci.hi is None:
        return None
    if not math.isfinite(ci.lo) or not math.isfinite(ci.hi):
        return None
    return [round4(ci.lo), round4(ci.hi)]


def _roc_point_dict(result: roc.RocResult) -> dict[str, float]:
    return {
        "threshold": round4(result.threshold),
        "tpr": round4(result.tpr),
        "fpr": round4(result.fpr),
        "precision": round4(result.precision),
        "recall": round4(result.recall),
        "f1": round4(result.f1),
    }


def compute_task_roc(
    task: RocTask,
    measurement: Measurement,
    train_sequences: Sequence[Sequence3D],
    min_visibility: float,
) -> dict[str, Any] | None:
    """Tính kết quả ROC (AUC, CI 95% theo người tập, ngưỡng Youden và F1) cho một `RocTask`."""
    pos_samples, neg_samples = _extract_task_samples(task, measurement, train_sequences, min_visibility)
    if not pos_samples or not neg_samples:
        return None
    pos_vals = [val for _, val in pos_samples]
    neg_vals = [val for _, val in neg_samples]
    youden = roc.best_threshold(pos_vals, neg_vals, task.direction, "youden")
    f1_res = roc.best_threshold(pos_vals, neg_vals, task.direction, "f1")
    subjects = sorted({sub for sub, _ in pos_samples} | {sub for sub, _ in neg_samples})
    return {
        "dataset": ROC_DATASET,
        "split": ROC_SPLIT,
        "act": task.act,
        "positive_label": task.positive_label,
        "feature": task.feature,
        "direction": task.direction,
        "approximate": task.approximate,
        "subjects": subjects,
        "n_pos": len(pos_samples),
        "n_neg": len(neg_samples),
        "auc": round4(youden.auc),
        "auc_ci95": _bootstrap_auc_ci(pos_samples, neg_samples, task.direction),
        "youden": _roc_point_dict(youden),
        "f1": _roc_point_dict(f1_res),
    }


def compute_all_roc(
    rules: PoseRules,
    catalog: Mapping[str, Measurement],
    ec3d_sequences: Sequence[Sequence3D],
) -> dict[tuple[str, str, str], dict[str, Any] | None]:
    """Tính ROC cho toàn bộ `ROC_TASKS`, loại hoàn toàn chuỗi ngoài `split == "train"` ngay từ đầu."""
    # Loại tập test (Vidit dành cho E8) trước khi trích đặc trưng hay thống kê bất kỳ chỉ số nào.
    train_sequences = [seq for seq in ec3d_sequences if seq.split == ROC_SPLIT]
    results: dict[tuple[str, str, str], dict[str, Any] | None] = {}
    for task in ROC_TASKS:
        rule = rules.exercises.get(task.exercise_slug)
        if rule is None:
            continue
        spec = expected_items(rule).get(task.item_key)
        if spec is None:
            continue
        measurement = catalog[spec.measurement]
        key = (task.exercise_slug, task.item_key, task.field)
        results[key] = compute_task_roc(task, measurement, train_sequences, rules.min_visibility)
    return results

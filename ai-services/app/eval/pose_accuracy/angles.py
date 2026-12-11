"""Danh mục phép đo lấy từ luật tư thế và đo góc 2D cùng bên trên cặp GT–dự đoán (spec §2.5)."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np

from app.eval.pose_accuracy.keypoint_frames import gt_array, orient_gt_to_pred, pred_array
from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_accuracy.stats import cluster_key
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import sw12_to_coco17
from app.eval.pose_data.records import GtRecord
from app.video_worker.geometry import (
    COCO_KEYPOINT_INDEX,
    JointMeasure,
    measure_joint,
    measure_segment_tilt,
    measure_x_alignment,
    pick_side,
)
from app.video_worker.rules import ExerciseRule, FormCheck, PoseRules, RepRule

UNSUPPORTED_CHECK_TYPES: tuple[str, ...] = ("knee_valgus",)
GT_VISIBLE_FLAG = 2
_OTHER_SIDE: Mapping[str, str] = {"left": "right", "right": "left"}


@dataclass(frozen=True)
class Measurement:
    """Một phép đo hình học duy nhất rút từ `pose-rules.json` kèm danh sách bài tập dùng nó."""

    measurement_id: str
    kind: str
    joints: tuple[str, ...]
    axis: str | None
    exercises: tuple[str, ...]


@dataclass(frozen=True)
class MeasureResult:
    """Kết quả đo một phép đo trên pose COCO-17 ở bên `side` (độ với góc/tilt, tỉ lệ với xalign)."""

    side: str
    value: float


@dataclass(frozen=True)
class AngleSample:
    """Mẫu góc thu được trên một khung ảnh cho một phép đo cụ thể."""

    measurement_id: str
    cluster: str
    view: str | None
    pred_value: float | None
    gt_value: float | None
    is_gt_measurable: bool


@dataclass(frozen=True)
class AngleContext:
    """Ngữ cảnh đo góc dùng chung cho từng khung (gom tham số để giữ chữ ký gọn)."""

    min_visibility: float
    include_occluded: bool = False


def _angle_id(joints: tuple[str, str, str]) -> str:
    return f"angle:{joints[0]}-{joints[1]}-{joints[2]}"


def _check_measurement_id(check: FormCheck) -> str:
    if check.check_type in UNSUPPORTED_CHECK_TYPES:
        raise EvalConfigError(f"loại check không hỗ trợ đo góc cùng bên: {check.check_type!r}")
    if check.check_type == "joint_angle":
        return _angle_id(check.joint)
    if check.check_type == "segment_tilt":
        if check.segment is None or check.axis is None:
            raise EvalConfigError("segment_tilt thiếu segment hoặc axis")
        return f"tilt:{check.segment[0]}-{check.segment[1]}:{check.axis}"
    if check.check_type == "x_alignment":
        if check.points is None:
            raise EvalConfigError("x_alignment thiếu points")
        return f"xalign:{check.points[0]}-{check.points[1]}"
    raise EvalConfigError(f"loại check không xác định: {check.check_type!r}")


def measurement_id(item: RepRule | FormCheck | tuple[str, str, str]) -> str:
    """Sinh mã phép đo chuẩn (`angle:...`, `tilt:...`, `xalign:...`) từ mục luật tư thế."""
    if isinstance(item, RepRule):
        return _angle_id(item.joint)
    if isinstance(item, tuple):
        if len(item) != 3:
            raise EvalConfigError(f"hold_joint phải gồm đúng 3 khớp, nhận {len(item)}")
        return _angle_id(item)
    if isinstance(item, FormCheck):
        return _check_measurement_id(item)
    raise EvalConfigError(f"đối tượng luật không hợp lệ: {type(item).__name__}")


def _check_spec(check: FormCheck) -> tuple[str, str, tuple[str, ...], str | None]:
    mid = _check_measurement_id(check)
    if check.check_type == "joint_angle":
        return mid, "joint_angle", check.joint, None
    if check.check_type == "segment_tilt" and check.segment is not None:
        return mid, "segment_tilt", check.segment, check.axis
    if check.check_type == "x_alignment" and check.points is not None:
        return mid, "x_alignment", check.points, None
    raise EvalConfigError(f"check không đủ trường để tạo phép đo: {check.check_type!r}")


def _exercise_specs(rule: ExerciseRule) -> list[tuple[str, str, tuple[str, ...], str | None]]:
    specs: list[tuple[str, str, tuple[str, ...], str | None]] = []
    if rule.rep is not None:
        specs.append((measurement_id(rule.rep), "joint_angle", rule.rep.joint, None))
    if rule.hold_joint is not None:
        specs.append((measurement_id(rule.hold_joint), "joint_angle", rule.hold_joint, None))
    for check in rule.checks:
        if check.check_type in UNSUPPORTED_CHECK_TYPES:
            continue
        specs.append(_check_spec(check))
    return specs


def catalog_from_rules(rules: PoseRules) -> dict[str, Measurement]:
    """Tạo danh mục phép đo duy nhất từ `PoseRules`, sắp theo `measurement_id` và gom slug bài tập."""
    meta: dict[str, tuple[str, tuple[str, ...], str | None]] = {}
    slugs_by_id: dict[str, set[str]] = {}
    for slug, rule in rules.exercises.items():
        for mid, kind, joints, axis in _exercise_specs(rule):
            meta.setdefault(mid, (kind, joints, axis))
            slugs_by_id.setdefault(mid, set()).add(slug)

    return {
        mid: Measurement(
            measurement_id=mid,
            kind=meta[mid][0],
            joints=meta[mid][1],
            axis=meta[mid][2],
            exercises=tuple(sorted(slugs_by_id[mid])),
        )
        for mid in sorted(meta)
    }


def unsupported_checks(rules: PoseRules) -> tuple[str, ...]:
    """Liệt kê các check bị bỏ qua (như `knee_valgus`) dạng `"<slug>/<mistake_code>"`, đã sắp."""
    skipped = [
        f"{slug}/{check.mistake_code}"
        for slug, rule in rules.exercises.items()
        for check in rule.checks
        if check.check_type in UNSUPPORTED_CHECK_TYPES
    ]
    return tuple(sorted(skipped))


def side_joints(measurement: Measurement) -> tuple[str, ...]:
    """Trả đúng tập khớp mà `video_worker.geometry` truyền vào `pick_side` cho phép đo này."""
    if measurement.kind == "x_alignment":
        return (*measurement.joints, "shoulder", "hip")
    if measurement.kind in ("joint_angle", "segment_tilt"):
        return measurement.joints
    raise EvalConfigError(f"loại phép đo không xác định: {measurement.kind!r}")


def measure(
    pose17: np.ndarray,
    measurement: Measurement,
    min_visibility: float,
) -> MeasureResult | None:
    """Đo một phép đo trên pose COCO-17 bằng cách gọi thẳng hàm hình học trong `video_worker.geometry`."""
    raw: JointMeasure | None
    if measurement.kind == "joint_angle":
        raw = measure_joint(pose17, measurement.joints, min_visibility)
    elif measurement.kind == "segment_tilt":
        if measurement.axis is None:
            raise EvalConfigError(f"phép đo {measurement.measurement_id} thiếu axis")
        raw = measure_segment_tilt(pose17, measurement.joints, measurement.axis, min_visibility)
    elif measurement.kind == "x_alignment":
        raw = measure_x_alignment(pose17, measurement.joints, min_visibility)
    else:
        raise EvalConfigError(f"loại phép đo không xác định: {measurement.kind!r}")
    return None if raw is None else MeasureResult(side=raw.side, value=raw.angle_deg)


def _gt_to_coco17(gt12: np.ndarray) -> np.ndarray:
    sw12 = np.empty_like(gt12, dtype=np.float64)
    sw12[:, :2] = gt12[:, :2]
    # Quy ước spec §2.5: chỉ khớp GT thấy rõ (v == 2) mới được tính tin cậy 1.0 khi đo góc.
    sw12[:, 2] = (gt12[:, 2] == GT_VISIBLE_FLAG).astype(np.float64)
    return sw12_to_coco17(sw12)


def _pred_to_coco17(pred12: np.ndarray) -> np.ndarray:
    return sw12_to_coco17(np.asarray(pred12, dtype=np.float64))


def mask_other_side(pose17: np.ndarray, side: str) -> np.ndarray:
    """Tạo bản sao pose COCO-17 với độ tin cậy của cả 6 khớp bên ngược lại đặt về 0."""
    other = _OTHER_SIDE.get(side)
    if other is None:
        raise EvalConfigError(f"bên không hợp lệ: {side!r}")
    masked = np.array(pose17, dtype=np.float64, copy=True)
    other_indices = [indices[other] for indices in COCO_KEYPOINT_INDEX.values()]
    masked[other_indices, 2] = 0.0
    return masked


def _measure_same_side_pair(
    gt17: np.ndarray,
    pred12: np.ndarray | None,
    measurement: Measurement,
    min_vis: float,
) -> tuple[float | None, float | None]:
    if pred12 is None:
        return None, None
    pred17 = _pred_to_coco17(pred12)
    side = pick_side(pred17, side_joints(measurement), min_vis)
    if side is None:
        return None, None
    pred_result = measure(pred17, measurement, min_vis)
    gt_result = measure(mask_other_side(gt17, side), measurement, min_vis)
    pred_value = None if pred_result is None else pred_result.value
    gt_value = None if gt_result is None else gt_result.value
    return pred_value, gt_value


def measure_frame(
    gt: GtRecord,
    pred: PredRecord,
    measurement: Measurement,
    context: AngleContext,
) -> AngleSample:
    """Định hướng GT theo dự đoán rồi đo góc dự đoán và góc GT trên cùng một chi vật lý (spec §2.5)."""
    gt12 = gt_array(gt)
    pred12 = pred_array(pred)
    oriented, _ = orient_gt_to_pred(gt12, pred12, context.include_occluded)
    gt17 = _gt_to_coco17(oriented)
    min_vis = context.min_visibility
    gt_free = measure(gt17, measurement, min_vis)
    pred_value, gt_value = _measure_same_side_pair(gt17, pred12, measurement, min_vis)
    return AngleSample(
        measurement_id=measurement.measurement_id,
        cluster=cluster_key(gt.video_id, gt.sample_id),
        view=gt.view,
        pred_value=pred_value,
        gt_value=gt_value,
        is_gt_measurable=gt_free is not None or gt_value is not None,
    )


def collect_angle_samples(
    pairs: Sequence[tuple[GtRecord, PredRecord]],
    catalog: Mapping[str, Measurement],
    context: AngleContext,
) -> list[AngleSample]:
    """Gom mẫu góc cho mọi cặp khung khớp bài tập trong `catalog`, theo thứ tự cặp rồi `measurement_id`."""
    by_slug: dict[str, list[Measurement]] = {}
    for mid in sorted(catalog):
        item = catalog[mid]
        for slug in item.exercises:
            by_slug.setdefault(slug, []).append(item)

    samples: list[AngleSample] = []
    for gt, pred in pairs:
        if gt.exercise_slug is None:
            continue
        for item in by_slug.get(gt.exercise_slug, ()):
            samples.append(measure_frame(gt, pred, item, context))
    return samples

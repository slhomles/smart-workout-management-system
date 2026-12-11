"""Fixture tổng hợp dựng `GtRecord` và `PredRecord` hợp lệ cho test `pose_accuracy`."""

from collections.abc import Mapping, Sequence
from typing import Any

from app.eval.pose_accuracy.predictions import PRED_SCHEMA, PredRecord, parse_pred_record
from app.eval.pose_data.joints import SW12, SW12_COUNT
from app.eval.pose_data.records import GT_SCHEMA, GtRecord, parse_gt_record

DEFAULT_RUN_ID = "20261213-test"
DEFAULT_MODEL_ID = "blazepose-full@0.10.14+5134a3aad27a"
DEFAULT_IMAGE_WIDTH = 640
DEFAULT_IMAGE_HEIGHT = 480
DEFAULT_BBOX = [50.0, 50.0, 250.0, 350.0]

GtJoint = tuple[float, float, int]
PredJoint = tuple[float, float, float]

# Bốn khớp thân đặt tạo hình chữ nhật 60 × 80 px để hai đường chéo đúng bằng 100 px.
TORSO_100_COORDS: dict[str, tuple[float, float]] = {
    "left_shoulder": (100.0, 100.0),
    "right_shoulder": (160.0, 100.0),
    "left_hip": (100.0, 180.0),
    "right_hip": (160.0, 180.0),
}


def shift(point: tuple[float, float], dx: float, dy: float) -> tuple[float, float]:
    """Dịch chuyển toạ độ `(x, y)` thêm `(dx, dy)` pixel."""
    return (point[0] + dx, point[1] + dy)


def torso_100_gt_joints(
    overrides: Mapping[str, GtJoint] | None = None,
) -> list[GtJoint]:
    """Tạo 12 khớp GT SW12 với 4 khớp thân `v = 2` (đường chéo 100 px), các khớp khác `v = 0`."""
    joints: list[GtJoint] = [(0.0, 0.0, 0) for _ in range(SW12_COUNT)]
    for name, (x, y) in TORSO_100_COORDS.items():
        joints[SW12.index(name)] = (x, y, 2)
    for name, value in (overrides or {}).items():
        joints[SW12.index(name)] = value
    return joints


def pred_joints_from_gt(
    gt_joints: Sequence[GtJoint],
    offsets: Mapping[str, tuple[float, float]] | None = None,
    scores: Mapping[str, float] | None = None,
    default_score: float = 0.9,
) -> list[PredJoint]:
    """Tạo 12 khớp dự đoán từ khớp GT kèm độ lệch `(dx, dy)` và điểm `score` tuỳ chọn."""
    offset_map = offsets or {}
    score_map = scores or {}
    result: list[PredJoint] = []
    for idx, name in enumerate(SW12):
        gx, gy, _ = gt_joints[idx]
        dx, dy = offset_map.get(name, (0.0, 0.0))
        score = score_map.get(name, default_score)
        result.append((gx + dx, gy + dy, score))
    return result


def _max_coord(joints: Sequence[GtJoint], axis: int, minimum: int) -> int:
    peak = max((int(joint[axis]) + 10 for joint in joints), default=minimum)
    return max(minimum, peak)


def make_gt(joints: Sequence[GtJoint], **overrides: Any) -> GtRecord:
    """Dựng `GtRecord` (`sw-gt/v1`) hợp lệ đi qua `parse_gt_record`; hỗ trợ ghi đè field."""
    video_id: str | None = overrides.get("video_id", "0001")
    frame_idx: int | None = overrides.get("frame_idx", 0)
    vid_label = "0000" if video_id is None else video_id
    idx_label = 0 if frame_idx is None else frame_idx
    payload: dict[str, Any] = {
        "schema": GT_SCHEMA,
        "dataset": "penn_action",
        "sample_id": f"penn:{vid_label}:{idx_label:06d}",
        "video_id": video_id,
        "frame_idx": frame_idx,
        "t_ms": None if frame_idx is None else frame_idx * 33,
        "image_path": f"extracted/penn_action/Penn_Action/frames/{vid_label}/{idx_label + 1:06d}.jpg",
        "width": _max_coord(joints, 0, DEFAULT_IMAGE_WIDTH),
        "height": _max_coord(joints, 1, DEFAULT_IMAGE_HEIGHT),
        "joints": [[float(x), float(y), int(v)] for x, y, v in joints],
        "bbox_xyxy": list(DEFAULT_BBOX),
        "action": "squat",
        "exercise_slug": "barbell-back-squat",
        "view": "side",
        "split": "test",
        "subject_id": None,
    }
    payload.update(overrides)
    return parse_gt_record(payload)


def make_pred(
    gt: GtRecord,
    joints: Sequence[PredJoint] | None,
    **overrides: Any,
) -> PredRecord:
    """Dựng `PredRecord` (`sw-pred/v1`) gắn với `gt` qua `parse_pred_record`; `joints=None` là không phát hiện."""
    is_detected = joints is not None
    payload: dict[str, Any] = {
        "schema": PRED_SCHEMA,
        "run_id": DEFAULT_RUN_ID,
        "sample_id": gt.sample_id,
        "video_id": gt.video_id,
        "frame_idx": gt.frame_idx,
        "model_id": DEFAULT_MODEL_ID,
        "condition": "clean",
        "protocol": "full_frame",
        "detected": is_detected,
        "joints": None if joints is None else [[float(x), float(y), float(s)] for x, y, s in joints],
        "latency_ms": 10.0,
        "is_warmup": False,
    }
    payload.update(overrides)
    return parse_pred_record(payload)

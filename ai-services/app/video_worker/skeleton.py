"""Cạnh khung xương COCO-17 để vẽ lên video kết quả, đánh dấu cạnh thuộc khớp vi phạm (spec ai-video-worker §2.1).

Chỉ tính toán toạ độ; việc vẽ do `VideoCodec.draw` lo, để phần này test được mà không cần OpenCV.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from app.video_worker.form_check import PoseViolation
from app.video_worker.geometry import COCO_KEYPOINT_COUNT, COCO_KEYPOINT_INDEX, POSE_COLUMNS, round_half_up

# Cặp chỉ số COCO-17 của vai, tay, thân và chân; bỏ phần đầu vì luật tư thế không đo khớp nào ở đầu.
COCO_SKELETON_EDGES: tuple[tuple[int, int], ...] = (
    (5, 6),
    (5, 7),
    (7, 9),
    (6, 8),
    (8, 10),
    (5, 11),
    (6, 12),
    (11, 12),
    (11, 13),
    (13, 15),
    (12, 14),
    (14, 16),
)


@dataclass(frozen=True)
class Segment:
    """Một cạnh cần vẽ, toạ độ pixel nguyên; `is_violation` True khi cạnh thuộc khớp đang vi phạm."""

    start: tuple[int, int]
    end: tuple[int, int]
    is_violation: bool


def _is_pose_array(pose: object) -> bool:
    return isinstance(pose, np.ndarray) and pose.shape == (COCO_KEYPOINT_COUNT, POSE_COLUMNS)


def _visible_point(pose: np.ndarray, index: int, min_visibility: float) -> tuple[int, int] | None:
    x, y, confidence = (float(value) for value in pose[index])
    if not all(math.isfinite(value) for value in (x, y, confidence)) or confidence < min_visibility:
        return None
    # Làm tròn nửa lên như phần còn lại của pipeline, không dùng round() kiểu ngân hàng.
    return int(round_half_up(x)), int(round_half_up(y))


def _violation_keypoints(violations: Sequence[PoseViolation]) -> list[frozenset[int]]:
    """Tập chỉ số 3 điểm của từng vi phạm, ở đúng bên đã đo."""
    return [
        frozenset(COCO_KEYPOINT_INDEX[name][violation.side] for name in violation.joint) for violation in violations
    ]


def skeleton_segments(
    pose: np.ndarray | None, min_visibility: float, violations: Sequence[PoseViolation]
) -> list[Segment]:
    """Các cạnh có cả hai đầu tin cậy ≥ `min_visibility`, theo thứ tự `COCO_SKELETON_EDGES`; pose sai trả `[]`."""
    if pose is None or not _is_pose_array(pose):
        return []
    violation_sets = _violation_keypoints(violations)
    segments: list[Segment] = []
    for first, second in COCO_SKELETON_EDGES:
        start = _visible_point(pose, first, min_visibility)
        end = _visible_point(pose, second, min_visibility)
        if start is None or end is None:
            continue
        is_violation = any(first in keypoints and second in keypoints for keypoints in violation_sets)
        segments.append(Segment(start, end, is_violation))
    return segments

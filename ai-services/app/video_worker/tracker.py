"""Khoá đối tượng tập chính giữa các frame (IoU + khoảng cách tâm) để không nhảy sang người đi ngang.

Mỗi box theo chuẩn `xywh` (tâm x, tâm y, rộng, cao) của Ultralytics YOLOv8-Pose.
Khi chưa khoá ai (frame đầu hoặc mất mục tiêu quá `max_lost_frames`), chọn box diện tích lớn nhất
để tương thích hoàn toàn với hợp đồng AVW-17.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

DEFAULT_MIN_IOU = 0.20
DEFAULT_MAX_CENTER_RATIO = 0.75
DEFAULT_MAX_LOST_FRAMES = 15


def _box_area(box: np.ndarray) -> float:
    return max(0.0, float(box[2])) * max(0.0, float(box[3]))


def _largest_index(boxes: np.ndarray) -> int:
    areas = np.maximum(boxes[:, 2], 0.0) * np.maximum(boxes[:, 3], 0.0)
    return int(np.argmax(areas))


def box_iou(first: np.ndarray, second: np.ndarray) -> float:
    """IoU giữa hai bounding box dạng `(cx, cy, w, h)`."""
    x1 = max(float(first[0] - first[2] / 2), float(second[0] - second[2] / 2))
    y1 = max(float(first[1] - first[3] / 2), float(second[1] - second[3] / 2))
    x2 = min(float(first[0] + first[2] / 2), float(second[0] + second[2] / 2))
    y2 = min(float(first[1] + first[3] / 2), float(second[1] + second[3] / 2))
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    union = _box_area(first) + _box_area(second) - inter
    return 0.0 if union <= 0.0 else inter / union


def _center_ratio(first: np.ndarray, second: np.ndarray) -> float:
    diag = math.hypot(float(first[2]), float(first[3]))
    if diag <= 0.0:
        return math.inf
    return math.hypot(float(first[0] - second[0]), float(first[1] - second[1])) / diag


@dataclass
class SubjectTracker:
    """Theo dõi một người tập chính xuyên suốt video; gọi `reset()` khi sang video mới."""

    min_iou: float = DEFAULT_MIN_IOU
    max_center_ratio: float = DEFAULT_MAX_CENTER_RATIO
    max_lost_frames: int = DEFAULT_MAX_LOST_FRAMES
    _last_box: np.ndarray | None = None
    _lost_frames: int = 0

    def reset(self) -> None:
        """Xoá trạng thái khoá trước khi bắt đầu một video mới."""
        self._last_box = None
        self._lost_frames = 0

    def note_empty(self) -> None:
        """Ghi nhận frame không phát hiện ai; quá ngưỡng mất dấu thì cho phép khoá lại người mới."""
        if self._last_box is None:
            return
        self._lost_frames += 1
        if self._lost_frames > self.max_lost_frames:
            self.reset()

    def select(self, boxes: np.ndarray) -> int:
        """Chọn chỉ số người cần theo dõi trong mảng `(N, 4)` dạng `xywh` (N >= 1)."""
        if self._last_box is None:
            return self._lock(boxes, _largest_index(boxes))
        matched = self._best_match(boxes, self._last_box)
        if matched is not None:
            return self._lock(boxes, matched)
        self._lost_frames += 1
        if self._lost_frames > self.max_lost_frames:
            return self._lock(boxes, _largest_index(boxes))
        # Khi người đang khoá tạm bị che khuất 1 vài frame mà chỉ có người lạ ở chỗ khác,
        # chọn box gần nhất về vị trí cũ thay vì nhảy hẳn sang box to bất thường ở biên ảnh.
        return self._closest_index(boxes, self._last_box)

    def _lock(self, boxes: np.ndarray, index: int) -> int:
        self._last_box = np.array(boxes[index], dtype=float, copy=True)
        self._lost_frames = 0
        return index

    def _best_match(self, boxes: np.ndarray, ref: np.ndarray) -> int | None:
        best_idx: int | None = None
        best_score = -1.0
        for idx in range(boxes.shape[0]):
            cand = boxes[idx]
            iou = box_iou(ref, cand)
            dist = _center_ratio(ref, cand)
            if iou < self.min_iou and dist > self.max_center_ratio:
                continue
            score = iou + max(0.0, 1.0 - dist) * 0.25
            if score > best_score:
                best_score = score
                best_idx = idx
        return best_idx

    def _closest_index(self, boxes: np.ndarray, ref: np.ndarray) -> int:
        return min(range(boxes.shape[0]), key=lambda idx: _center_ratio(ref, boxes[idx]))

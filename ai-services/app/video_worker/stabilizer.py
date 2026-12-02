"""Bộ ổn định tín hiệu pose cho video thực tế nhiều nhiễu: lọc góc, giữ bên, chống rep/lỗi ảo.

Không phụ thuộc thư viện nặng (chỉ dùng thư viện chuẩn + numpy). `PoseAnalyzer` dùng bộ này
khi chạy phân tích video thật; test hợp đồng cũ không truyền stabilizer nên vẫn tất định 100%.
"""

from __future__ import annotations

from collections import deque
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from app.video_worker.form_check import PoseViolation
from app.video_worker.geometry import JointMeasure, angle_deg, pick_side, round_half_up
from app.video_worker.rep_events import RepEvent

ANGLE_DIGITS = 2
MIN_VIOLATION_FRAMES_FLOOR = 2


@dataclass(frozen=True)
class StabilizerConfig:
    """Tham số lọc nhiễu; mặc định được hiệu chỉnh cho video gym 15–60 fps."""

    median_window: int = 3
    ema_alpha: float = 0.45
    max_gap_ms: float = 500.0
    side_switch_margin: float = 0.15
    side_switch_frames: int = 3
    min_rep_ms: int = 400
    min_violation_ms: int = 150


class _AngleFilter:
    """Lọc trượt trung vị (chặn spike 1 frame) nối tiếp EMA (giảm rung Gaussian)."""

    def __init__(self, window: int, alpha: float, max_gap_ms: float) -> None:
        self._buf: deque[float] = deque(maxlen=max(1, window))
        self._alpha = alpha
        self._max_gap_ms = max_gap_ms
        self._ema: float | None = None
        self._last_t: float | None = None

    def update(self, t_ms: float, raw_deg: float) -> float:
        if self._last_t is not None and (t_ms - self._last_t) > self._max_gap_ms:
            self._buf.clear()
            self._ema = None
        self._last_t = t_ms
        self._buf.append(raw_deg)
        ordered = sorted(self._buf)
        median = ordered[len(ordered) // 2]
        self._ema = median if self._ema is None else (self._alpha * median + (1.0 - self._alpha) * self._ema)
        return round_half_up(self._ema, ANGLE_DIGITS)


class _SideHysteresis:
    """Giữ ổn định bên trái/phải của một khớp khi hai bên có độ tin cậy xấp xỉ nhau."""

    def __init__(self, margin: float, hold_frames: int) -> None:
        self._margin = margin
        self._hold_frames = max(1, hold_frames)
        self._current: str | None = None
        self._challenger_streak = 0

    def pick(self, pose: np.ndarray | None, joint: Sequence[str], min_visibility: float) -> str | None:
        best = pick_side(pose, joint, min_visibility)
        if best is None or pose is None:
            return None
        if self._current is None or self._current == best:
            self._current = best
            self._challenger_streak = 0
            return best
        cur_score = _joint_side_score(pose, joint, self._current)
        if cur_score is None or cur_score < min_visibility:
            self._current = best
            self._challenger_streak = 0
            return best
        best_score = _joint_side_score(pose, joint, best)
        if best_score is not None and (best_score - cur_score) >= self._margin:
            self._challenger_streak += 1
            if self._challenger_streak >= self._hold_frames:
                self._current = best
                self._challenger_streak = 0
        else:
            self._challenger_streak = 0
        return self._current


def _joint_side_score(pose: np.ndarray, joint: Sequence[str], side: str) -> float | None:
    from app.video_worker.geometry import COCO_KEYPOINT_INDEX

    rows = pose[[COCO_KEYPOINT_INDEX[name][side] for name in joint]]
    if not np.isfinite(rows).all():
        return None
    return float(rows[:, 2].min())


def _measure_on_side(pose: np.ndarray, joint: Sequence[str], side: str) -> JointMeasure | None:
    from app.video_worker.geometry import COCO_KEYPOINT_INDEX

    rows = pose[[COCO_KEYPOINT_INDEX[name][side] for name in joint]]
    angle = angle_deg(tuple(rows[0][:2]), tuple(rows[1][:2]), tuple(rows[2][:2]))
    return None if angle is None else JointMeasure(side, angle)


class PoseStabilizer:
    """Bộ ổn định đầy đủ cho một lượt phân tích video ở tần số `fps`."""

    def __init__(self, fps: float, config: StabilizerConfig | None = None) -> None:
        self._cfg = config or StabilizerConfig()
        self._min_violation_frames = max(MIN_VIOLATION_FRAMES_FLOOR, round(self._cfg.min_violation_ms * fps / 1000.0))
        self._sides: dict[tuple[str, ...], _SideHysteresis] = {}
        self._filters: dict[tuple[str, ...], _AngleFilter] = {}
        self._last_measured: dict[tuple[str, ...], tuple[float, JointMeasure | None]] = {}
        self._violation_streaks: dict[str, int] = {}

    def measure_joint(
        self, pose: np.ndarray | None, joint: Sequence[str], t_ms: float, min_visibility: float
    ) -> JointMeasure | None:
        """Đo góc khớp với giữ bên (hysteresis) và lọc Median + EMA (tự nhất quán trong cùng một frame)."""
        key = tuple(joint)
        cached = self._last_measured.get(key)
        if cached is not None and cached[0] == t_ms:
            return cached[1]
        selector = self._sides.setdefault(
            key, _SideHysteresis(self._cfg.side_switch_margin, self._cfg.side_switch_frames)
        )
        side = selector.pick(pose, joint, min_visibility)
        if side is None or pose is None:
            self._last_measured[key] = (t_ms, None)
            return None
        measured = _measure_on_side(pose, joint, side)
        if measured is None:
            self._last_measured[key] = (t_ms, None)
            return None
        filt = self._filters.setdefault(
            key, _AngleFilter(self._cfg.median_window, self._cfg.ema_alpha, self._cfg.max_gap_ms)
        )
        result = JointMeasure(side, filt.update(t_ms, measured.angle_deg))
        self._last_measured[key] = (t_ms, result)
        return result

    def debounce_violations(self, violations: list[PoseViolation]) -> list[PoseViolation]:
        """Chỉ trả các vi phạm xuất hiện liên tiếp ít nhất `min_violation_frames` khung hình."""
        active_codes = {v.mistake_code for v in violations}
        for code in list(self._violation_streaks):
            if code not in active_codes:
                self._violation_streaks[code] = 0
        for code in active_codes:
            self._violation_streaks[code] = self._violation_streaks.get(code, 0) + 1
        return [v for v in violations if self._violation_streaks.get(v.mistake_code, 0) >= self._min_violation_frames]

    def filter_reps(self, reps: list[RepEvent]) -> list[RepEvent]:
        """Loại bỏ rep nhiễu quá ngắn (< `min_rep_ms`) và đánh lại số thứ tự `rep_no` liên tiếp."""
        kept: list[RepEvent] = []
        for rep in reps:
            active_ms = rep.eccentric_ms + rep.pause_bottom_ms + rep.concentric_ms
            if active_ms < self._cfg.min_rep_ms:
                continue
            kept.append(
                RepEvent(
                    rep_no=len(kept) + 1,
                    start_offset_ms=rep.start_offset_ms,
                    eccentric_ms=rep.eccentric_ms,
                    pause_bottom_ms=rep.pause_bottom_ms,
                    concentric_ms=rep.concentric_ms,
                    pause_top_ms=rep.pause_top_ms,
                    min_joint_angle_deg=rep.min_joint_angle_deg,
                    max_joint_angle_deg=rep.max_joint_angle_deg,
                    is_full_rom=rep.is_full_rom,
                )
            )
        return kept

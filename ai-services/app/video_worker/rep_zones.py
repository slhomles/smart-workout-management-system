"""Phân vùng góc và kiểm dữ liệu vào cho FSM đếm rep (fe-pose-logic §2.5).

Cài lại đúng `frontend/src/utils/pose/rep-zones.ts`. Bằng ngưỡng thì tính là ở trong vùng; vùng giữa S và O tạo trễ
để không đếm nhiễu.
"""

import math
from dataclasses import dataclass
from typing import Literal

from app.video_worker.rules import RepRule

# `start` = vùng vị trí bắt đầu (S), `opposite` = vùng đối diện (O), `between` = vùng chuyển.
Zone = Literal["start", "between", "opposite"]

MIN_DEG = 0
MAX_DEG = 180


@dataclass(frozen=True)
class ValidSample:
    """Mẫu đã qua kiểm tra: thời gian và góc đều là số hữu hạn, góc trong [0, 180]."""

    t_ms: float
    angle_deg: float


def _is_degree(value: float) -> bool:
    return math.isfinite(value) and MIN_DEG <= value <= MAX_DEG


def assert_valid_thresholds(rule: RepRule) -> None:
    """Ném `ValueError` (tương ứng `RangeError` của JS) khi ngưỡng không phải góc hợp lệ hoặc sai thứ tự."""
    thresholds = {"extended_deg": rule.extended_deg, "flexed_deg": rule.flexed_deg, "partial_deg": rule.partial_deg}
    for name, value in thresholds.items():
        if not _is_degree(value):
            raise ValueError(f"{name} phải là số hữu hạn trong [{MIN_DEG}, {MAX_DEG}]")
    if not rule.flexed_deg < rule.partial_deg < rule.extended_deg:
        raise ValueError("Cần flexed_deg < partial_deg < extended_deg")


def to_valid_sample(t_ms: float, angle_deg: float | None, last_t_ms: float | None) -> ValidSample | None:
    """Mẫu hợp lệ khi góc trong [0, 180], `t_ms` hữu hạn và không lùi so với mẫu hợp lệ trước (bằng thì nhận)."""
    if angle_deg is None or not _is_degree(angle_deg):
        return None
    if not math.isfinite(t_ms):
        return None
    if last_t_ms is not None and t_ms < last_t_ms:
        return None
    return ValidSample(t_ms, float(angle_deg))


def zone_of(angle: float, rule: RepRule) -> Zone:
    """Vùng của góc theo vị trí bắt đầu của bài."""
    is_extended_start = rule.start == "extended"
    is_at_extended = angle >= rule.extended_deg
    is_at_flexed = angle <= rule.flexed_deg
    if is_at_extended if is_extended_start else is_at_flexed:
        return "start"
    if is_at_flexed if is_extended_start else is_at_extended:
        return "opposite"
    return "between"


def is_past_partial(angle: float, rule: RepRule) -> bool:
    """Góc đã vượt `partial_deg` theo hướng đi từ S sang O (bằng ngưỡng cũng tính)."""
    return angle <= rule.partial_deg if rule.start == "extended" else angle >= rule.partial_deg


def is_more_extreme(angle: float, current: float, rule: RepRule) -> bool:
    """Góc cực trị hơn hẳn (không tính bằng) theo hướng S sang O, để giữ mẫu cực trị ĐẦU TIÊN."""
    return angle < current if rule.start == "extended" else angle > current

"""Kiểm luật tư thế theo bảng ngưỡng của bài (fe-pose-logic §2.6, ai-pose-rules-v2 §2.2).

Cài lại đúng `frontend/src/utils/pose/check.ts` và mở rộng thêm 3 kiểu v2 (`segment_tilt`, `x_alignment`,
`knee_valgus`): không thấy khớp thì không tính vi phạm; bằng ngưỡng cũng không vi phạm (so nghiêm ngặt).
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np

from app.video_worker.geometry import (
    JointMeasure,
    measure_joint,
    measure_knee_valgus,
    measure_segment_tilt,
    measure_x_alignment,
)
from app.video_worker.margin import is_violation
from app.video_worker.rules import ExerciseRule, FormCheck


@dataclass(frozen=True)
class PoseFrame:
    """Khung hình pose và ngưỡng tin cậy tối thiểu dùng cho các kiểu kiểm tra tư thế v2."""

    pose: np.ndarray | None
    min_visibility: float


@dataclass(frozen=True)
class PoseViolation:
    """Một luật bị vi phạm ở một khung hình; `measured_angle_deg` đã làm tròn 2 chữ số."""

    mistake_code: str
    severity: str
    joint: tuple[str, str, str]
    side: str
    measured_angle_deg: float


def _measure_segment_tilt(check: FormCheck, frame: PoseFrame) -> JointMeasure | None:
    if check.segment is None or check.axis is None:
        return None
    return measure_segment_tilt(frame.pose, check.segment, check.axis, frame.min_visibility)


def _measure_x_alignment(check: FormCheck, frame: PoseFrame) -> JointMeasure | None:
    if check.points is None:
        return None
    return measure_x_alignment(frame.pose, check.points, frame.min_visibility)


def _measure_knee_valgus(_check: FormCheck, frame: PoseFrame) -> JointMeasure | None:
    return measure_knee_valgus(frame.pose, frame.min_visibility)


_V2_MEASURERS: dict[str, Callable[[FormCheck, PoseFrame], JointMeasure | None]] = {
    "segment_tilt": _measure_segment_tilt,
    "x_alignment": _measure_x_alignment,
    "knee_valgus": _measure_knee_valgus,
}


def _measure_check(
    check: FormCheck,
    measure_fn: Callable[[Sequence[str]], JointMeasure | None],
    frame: PoseFrame | None,
) -> JointMeasure | None:
    if check.check_type == "joint_angle":
        return measure_fn(check.joint)
    measurer = _V2_MEASURERS.get(check.check_type)
    if measurer is None:
        raise ValueError(f"check_type không hỗ trợ: {check.check_type!r}")
    return None if frame is None else measurer(check, frame)


def evaluate_checks(
    checks: Sequence[FormCheck],
    phase: str | None,
    measure_fn: Callable[[Sequence[str]], JointMeasure | None],
    frame: PoseFrame | None = None,
    active_codes: frozenset[str] = frozenset(),
) -> list[PoseViolation]:
    """Đánh giá danh sách luật (4 kiểu v1/v2) với cổng biên `margin_deg` theo trạng thái `active_codes`."""
    if phase is None:
        return []
    violations: list[PoseViolation] = []
    for check in checks:
        if phase not in check.phases:
            continue
        measure = _measure_check(check, measure_fn, frame)
        if measure is not None and is_violation(check, measure.angle_deg, check.mistake_code in active_codes):
            violations.append(
                PoseViolation(check.mistake_code, check.severity, check.joint, measure.side, measure.angle_deg)
            )
    return violations


def check_pose(
    rule: ExerciseRule,
    pose: np.ndarray | None,
    phase: str | None,
    min_visibility: float,
    active_codes: frozenset[str] = frozenset(),
) -> list[PoseViolation]:
    """Các vi phạm của khung hình theo đúng thứ tự `rule.checks`; `phase` `None` (chưa vào rep) thì không kiểm."""
    return evaluate_checks(
        rule.checks,
        phase,
        lambda joint: measure_joint(pose, joint, min_visibility),
        PoseFrame(pose, min_visibility),
        active_codes,
    )

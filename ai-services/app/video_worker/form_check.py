"""Kiểm luật tư thế theo bảng ngưỡng của bài (fe-pose-logic §2.6).

Cài lại đúng `frontend/src/utils/pose/check.ts`: không thấy khớp thì không tính vi phạm; bằng ngưỡng cũng không vi
phạm (so nghiêm ngặt).
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np

from app.video_worker.geometry import JointMeasure, measure_joint
from app.video_worker.rules import ExerciseRule, FormCheck


@dataclass(frozen=True)
class PoseViolation:
    """Một luật bị vi phạm ở một khung hình; `measured_angle_deg` đã làm tròn 2 chữ số."""

    mistake_code: str
    severity: str
    joint: tuple[str, str, str]
    side: str
    measured_angle_deg: float


def _is_out_of_range(angle: float, check: FormCheck) -> bool:
    is_below_min = check.min_deg is not None and angle < check.min_deg
    is_above_max = check.max_deg is not None and angle > check.max_deg
    return is_below_min or is_above_max


def evaluate_checks(
    checks: Sequence[FormCheck],
    phase: str | None,
    measure_fn: Callable[[Sequence[str]], JointMeasure | None],
) -> list[PoseViolation]:
    """Đánh giá danh sách luật bằng hàm đo góc tuỳ chỉnh (dùng chung cho bản gốc và bản ổn định)."""
    if phase is None:
        return []
    violations: list[PoseViolation] = []
    for check in checks:
        if phase not in check.phases:
            continue
        measure = measure_fn(check.joint)
        if measure is not None and _is_out_of_range(measure.angle_deg, check):
            violations.append(
                PoseViolation(check.mistake_code, check.severity, check.joint, measure.side, measure.angle_deg)
            )
    return violations


def check_pose(
    rule: ExerciseRule, pose: np.ndarray | None, phase: str | None, min_visibility: float
) -> list[PoseViolation]:
    """Các vi phạm của khung hình theo đúng thứ tự `rule.checks`; `phase` `None` (chưa vào rep) thì không kiểm."""
    return evaluate_checks(rule.checks, phase, lambda joint: measure_joint(pose, joint, min_visibility))

"""Kiểm luật tư thế theo bảng ngưỡng của bài (fe-pose-logic §2.6).

Cài lại đúng `frontend/src/utils/pose/check.ts`: không thấy khớp thì không tính vi phạm; bằng ngưỡng cũng không vi
phạm (so nghiêm ngặt).
"""

from dataclasses import dataclass

import numpy as np

from app.video_worker.geometry import measure_joint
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


def _evaluate_check(
    check: FormCheck, pose: np.ndarray | None, phase: str, min_visibility: float
) -> PoseViolation | None:
    if phase not in check.phases:
        return None
    measure = measure_joint(pose, check.joint, min_visibility)
    if measure is None or not _is_out_of_range(measure.angle_deg, check):
        return None
    return PoseViolation(check.mistake_code, check.severity, check.joint, measure.side, measure.angle_deg)


def check_pose(
    rule: ExerciseRule, pose: np.ndarray | None, phase: str | None, min_visibility: float
) -> list[PoseViolation]:
    """Các vi phạm của khung hình theo đúng thứ tự `rule.checks`; `phase` `None` (chưa vào rep) thì không kiểm."""
    if phase is None:
        return []
    violations = (_evaluate_check(check, pose, phase, min_visibility) for check in rule.checks)
    return [violation for violation in violations if violation is not None]

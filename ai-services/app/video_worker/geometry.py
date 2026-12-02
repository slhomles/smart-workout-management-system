"""Góc khớp và chọn bên trái/phải trên keypoint COCO-17 của YOLOv8-Pose (spec ai-video-worker §6 ý 3, 4).

Cài lại đúng `frontend/src/utils/pose/angle.ts` và `landmarks.ts`. Pose là mảng `(17, 3)`: x, y pixel và độ tin
cậy; độ tin cậy đóng vai `visibility` của MediaPipe nên dùng thẳng ngưỡng `min_visibility` của `pose-rules.json`.
"""

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from types import MappingProxyType
from typing import TypeGuard

import numpy as np

Point = Sequence[float]

# Chỉ số COCO-17 của sáu khớp dùng chung với MediaPipe (fe-pose-logic §6 ý 5). Bọc chỉ-đọc vì dùng chung mọi frame.
COCO_KEYPOINT_INDEX: Mapping[str, Mapping[str, int]] = MappingProxyType({
    "shoulder": MappingProxyType({"left": 5, "right": 6}),
    "elbow": MappingProxyType({"left": 7, "right": 8}),
    "wrist": MappingProxyType({"left": 9, "right": 10}),
    "hip": MappingProxyType({"left": 11, "right": 12}),
    "knee": MappingProxyType({"left": 13, "right": 14}),
    "ankle": MappingProxyType({"left": 15, "right": 16}),
})

COCO_KEYPOINT_COUNT = 17
POSE_COLUMNS = 3  # x, y, độ tin cậy
DEGREES_PER_RADIAN = 180 / math.pi
ANGLE_DIGITS = 2
VALID_TILT_AXES = ("vertical", "horizontal")
KNEE_VALGUS_INDICES = (
    COCO_KEYPOINT_INDEX["knee"]["left"],
    COCO_KEYPOINT_INDEX["knee"]["right"],
    COCO_KEYPOINT_INDEX["hip"]["left"],
    COCO_KEYPOINT_INDEX["hip"]["right"],
)


@dataclass(frozen=True)
class JointMeasure:
    """Giá trị đo 2D (góc độ hoặc tỷ lệ, làm tròn nửa lên 2 chữ số) ở bên `side` nhìn rõ hơn."""

    side: str
    angle_deg: float


def round_half_up(value: float, digits: int = 0) -> float:
    """Làm tròn nửa lên như `Math.round` của JS: `floor(value * 10**digits + 0.5) / 10**digits`."""
    # Không dùng round() của Python vì nó làm tròn kiểu ngân hàng, lệch với bản TypeScript (spec §6 ý 3).
    if not math.isfinite(value):
        return value
    scale = 10**digits
    return math.floor(value * scale + 0.5) / scale


def _vector_between(start: Point, end: Point) -> tuple[float, float] | None:
    x = float(end[0]) - float(start[0])
    y = float(end[1]) - float(start[1])
    if not math.isfinite(x) or not math.isfinite(y):
        return None
    return x, y


def angle_deg(a: Point, b: Point, c: Point) -> float | None:
    """Góc tại `b` giữa `b→a` và `b→c` (độ, [0, 180], 2 chữ số); `None` khi toạ độ không hữu hạn hoặc điểm trùng."""
    ba = _vector_between(b, a)
    bc = _vector_between(b, c)
    if ba is None or bc is None:
        return None
    length_product = math.hypot(*ba) * math.hypot(*bc)
    if length_product == 0 or not math.isfinite(length_product):
        return None
    dot = ba[0] * bc[0] + ba[1] * bc[1]
    # Sai số dấu phẩy động có thể đẩy cosin ra ngoài [-1, 1] khi ba điểm gần thẳng hàng, làm acos lỗi.
    cosine = min(1.0, max(-1.0, dot / length_product))
    return round_half_up(math.acos(cosine) * DEGREES_PER_RADIAN, ANGLE_DIGITS)


def _is_pose_array(pose: object) -> TypeGuard[np.ndarray]:
    return (
        isinstance(pose, np.ndarray)
        and pose.shape == (COCO_KEYPOINT_COUNT, POSE_COLUMNS)
        and pose.dtype.kind in "fiu"
    )


def _side_rows(pose: np.ndarray, joint: Sequence[str], side: str) -> np.ndarray:
    return pose[[COCO_KEYPOINT_INDEX[name][side] for name in joint]]


def _side_score(pose: np.ndarray, joint: Sequence[str], side: str) -> float | None:
    """Độ tin cậy nhỏ nhất của 3 điểm; `None` khi có x, y hoặc độ tin cậy không hữu hạn (NaN lọt qua mọi phép so)."""
    rows = _side_rows(pose, joint, side)
    if not np.isfinite(rows).all():
        return None
    return float(rows[:, 2].min())


def pick_side(pose: np.ndarray | None, joint: Sequence[str], min_visibility: float) -> str | None:
    """Bên có điểm tin cậy cao hơn (bằng nhau chọn `left`); điểm tốt nhất dưới `min_visibility` thì `None`."""
    if not _is_pose_array(pose):
        return None
    left = _side_score(pose, joint, "left")
    right = _side_score(pose, joint, "right")
    is_right_better = right is not None and (left is None or right > left)
    side = "right" if is_right_better else "left"
    score = right if is_right_better else left
    if score is None or score < min_visibility:
        return None
    return side


def measure_joint(pose: np.ndarray | None, joint: Sequence[str], min_visibility: float) -> JointMeasure | None:
    """Góc 2D tại khớp giữa của `joint` ở bên do `pick_side` chọn; không chọn được bên hoặc góc lỗi thì `None`."""
    side = pick_side(pose, joint, min_visibility)
    if side is None or pose is None:
        return None
    first, middle, last = (tuple(row[:2]) for row in _side_rows(pose, joint, side))
    angle = angle_deg(first, middle, last)
    if angle is None:
        return None
    return JointMeasure(side, angle)


def measure_segment_tilt(
    pose: np.ndarray | None,
    segment: Sequence[str],
    axis: str,
    min_visibility: float,
) -> JointMeasure | None:
    """Góc nghiêng 2D ([0, 90] độ, làm tròn 2 chữ số) của đoạn 2 khớp so với trục `vertical`/`horizontal`."""
    if axis not in VALID_TILT_AXES:
        raise ValueError(f"axis không hợp lệ: {axis!r}")
    side = pick_side(pose, segment, min_visibility)
    if side is None or pose is None:
        return None
    start, end = (tuple(row[:2]) for row in _side_rows(pose, segment, side))
    vec = _vector_between(start, end)
    if vec is None:
        return None
    vx, vy = vec
    length = math.hypot(vx, vy)
    if length == 0 or not math.isfinite(length):
        return None
    raw_deg = (
        math.atan2(abs(vx), abs(vy)) if axis == "vertical" else math.atan2(abs(vy), abs(vx))
    ) * DEGREES_PER_RADIAN
    return JointMeasure(side, round_half_up(raw_deg, ANGLE_DIGITS))


def measure_x_alignment(
    pose: np.ndarray | None,
    points: Sequence[str],
    min_visibility: float,
) -> JointMeasure | None:
    """Độ lệch ngang giữa 2 khớp chuẩn hoá theo chiều dài thân cùng bên (làm tròn nửa lên 2 chữ số)."""
    required_joints = (*points, "shoulder", "hip")
    side = pick_side(pose, required_joints, min_visibility)
    if side is None or pose is None:
        return None
    first, second, shoulder, hip = (tuple(row[:2]) for row in _side_rows(pose, required_joints, side))
    torso_vec = _vector_between(shoulder, hip)
    if torso_vec is None:
        return None
    torso_len = math.hypot(*torso_vec)
    if torso_len == 0 or not math.isfinite(torso_len):
        return None
    dx = abs(float(first[0]) - float(second[0]))
    if not math.isfinite(dx):
        return None
    ratio = dx / torso_len
    if not math.isfinite(ratio):
        return None
    return JointMeasure(side, round_half_up(ratio, ANGLE_DIGITS))


def measure_knee_valgus(pose: np.ndarray | None, min_visibility: float) -> JointMeasure | None:
    """Tỷ lệ khoảng cách ngang 2 gối / 2 hông (góc chính diện, quy ước `side='left'`, làm tròn 2 chữ số)."""
    if not _is_pose_array(pose):
        return None
    rows = pose[list(KNEE_VALGUS_INDICES)]
    if not np.isfinite(rows).all() or float(rows[:, 2].min()) < min_visibility:
        return None
    left_knee, right_knee, left_hip, right_hip = rows
    hip_width = abs(float(left_hip[0]) - float(right_hip[0]))
    if hip_width == 0 or not math.isfinite(hip_width):
        return None
    knee_width = abs(float(left_knee[0]) - float(right_knee[0]))
    if not math.isfinite(knee_width):
        return None
    ratio = knee_width / hip_width
    if not math.isfinite(ratio):
        return None
    return JointMeasure("left", round_half_up(ratio, ANGLE_DIGITS))

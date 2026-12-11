"""Khung thân 3D, xoay camera yaw/pitch, chiếu 2D và đo góc 3D/2D cho E3 (spec ai-pose-standards-v3 §2.5)."""

import math
from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType

import numpy as np

from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import SW12, SW12_COUNT, sw12_to_coco17
from app.video_worker.geometry import measure_joint, measure_segment_tilt

_EPS = 1e-9
_MIN_VISIBILITY = 0.5
_VALID_SIDES = ("left", "right")
_SW12_INDEX: Mapping[str, int] = MappingProxyType({name: idx for idx, name in enumerate(SW12)})

MEASUREMENTS: tuple[str, ...] = (
    "angle:hip-knee-ankle",
    "angle:shoulder-hip-knee",
    "angle:shoulder-elbow-wrist",
    "angle:shoulder-hip-ankle",
    "tilt:hip-shoulder:vertical",
    "tilt:hip-shoulder:horizontal",
)

_ANGLE_SPECS: Mapping[str, tuple[str, str, str]] = MappingProxyType({
    "angle:hip-knee-ankle": ("hip", "knee", "ankle"),
    "angle:shoulder-hip-knee": ("shoulder", "hip", "knee"),
    "angle:shoulder-elbow-wrist": ("shoulder", "elbow", "wrist"),
    "angle:shoulder-hip-ankle": ("shoulder", "hip", "ankle"),
})

_TILT_SPECS: Mapping[str, tuple[tuple[str, str], str]] = MappingProxyType({
    "tilt:hip-shoulder:vertical": (("hip", "shoulder"), "vertical"),
    "tilt:hip-shoulder:horizontal": (("hip", "shoulder"), "horizontal"),
})


@dataclass(frozen=True)
class BodyFrame:
    """Hệ trục trực chuẩn gắn với thân người tại một khung hình 3D và tâm hông."""

    up: np.ndarray
    lateral: np.ndarray
    forward: np.ndarray
    hip_center: np.ndarray


@dataclass(frozen=True)
class CameraSpec:
    """Tham số đặt camera (độ); có `focal` và `distance` thì chiếu phối cảnh, mặc định trực giao."""

    yaw_deg: float
    pitch_deg: float = 0.0
    focal: float | None = None
    distance: float | None = None


def validate_up_axis(up_axis: int) -> int:
    """Kiểm tra chỉ số trục hướng lên `up_axis` nằm trong `{0, 1, 2}`."""
    if isinstance(up_axis, bool) or not isinstance(up_axis, int) or up_axis not in (0, 1, 2):
        raise EvalConfigError(f"up_axis phải là số nguyên 0, 1 hoặc 2, nhận {up_axis!r}")
    return up_axis


def _as_sw12_array(points: np.ndarray, cols: int, name: str) -> np.ndarray:
    arr = np.asarray(points, dtype=np.float64)
    if arr.ndim != 2 or arr.shape != (SW12_COUNT, cols):
        raise EvalConfigError(f"{name} phải có shape ({SW12_COUNT}, {cols}), nhận {arr.shape}")
    return arr


def _validate_perspective(focal: float | None, distance: float | None) -> None:
    if (focal is None) != (distance is None):
        raise EvalConfigError("phép chiếu phối cảnh cần truyền đủ cả focal và distance")
    if focal is None or distance is None:
        return
    if not math.isfinite(focal) or focal <= 0.0:
        raise EvalConfigError(f"focal phải là số dương hữu hạn, nhận {focal!r}")
    if not math.isfinite(distance) or distance <= 0.0:
        raise EvalConfigError(f"distance phải là số dương hữu hạn, nhận {distance!r}")


def _validate_camera(camera: CameraSpec) -> None:
    if not math.isfinite(camera.yaw_deg) or not math.isfinite(camera.pitch_deg):
        raise EvalConfigError("yaw_deg và pitch_deg phải là số hữu hạn")
    if abs(camera.pitch_deg) >= 90.0:
        raise EvalConfigError(f"pitch_deg phải nằm trong (-90, 90), nhận {camera.pitch_deg!r}")
    _validate_perspective(camera.focal, camera.distance)


def build_body_frame(points3d: np.ndarray, up_axis: int = 2) -> BodyFrame | None:
    """Dựng khung thân `(up, lateral, forward)` từ mảng SW12 `(12, 3)`; lateral suy biến trả `None`."""
    axis = validate_up_axis(up_axis)
    arr = _as_sw12_array(points3d, 3, "points3d")
    if not np.all(np.isfinite(arr)):
        return None
    up = np.zeros(3, dtype=np.float64)
    up[axis] = 1.0
    left_hip = arr[_SW12_INDEX["left_hip"]]
    right_hip = arr[_SW12_INDEX["right_hip"]]
    raw_lateral = left_hip - right_hip
    proj_lateral = raw_lateral - float(np.dot(raw_lateral, up)) * up
    norm = float(np.linalg.norm(proj_lateral))
    if norm <= _EPS:
        return None
    lateral = proj_lateral / norm
    forward = np.cross(up, lateral)
    hip_center = 0.5 * (left_hip + right_hip)
    return BodyFrame(up=up, lateral=lateral, forward=forward, hip_center=hip_center)


def _camera_basis(frame: BodyFrame, camera: CameraSpec) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    _validate_camera(camera)
    yaw_rad = math.radians(camera.yaw_deg)
    pitch_rad = math.radians(camera.pitch_deg)
    horiz = math.cos(yaw_rad) * frame.lateral + math.sin(yaw_rad) * frame.forward
    # pitch dương nghiêng hướng nhìn camera xuống phía dưới theo trục -up.
    direction = math.cos(pitch_rad) * horiz - math.sin(pitch_rad) * frame.up
    direction = direction / float(np.linalg.norm(direction))
    right_raw = np.cross(direction, frame.up)
    right_norm = float(np.linalg.norm(right_raw))
    if right_norm <= _EPS:
        raise EvalConfigError("hướng nhìn camera song song trục up, không dựng được mặt phẳng chiếu")
    right = right_raw / right_norm
    screen_up = np.cross(right, direction)
    return right, screen_up, direction


def to_camera_coords(points3d: np.ndarray, frame: BodyFrame, camera: CameraSpec) -> np.ndarray:
    """Xoay điểm 3D sang hệ toạ độ camera trực chuẩn `[p·r, -(p·s), p·d]`, bảo toàn độ dài xương."""
    arr = _as_sw12_array(points3d, 3, "points3d")
    right, screen_up, direction = _camera_basis(frame, camera)
    return np.column_stack((arr @ right, -(arr @ screen_up), arr @ direction))


def project_2d(points3d: np.ndarray, frame: BodyFrame, camera: CameraSpec) -> np.ndarray | None:
    """Chiếu SW12 3D sang 2D `(12, 2)` (trục y hướng xuống); phối cảnh có điểm sau camera thì trả `None`."""
    arr = _as_sw12_array(points3d, 3, "points3d")
    right, screen_up, direction = _camera_basis(frame, camera)
    if camera.focal is None or camera.distance is None:
        return np.column_stack((arr @ right, -(arr @ screen_up)))
    relative = arr - frame.hip_center
    depth = camera.distance + (relative @ direction)
    if not np.all(np.isfinite(depth)) or bool(np.any(depth <= _EPS)):
        return None
    x_proj = camera.focal * (relative @ right) / depth
    y_proj = camera.focal * (-(relative @ screen_up)) / depth
    return np.column_stack((x_proj, y_proj))


def _angle_3d(first: np.ndarray, middle: np.ndarray, last: np.ndarray) -> float | None:
    vec_a = first - middle
    vec_c = last - middle
    norm_product = float(np.linalg.norm(vec_a)) * float(np.linalg.norm(vec_c))
    if norm_product <= _EPS or not math.isfinite(norm_product):
        return None
    cosine = max(-1.0, min(1.0, float(np.dot(vec_a, vec_c)) / norm_product))
    return math.degrees(math.acos(cosine))


def _tilt_3d(start: np.ndarray, end: np.ndarray, up: np.ndarray, axis: str) -> float | None:
    vec = end - start
    length = float(np.linalg.norm(vec))
    if length <= _EPS or not math.isfinite(length):
        return None
    # Gập góc so với trục `up` về [0, 90] để khớp quy ước `geometry.measure_segment_tilt`.
    cos_up = max(0.0, min(1.0, abs(float(np.dot(vec, up))) / length))
    vertical_deg = math.degrees(math.acos(cos_up))
    return vertical_deg if axis == "vertical" else 90.0 - vertical_deg


def measure_3d(points3d: np.ndarray, measurement: str, frame: BodyFrame, side: str = "left") -> float | None:
    """Tính góc thật 3D (độ) cho một phép đo trong `MEASUREMENTS` ở bên `side`."""
    arr = _as_sw12_array(points3d, 3, "points3d")
    if side not in _VALID_SIDES:
        raise EvalConfigError(f"side phải là 'left' hoặc 'right', nhận {side!r}")
    if measurement in _ANGLE_SPECS:
        first_name, mid_name, last_name = _ANGLE_SPECS[measurement]
        return _angle_3d(
            arr[_SW12_INDEX[f"{side}_{first_name}"]],
            arr[_SW12_INDEX[f"{side}_{mid_name}"]],
            arr[_SW12_INDEX[f"{side}_{last_name}"]],
        )
    if measurement in _TILT_SPECS:
        (start_name, end_name), axis = _TILT_SPECS[measurement]
        return _tilt_3d(
            arr[_SW12_INDEX[f"{side}_{start_name}"]],
            arr[_SW12_INDEX[f"{side}_{end_name}"]],
            frame.up,
            axis,
        )
    raise EvalConfigError(f"phép đo không được hỗ trợ: {measurement!r}")


def measure_2d(points2d: np.ndarray, measurement: str) -> float | None:
    """Tính góc 2D qua `geometry.measure_joint` / `measure_segment_tilt` trên mảng chiếu `(12, 2)`."""
    arr = _as_sw12_array(points2d, 2, "points2d")
    sw12_with_conf = np.column_stack((arr, np.ones(SW12_COUNT, dtype=np.float64)))
    coco17 = sw12_to_coco17(sw12_with_conf)
    if measurement in _ANGLE_SPECS:
        result = measure_joint(coco17, _ANGLE_SPECS[measurement], _MIN_VISIBILITY)
        return None if result is None else result.angle_deg
    if measurement in _TILT_SPECS:
        segment, axis = _TILT_SPECS[measurement]
        result = measure_segment_tilt(coco17, segment, axis, _MIN_VISIBILITY)
        return None if result is None else result.angle_deg
    raise EvalConfigError(f"phép đo không được hỗ trợ: {measurement!r}")


def shoulder_torso_ratio(points2d: np.ndarray) -> float | None:
    """Tỉ lệ khoảng cách 2D hai vai / chiều dài thân trung bình hai bên (khớp `framing.ts:isWrongAngle`)."""
    arr = _as_sw12_array(points2d, 2, "points2d")
    left_shoulder = arr[_SW12_INDEX["left_shoulder"]]
    right_shoulder = arr[_SW12_INDEX["right_shoulder"]]
    left_hip = arr[_SW12_INDEX["left_hip"]]
    right_hip = arr[_SW12_INDEX["right_hip"]]
    if not np.all(np.isfinite((left_shoulder, right_shoulder, left_hip, right_hip))):
        return None
    left_torso = math.hypot(float(left_shoulder[0] - left_hip[0]), float(left_shoulder[1] - left_hip[1]))
    right_torso = math.hypot(float(right_shoulder[0] - right_hip[0]), float(right_shoulder[1] - right_hip[1]))
    heights = [height for height in (left_torso, right_torso) if height > 0.0]
    if not heights:
        return None
    torso = sum(heights) / len(heights)
    span = math.hypot(float(left_shoulder[0] - right_shoulder[0]), float(left_shoulder[1] - right_shoulder[1]))
    return span / torso

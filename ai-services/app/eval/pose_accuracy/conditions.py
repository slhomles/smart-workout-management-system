"""Điều kiện nhiễu E4 tất định theo `sample_id` cho đánh giá độ bền tư thế (spec §2.8)."""

import hashlib
import io
from collections.abc import Callable, Mapping
from types import MappingProxyType

import numpy as np
from PIL import Image

from app.eval.noise import FrameContext, corrupt_frame
from app.eval.pose_accuracy.predictions import CONDITIONS
from app.eval.pose_data.errors import EvalConfigError, EvalDependencyError

NOISE_PRESET_CONDITIONS: tuple[str, ...] = (
    "low_light",
    "motion_blur",
    "camera_shake",
    "occlusion",
    "combined_gym",
)
JPEG_QUALITY = 10
DOWNSCALE_FACTORS: Mapping[str, float] = MappingProxyType({
    "downscale_0.5": 0.5,
    "downscale_0.25": 0.25,
})
NOISE_PROGRESS = 0.5

_ConditionHandler = Callable[[np.ndarray, str, str], np.ndarray]


def seed_for(sample_id: str) -> int:
    """Trả seed 32-bit tất định từ 4 byte đầu của SHA-256(`sample_id`)."""
    digest = hashlib.sha256(sample_id.encode("utf-8")).digest()
    return int.from_bytes(digest[:4], "big")


def validate_condition(condition: str) -> str:
    """Kiểm tên điều kiện thuộc danh mục E4 (`CONDITIONS`); ném `EvalConfigError` nếu lạ."""
    if condition not in CONDITIONS:
        raise EvalConfigError(f'điều kiện nhiễu không hợp lệ: "{condition}"')
    return condition


def _apply_clean(image_rgb: np.ndarray, _condition: str, _sample_id: str) -> np.ndarray:
    return image_rgb


def _apply_noise_preset(image_rgb: np.ndarray, condition: str, sample_id: str) -> np.ndarray:
    bgr = np.ascontiguousarray(image_rgb[:, :, ::-1])
    rng = np.random.default_rng(seed_for(sample_id))
    ctx = FrameContext(progress=NOISE_PROGRESS)
    try:
        corrupted_bgr = corrupt_frame(bgr, condition, rng, ctx)
    except ImportError as exc:
        raise EvalDependencyError(
            f'cần opencv (cv2) để áp điều kiện "{condition}": pip install -r requirements-ml.txt'
        ) from exc
    return np.ascontiguousarray(corrupted_bgr[:, :, ::-1])


def _apply_jpeg_q10(image_rgb: np.ndarray, _condition: str, _sample_id: str) -> np.ndarray:
    buffer = io.BytesIO()
    Image.fromarray(image_rgb).save(buffer, format="JPEG", quality=JPEG_QUALITY)
    buffer.seek(0)
    with Image.open(buffer) as decoded:
        return np.array(decoded.convert("RGB"), dtype=np.uint8)


def _apply_downscale(image_rgb: np.ndarray, condition: str, _sample_id: str) -> np.ndarray:
    factor = DOWNSCALE_FACTORS[condition]
    height, width = image_rgb.shape[:2]
    small_size = (max(1, round(width * factor)), max(1, round(height * factor)))
    source = Image.fromarray(image_rgb)
    small = source.resize(small_size, Image.Resampling.BILINEAR)
    restored = small.resize((width, height), Image.Resampling.BILINEAR)
    return np.array(restored, dtype=np.uint8)


_HANDLERS: Mapping[str, _ConditionHandler] = MappingProxyType({
    "clean": _apply_clean,
    **{name: _apply_noise_preset for name in NOISE_PRESET_CONDITIONS},
    "jpeg_q10": _apply_jpeg_q10,
    **{name: _apply_downscale for name in DOWNSCALE_FACTORS},
})


def apply_condition(image_rgb: np.ndarray, condition: str, sample_id: str) -> np.ndarray:
    """Áp điều kiện nhiễu E4 lên ảnh RGB `uint8` `(H, W, 3)` và trả ảnh RGB cùng kích thước."""
    valid_condition = validate_condition(condition)
    return _HANDLERS[valid_condition](image_rgb, valid_condition, sample_id)

"""Bộ gây nhiễu thực tế cho video tập gym và ảnh thiết bị (thiếu sáng, rung tay, mờ, che khuất, nén nặng).

Mọi import `cv2` nằm trong hàm để package không kéo OpenCV vào CI nhẹ (`requirements.txt`).
"""

from __future__ import annotations

import io
import math
import shutil
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

VIDEO_NOISE_PRESETS: tuple[str, ...] = (
    "low_light",
    "motion_blur",
    "camera_shake",
    "occlusion",
    "passerby",
    "heavy_compression",
    "combined_gym",
)
IMAGE_NOISE_PRESETS: tuple[str, ...] = ("low_light", "motion_blur", "rotate_crop")

LOW_LIGHT_SCALE = 0.35
LOW_LIGHT_NOISE_STD = 18.0
BLUR_KERNEL_SIZE = 15
SHAKE_MAX_PX = 12.0
SHAKE_MAX_DEG = 2.5
OCCLUSION_WINDOW = (0.35, 0.58)
PASSERBY_WINDOW = (0.30, 0.65)
FFMPEG_COMPRESS_CRF = "42"
FFMPEG_TIMEOUT_SECONDS = 120


@dataclass(frozen=True)
class FrameContext:
    """Thông tin phụ trợ của một frame trong chuỗi video để tạo hiệu ứng theo thời gian."""

    progress: float
    anchor_patch: np.ndarray | None = None


def _apply_low_light(frame: np.ndarray, rng: np.random.Generator, _ctx: FrameContext) -> np.ndarray:
    dark = frame.astype(np.float32) * LOW_LIGHT_SCALE
    noise = rng.normal(0.0, LOW_LIGHT_NOISE_STD, size=frame.shape).astype(np.float32)
    return np.clip(dark + noise, 0.0, 255.0).astype(np.uint8)


def _apply_motion_blur(frame: np.ndarray, _rng: np.random.Generator, _ctx: FrameContext) -> np.ndarray:
    import cv2

    kernel = np.zeros((BLUR_KERNEL_SIZE, BLUR_KERNEL_SIZE), dtype=np.float32)
    kernel[BLUR_KERNEL_SIZE // 2, :] = 1.0 / BLUR_KERNEL_SIZE
    return cv2.filter2D(frame, -1, kernel)


def _apply_camera_shake(frame: np.ndarray, rng: np.random.Generator, _ctx: FrameContext) -> np.ndarray:
    import cv2

    h, w = frame.shape[:2]
    angle = float(rng.uniform(-SHAKE_MAX_DEG, SHAKE_MAX_DEG))
    dx = float(rng.uniform(-SHAKE_MAX_PX, SHAKE_MAX_PX))
    dy = float(rng.uniform(-SHAKE_MAX_PX, SHAKE_MAX_PX))
    mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0)
    mat[0, 2] += dx
    mat[1, 2] += dy
    return cv2.warpAffine(frame, mat, (w, h), borderMode=cv2.BORDER_REPLICATE)


def _apply_occlusion(frame: np.ndarray, _rng: np.random.Generator, ctx: FrameContext) -> np.ndarray:
    start, end = OCCLUSION_WINDOW
    if not (start <= ctx.progress <= end):
        return frame
    out = frame.copy()
    _, w = out.shape[:2]
    ratio = (ctx.progress - start) / max(1e-6, end - start)
    bar_w = max(24, int(w * 0.24))
    left = int((w + bar_w) * ratio) - bar_w
    x1, x2 = max(0, left), min(w, left + bar_w)
    if x2 > x1:
        out[:, x1:x2] = (out[:, x1:x2].astype(np.float32) * 0.12).astype(np.uint8)
    return out


def _apply_passerby(frame: np.ndarray, _rng: np.random.Generator, ctx: FrameContext) -> np.ndarray:
    """Dán hình người phóng to 1.35x đi ngang tiền cảnh để kiểm tra khả năng chống nhảy đối tượng."""
    start, end = PASSERBY_WINDOW
    if ctx.anchor_patch is None or not (start <= ctx.progress <= end):
        return frame
    out = frame.copy()
    h, w = out.shape[:2]
    ph, pw = ctx.anchor_patch.shape[:2]
    ratio = (ctx.progress - start) / max(1e-6, end - start)
    left = int((w + pw) * ratio) - pw
    sx1, dx1 = max(0, -left), max(0, left)
    dx2 = min(w, left + pw)
    width = dx2 - dx1
    if width <= 0:
        return out
    dy1 = max(0, h - ph)
    patch_h = min(ph, h - dy1)
    out[dy1 : dy1 + patch_h, dx1 : dx1 + width] = ctx.anchor_patch[:patch_h, sx1 : sx1 + width]
    return out


def _apply_combined(frame: np.ndarray, rng: np.random.Generator, ctx: FrameContext) -> np.ndarray:
    step = _apply_low_light(frame, rng, ctx)
    step = _apply_camera_shake(step, rng, ctx)
    return _apply_occlusion(step, rng, ctx)


_FRAME_EFFECTS: dict[str, Callable[[np.ndarray, np.random.Generator, FrameContext], np.ndarray]] = {
    "low_light": _apply_low_light,
    "motion_blur": _apply_motion_blur,
    "camera_shake": _apply_camera_shake,
    "occlusion": _apply_occlusion,
    "passerby": _apply_passerby,
    "combined_gym": _apply_combined,
}


def _make_passerby_patch(frame: np.ndarray) -> np.ndarray:
    """Cắt vùng giữa frame đầu và phóng to làm đối tượng đi ngang có bounding box lớn hơn người tập."""
    import cv2

    h, w = frame.shape[:2]
    crop = frame[int(h * 0.05) : int(h * 0.98), int(w * 0.25) : int(w * 0.75)]
    target_w = max(32, min(int(w * 0.58), int(crop.shape[1] * 1.25)))
    target_h = max(32, min(h, int(crop.shape[0] * 1.15)))
    return cv2.resize(crop, (target_w, target_h), interpolation=cv2.INTER_LINEAR)


def corrupt_frame(
    frame: np.ndarray,
    preset: str,
    rng: np.random.Generator,
    ctx: FrameContext | None = None,
) -> np.ndarray:
    """Áp dụng một preset nhiễu lên một frame BGR."""
    effect = _FRAME_EFFECTS.get(preset)
    if effect is None:
        raise ValueError(f"unsupported frame noise preset: {preset}")
    return effect(frame, rng, ctx or FrameContext(progress=0.5))


def _compress_video_ffmpeg(src: Path, dst: Path) -> Path:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is required for heavy_compression preset")
    dst.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
            "-vf", "scale=320:-2,scale=iw*2:ih*2:flags=bilinear",
            "-c:v", "libx264", "-crf", FFMPEG_COMPRESS_CRF,
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(dst),
        ],
        capture_output=True, text=True, timeout=FFMPEG_TIMEOUT_SECONDS, check=False,
    )
    if proc.returncode != 0 or not dst.is_file():
        raise RuntimeError(f"ffmpeg heavy_compression failed (rc={proc.returncode})")
    return dst


def corrupt_video(src: Path, dst: Path, preset: str, seed: int = 42) -> Path:
    """Tạo bản video nhiễu từ `src` ghi ra `dst` theo `preset` đã chọn."""
    if preset == "heavy_compression":
        return _compress_video_ffmpeg(src, dst)
    if preset not in _FRAME_EFFECTS:
        raise ValueError(f"unsupported video noise preset: {preset}")

    import cv2

    cap = cv2.VideoCapture(str(src))
    if not cap.isOpened():
        cap.release()
        raise RuntimeError(f"cannot open source video: {src.name}")
    fps = float(cap.get(cv2.CAP_PROP_FPS))
    fps = fps if math.isfinite(fps) and 0 < fps <= 240.0 else 30.0
    width, height = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = max(1, int(cap.get(cv2.CAP_PROP_FRAME_COUNT)))

    dst.parent.mkdir(parents=True, exist_ok=True)
    fourcc = getattr(cv2, "VideoWriter_fourcc")(*"mp4v")
    writer = cv2.VideoWriter(str(dst), fourcc, fps, (width, height))
    rng = np.random.default_rng(seed)
    patch: np.ndarray | None = None
    try:
        idx = 0
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if patch is None and preset == "passerby":
                patch = _make_passerby_patch(frame)
            ctx = FrameContext(progress=idx / max(1, total - 1), anchor_patch=patch)
            writer.write(corrupt_frame(frame, preset, rng, ctx))
            idx += 1
    finally:
        cap.release()
        writer.release()
    return dst


def corrupt_image_bytes(raw: bytes, preset: str, seed: int = 42) -> bytes:
    """Tạo bản ảnh nhiễu JPEG (dùng PIL + numpy, không cần OpenCV) cho test nhận diện thiết bị."""
    if preset not in IMAGE_NOISE_PRESETS:
        raise ValueError(f"unsupported image noise preset: {preset}")
    image = Image.open(io.BytesIO(raw)).convert("RGB")
    rng = np.random.default_rng(seed)
    quality = 85
    if preset == "low_light":
        arr = np.asarray(ImageEnhance.Brightness(image).enhance(0.35), dtype=np.float32)
        arr = np.clip(arr + rng.normal(0.0, 16.0, size=arr.shape), 0.0, 255.0).astype(np.uint8)
        image = Image.fromarray(arr)
    elif preset == "motion_blur":
        image = image.filter(ImageFilter.GaussianBlur(radius=4.5))
    else:
        w, h = image.size
        image = image.rotate(12.0, expand=False).crop((int(w * 0.1), int(h * 0.1), int(w * 0.9), int(h * 0.9)))
        quality = 25
    buf = io.BytesIO()
    image.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()

"""Đọc, ghi và vẽ video cho worker; cài đặt thật dùng OpenCV (spec ai-video-worker §2.1, §6 ý 10).

`cv2` chỉ được import bên trong từng hàm cần dùng: OpenCV nằm ở `requirements-ml.txt`, không có trong môi trường
test/CI. Message exception không chứa đường dẫn file vì đó là file tạm của job (spec §6 ý 11).
"""

import logging
import math
import shutil
import subprocess
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from app.video_worker.skeleton import Segment

logger = logging.getLogger(__name__)

# Màu theo thứ tự BGR của OpenCV: cạnh thuộc khớp vi phạm màu đỏ, cạnh thường màu xanh (spec §6 ý 10).
VIOLATION_COLOR_BGR = (0, 0, 255)
NORMAL_COLOR_BGR = (0, 255, 0)
REP_TEXT_COLOR_BGR = (255, 255, 255)
SEGMENT_THICKNESS = 3
JOINT_RADIUS = 4
# Độ dày âm là quy ước của OpenCV để tô kín hình tròn.
FILLED_THICKNESS = -1
REP_TEXT_ORIGIN = (10, 30)
REP_TEXT_SCALE = 1.0
REP_TEXT_THICKNESS = 2
# `mp4v` cho file MP4 có hộp `ftyp`, qua được kiểm tra video kết quả của backend (spec §1, §6 ý 10).
MP4_FOURCC = "mp4v"
MAX_VALID_FPS = 240.0
DEFAULT_FALLBACK_FPS = 30.0
FFMPEG_TIMEOUT_SECONDS = 120


class VideoDecodeError(Exception):
    """Không mở hoặc không đọc được video nguồn."""


class VideoEncodeError(Exception):
    """Không mở được file video kết quả để ghi."""


class VideoSource(Protocol):
    """Video nguồn đã mở: FPS, kích thước pixel và các frame BGR theo thứ tự."""

    fps: float
    width: int
    height: int

    def frames(self) -> Iterator[np.ndarray]:
        """Lần lượt từng frame tới hết video."""
        ...


class VideoSink(Protocol):
    """Đích ghi video kết quả."""

    def write(self, frame: np.ndarray) -> None:
        """Ghi thêm một frame."""
        ...

    def close(self) -> None:
        """Đóng file, hoàn tất video."""
        ...


class VideoCodec(Protocol):
    """Mở video nguồn, mở đích ghi và vẽ khung xương lên frame."""

    def open_source(self, path: Path) -> VideoSource:
        """Mở video nguồn; lỗi thì ném `VideoDecodeError`."""
        ...

    def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> VideoSink:
        """Mở file ghi video `size` = (rộng, cao); lỗi thì ném `VideoEncodeError`."""
        ...

    def draw(self, frame: np.ndarray, segments: Sequence[Segment], rep_count: int) -> np.ndarray:
        """Vẽ các cạnh khung xương và số rep lên `frame`, trả lại frame đã vẽ."""
        ...


class _OpenCvSource:
    """Video nguồn đọc qua `cv2.VideoCapture`."""

    def __init__(self, capture: Any, fps: float, width: int, height: int) -> None:
        self._capture = capture
        self.fps = fps
        self.width = width
        self.height = height

    def frames(self) -> Iterator[np.ndarray]:
        """Đọc tới khi `read()` báo hết; luôn giải phóng capture, kể cả khi bên dùng dừng giữa chừng."""
        try:
            while True:
                is_read, frame = self._capture.read()
                if not is_read:
                    return
                yield frame
        finally:
            self._capture.release()


def _probe_fps_ffprobe(path: Path) -> float | None:
    """Đọc FPS trung bình bằng `ffprobe` khi video VFR làm OpenCV báo FPS bất thường (> 240)."""
    if not path.is_file() or not shutil.which("ffprobe"):
        return None
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True, timeout=15, check=False,
    )
    raw = proc.stdout.strip()
    if proc.returncode != 0 or not raw:
        return None
    num, sep, den = raw.partition("/")
    try:
        fps = float(num) / float(den) if sep else float(num)
    except (ValueError, ZeroDivisionError):
        return None
    return fps if math.isfinite(fps) and 0 < fps <= MAX_VALID_FPS else None


def sanitize_fps(fps: float, path: Path) -> float:
    """Kiểm FPS; lỗi `<= 0`/NaN/Inf thì ném `VideoDecodeError`, FPS VFR bất thường (> 240) thì hiệu chỉnh."""
    if not math.isfinite(fps) or fps <= 0:
        raise VideoDecodeError("source video has invalid fps")
    if fps <= MAX_VALID_FPS:
        return fps
    probed = _probe_fps_ffprobe(path)
    return probed if probed is not None else DEFAULT_FALLBACK_FPS


def transcode_to_h264(path: Path) -> bool:
    """Chuyển MP4 từ `mp4v` sang H.264 (`yuv420p` + `faststart`) để trình duyệt & iOS/Android phát được."""
    if not path.is_file() or not shutil.which("ffmpeg"):
        return False
    tmp_out = path.with_suffix(".h264.mp4")
    try:
        proc = subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(path), "-c:v", "libx264",
             "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-preset", "veryfast", str(tmp_out)],
            capture_output=True, text=True, timeout=FFMPEG_TIMEOUT_SECONDS, check=False,
        )
        if proc.returncode == 0 and tmp_out.is_file() and tmp_out.stat().st_size > 0:
            tmp_out.replace(path)
            return True
        logger.warning("video worker: ffmpeg h264 transcode failed (rc=%d); keeping mp4v", proc.returncode)
    except (OSError, subprocess.SubprocessError) as exc:
        logger.warning("video worker: ffmpeg h264 transcode skipped (%s)", type(exc).__name__)
    finally:
        tmp_out.unlink(missing_ok=True)
    return False


class _OpenCvSink:
    """Đích ghi video qua `cv2.VideoWriter`; có thể chuyển sang H.264 khi đóng file thật."""

    def __init__(self, writer: Any, path: Path, transcode_h264: bool = True) -> None:
        self._writer = writer
        self._path = path
        self._transcode_h264 = transcode_h264

    def write(self, frame: np.ndarray) -> None:
        """Ghi thêm một frame."""
        self._writer.write(frame)

    def close(self) -> None:
        """Giải phóng writer để OpenCV hoàn tất file MP4, rồi chuyển sang H.264 nếu file thật tồn tại."""
        self._writer.release()
        if self._transcode_h264:
            transcode_to_h264(self._path)


class OpenCvCodec:
    """`VideoCodec` dùng OpenCV (kèm chuẩn hoá FPS VFR và chuyển H.264 cho web/mobile)."""

    def __init__(self, transcode_h264: bool = True) -> None:
        self._transcode_h264 = transcode_h264

    def open_source(self, path: Path) -> VideoSource:
        """Mở video bằng `cv2.VideoCapture`; không mở được hoặc FPS không hợp lệ thì ném `VideoDecodeError`."""
        import cv2

        capture = cv2.VideoCapture(str(path))
        if not capture.isOpened():
            capture.release()
            raise VideoDecodeError("cannot open source video")
        raw_fps = float(capture.get(cv2.CAP_PROP_FPS))
        try:
            fps = sanitize_fps(raw_fps, path)
        except VideoDecodeError:
            capture.release()
            raise
        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        return _OpenCvSource(capture, fps, width, height)

    def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> VideoSink:
        """Mở `cv2.VideoWriter` fourcc `mp4v`; không mở được thì ném `VideoEncodeError`."""
        import cv2

        fourcc = getattr(cv2, "VideoWriter_fourcc")(*MP4_FOURCC)
        writer = cv2.VideoWriter(str(path), fourcc, fps, size)
        if not writer.isOpened():
            writer.release()
            raise VideoEncodeError("cannot open result video for writing")
        return _OpenCvSink(writer, path, transcode_h264=self._transcode_h264)

    def draw(self, frame: np.ndarray, segments: Sequence[Segment], rep_count: int) -> np.ndarray:
        """Vẽ cạnh (đỏ nếu vi phạm, xanh nếu không), chấm khớp ở hai đầu và chữ `Rep: n`; trả lại `frame`."""
        import cv2

        for segment in segments:
            color = VIOLATION_COLOR_BGR if segment.is_violation else NORMAL_COLOR_BGR
            cv2.line(frame, segment.start, segment.end, color, SEGMENT_THICKNESS, cv2.LINE_AA)
            for point in (segment.start, segment.end):
                cv2.circle(frame, point, JOINT_RADIUS, color, FILLED_THICKNESS, cv2.LINE_AA)
        cv2.putText(frame, f"Rep: {rep_count}", REP_TEXT_ORIGIN, cv2.FONT_HERSHEY_SIMPLEX, REP_TEXT_SCALE,
                    REP_TEXT_COLOR_BGR, REP_TEXT_THICKNESS, cv2.LINE_AA)
        return frame

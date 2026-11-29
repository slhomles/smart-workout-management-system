"""Đọc, ghi và vẽ video cho worker; cài đặt thật dùng OpenCV (spec ai-video-worker §2.1, §6 ý 10).

`cv2` chỉ được import bên trong từng hàm cần dùng: OpenCV nằm ở `requirements-ml.txt`, không có trong môi trường
test/CI. Message exception không chứa đường dẫn file vì đó là file tạm của job (spec §6 ý 11).
"""

import math
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from app.video_worker.skeleton import Segment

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


class _OpenCvSink:
    """Đích ghi video qua `cv2.VideoWriter`."""

    def __init__(self, writer: Any) -> None:
        self._writer = writer

    def write(self, frame: np.ndarray) -> None:
        """Ghi thêm một frame."""
        self._writer.write(frame)

    def close(self) -> None:
        """Giải phóng writer để OpenCV hoàn tất file MP4."""
        self._writer.release()


class OpenCvCodec:
    """`VideoCodec` dùng OpenCV."""

    def open_source(self, path: Path) -> VideoSource:
        """Mở video bằng `cv2.VideoCapture`; không mở được hoặc FPS không hợp lệ thì ném `VideoDecodeError`."""
        import cv2

        capture = cv2.VideoCapture(str(path))
        if not capture.isOpened():
            capture.release()
            raise VideoDecodeError("cannot open source video")
        fps = float(capture.get(cv2.CAP_PROP_FPS))
        # FPS là mẫu số khi đổi chỉ số frame ra mili giây; 0, âm hay NaN thì không tính được thời gian rep.
        if not math.isfinite(fps) or fps <= 0:
            capture.release()
            raise VideoDecodeError("source video has invalid fps")
        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        return _OpenCvSource(capture, fps, width, height)

    def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> VideoSink:
        """Mở `cv2.VideoWriter` fourcc `mp4v`; không mở được thì ném `VideoEncodeError`."""
        import cv2

        fourcc = cv2.VideoWriter_fourcc(*MP4_FOURCC)
        writer = cv2.VideoWriter(str(path), fourcc, fps, size)
        if not writer.isOpened():
            writer.release()
            raise VideoEncodeError("cannot open result video for writing")
        return _OpenCvSink(writer)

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

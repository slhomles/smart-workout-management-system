"""Runner bọc MediaPipe Pose Landmarker và YOLOv8-Pose cho harness đánh giá khớp (spec §2.7)."""

import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from app.eval.pose_accuracy.predictions import MODEL_ID_PATTERN
from app.eval.pose_data.errors import EvalConfigError, EvalDependencyError
from app.eval.pose_data.joints import to_sw12
from app.eval.pose_data.registry import sha256_file
from app.video_worker.pose_model import MODEL_VERSION, PoseEstimator, load_yolo_pose

BLAZEPOSE_VARIANTS: tuple[str, ...] = ("lite", "full", "heavy")
BLAZEPOSE_MODES: tuple[str, ...] = ("image", "video")
BLAZEPOSE_NUM_POSES = 1
# Mặc định của MediaPipe, app không đặt (spec §2.7).
BLAZEPOSE_MIN_DETECTION_CONFIDENCE = 0.5
BLAZEPOSE_MIN_PRESENCE_CONFIDENCE = 0.5
BLAZEPOSE_MIN_TRACKING_CONFIDENCE = 0.5

SHA12_LEN = 12
NOHASH_LABEL = "nohash"
MS_PER_SECOND = 1000.0


@dataclass(frozen=True)
class RunnerOutput:
    """Kết quả suy luận một khung: 12 khớp SW12 pixel (hoặc `None`) và độ trễ thuần model (ms)."""

    joints: np.ndarray | None
    latency_ms: float


class PoseRunner(Protocol):
    """Giao diện chung cho các runner ước lượng tư thế trên ảnh RGB."""

    @property
    def model_id(self) -> str:
        """Mã định danh model dạng `<tên>@<phiên bản>+<sha12|nohash>`."""
        ...

    def predict(self, image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput:
        """Chạy suy luận trên ảnh RGB `(H, W, 3)` tại mốc thời gian `t_ms` (ms)."""
        ...

    def start_video(self, video_id: str) -> None:
        """Đặt lại trạng thái theo dõi khi chuyển sang video hoặc ảnh độc lập mới."""
        ...


def file_sha12(path: Path) -> str:
    """Trả 12 ký tự hex đầu của mã băm SHA-256 của tệp trọng số."""
    return sha256_file(path)[:SHA12_LEN]


def build_model_id(name: str, version: str, sha12: str) -> str:
    """Ghép và kiểm `model_id` theo hợp đồng C3 (`<tên>@<phiên bản>+<sha12|nohash>`)."""
    if not name or "@" in name or "@" in version or "+" in version:
        raise EvalConfigError(
            f'thành phần model_id không hợp lệ: name="{name}", version="{version}"'
        )
    candidate = f"{name}@{version}+{sha12}"
    if MODEL_ID_PATTERN.fullmatch(candidate) is None:
        raise EvalConfigError(f'model_id không hợp lệ: "{candidate}"')
    return candidate


def _import_mediapipe() -> Any:
    """Import `mediapipe` lười trong hàm để CI nhẹ không cần `requirements-ml.txt`."""
    try:
        import mediapipe as mp
    except ImportError as exc:
        raise EvalDependencyError(
            "cần mediapipe để chạy BlazePoseRunner: pip install -r requirements-ml.txt"
        ) from exc
    return mp


def _landmarks_to_sw12(pose_landmarks: Any, width: int, height: int) -> np.ndarray | None:
    """Chuyển danh sách landmark MediaPipe (33 điểm chuẩn hoá) sang `(12, 3)` SW12 pixel."""
    if not pose_landmarks:
        return None
    person = pose_landmarks[0]
    rows = [
        [
            float(lm.x) * width,
            float(lm.y) * height,
            0.0 if lm.visibility is None else float(lm.visibility),
        ]
        for lm in person
    ]
    sw12 = to_sw12(np.asarray(rows, dtype=np.float64), "blazepose33")
    sw12[:, 2] = np.clip(sw12[:, 2], 0.0, 1.0)
    return sw12


class BlazePoseRunner:
    """Runner bọc MediaPipe Pose Landmarker đúng file `.task` và tham số app sử dụng (spec §2.7)."""

    def __init__(self, task_path: Path, variant: str, mode: str) -> None:
        if variant not in BLAZEPOSE_VARIANTS:
            raise EvalConfigError(f'variant BlazePose không hợp lệ: "{variant}"')
        if mode not in BLAZEPOSE_MODES:
            raise EvalConfigError(f'mode BlazePose không hợp lệ: "{mode}"')
        if not task_path.is_file():
            raise EvalConfigError(f'không tìm thấy file trọng số .task: "{task_path.name}"')

        self._task_path = task_path
        self._mode = mode
        self._mp = _import_mediapipe()
        self._last_ts_ms: int | None = None
        self.model_id: str = build_model_id(
            f"blazepose-{variant}",
            str(self._mp.__version__),
            file_sha12(task_path),
        )
        self._landmarker: Any = self._create_landmarker()

    def _create_landmarker(self) -> Any:
        vision = self._mp.tasks.vision
        running_mode = (
            vision.RunningMode.VIDEO if self._mode == "video" else vision.RunningMode.IMAGE
        )
        options = vision.PoseLandmarkerOptions(
            base_options=self._mp.tasks.BaseOptions(model_asset_path=str(self._task_path)),
            running_mode=running_mode,
            num_poses=BLAZEPOSE_NUM_POSES,
            min_pose_detection_confidence=BLAZEPOSE_MIN_DETECTION_CONFIDENCE,
            min_pose_presence_confidence=BLAZEPOSE_MIN_PRESENCE_CONFIDENCE,
            min_tracking_confidence=BLAZEPOSE_MIN_TRACKING_CONFIDENCE,
            output_segmentation_masks=False,
        )
        return vision.PoseLandmarker.create_from_options(options)

    def _next_video_timestamp(self, t_ms: int | None) -> int:
        # Chế độ VIDEO của MediaPipe yêu cầu timestamp tăng nghiêm ngặt giữa các khung liên tiếp.
        if self._last_ts_ms is None:
            ts = 0 if t_ms is None else t_ms
        elif t_ms is None:
            ts = self._last_ts_ms + 1
        else:
            ts = max(t_ms, self._last_ts_ms + 1)
        self._last_ts_ms = ts
        return ts

    def start_video(self, video_id: str) -> None:
        """Đóng và tạo lại landmarker khi ở chế độ VIDEO để xoá trạng thái tracking cũ."""
        if self._mode != "video":
            return
        self._landmarker.close()
        self._landmarker = self._create_landmarker()
        self._last_ts_ms = None

    def predict(self, image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput:
        """Chạy Pose Landmarker trên ảnh RGB và trả 12 khớp SW12 theo pixel."""
        height, width = image_rgb.shape[:2]
        mp_image = self._mp.Image(
            image_format=self._mp.ImageFormat.SRGB,
            data=np.ascontiguousarray(image_rgb),
        )
        if self._mode == "video":
            ts = self._next_video_timestamp(t_ms)
            started = time.perf_counter()
            result = self._landmarker.detect_for_video(mp_image, ts)
        else:
            started = time.perf_counter()
            result = self._landmarker.detect(mp_image)
        latency_ms = max(0.0, (time.perf_counter() - started) * MS_PER_SECOND)
        joints = _landmarks_to_sw12(result.pose_landmarks, width, height)
        return RunnerOutput(joints=joints, latency_ms=latency_ms)


class YoloRunner:
    """Runner bọc `load_yolo_pose` của worker video để đánh giá đúng estimator và tracker (spec §2.7)."""

    def __init__(self, weights: str) -> None:
        try:
            self._estimator: PoseEstimator = load_yolo_pose(weights)
        except ImportError as exc:
            raise EvalDependencyError(
                "cần ultralytics để chạy YoloRunner: pip install -r requirements-ml.txt"
            ) from exc
        weights_path = Path(weights)
        sha12 = file_sha12(weights_path) if weights_path.is_file() else NOHASH_LABEL
        self.model_id: str = build_model_id(weights_path.stem, MODEL_VERSION, sha12)

    def start_video(self, video_id: str) -> None:
        """Xoá trạng thái khoá đối tượng của estimator khi chuyển sang video mới."""
        # Protocol `PoseEstimator` không khai báo `reset` và `app/video_worker` nằm ngoài phạm vi sửa,
        # nên lấy hàm `reset` động để tương thích với `_UltralyticsPoseEstimator`.
        reset_fn = getattr(self._estimator, "reset", None)
        if callable(reset_fn):
            reset_fn()

    def predict(self, image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput:
        """Đổi ảnh RGB sang BGR, chạy estimator của worker và trích 12 khớp SW12."""
        image_bgr = np.ascontiguousarray(image_rgb[:, :, ::-1])
        started = time.perf_counter()
        raw_kp = self._estimator.predict(image_bgr)
        latency_ms = max(0.0, (time.perf_counter() - started) * MS_PER_SECOND)
        if raw_kp is None:
            return RunnerOutput(joints=None, latency_ms=latency_ms)
        sw12 = to_sw12(np.asarray(raw_kp, dtype=np.float64), "coco17")
        sw12[:, 2] = np.clip(sw12[:, 2], 0.0, 1.0)
        return RunnerOutput(joints=sw12, latency_ms=latency_ms)

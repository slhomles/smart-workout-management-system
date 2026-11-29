"""Adapter YOLOv8-Pose: ước lượng 17 keypoint COCO của người chính trong frame (spec ai-video-worker §2.1, §6 ý 4, 10).

`ultralytics`/`torch` chỉ được import bên trong `load_yolo_pose`: chúng nằm ở `requirements-ml.txt`, không có trong
môi trường test/CI (ai-services/README.md). Không đăng ký `app.core.models.registry` vì worker chạy ở tiến trình
khác với API `/health` (spec §6 ý 12).
"""

import logging
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from app.core.config import get_settings

logger = logging.getLogger(__name__)

MODEL_NAME = "yolov8_pose"
MODEL_VERSION = "8.2.0"
DEFAULT_WEIGHTS = "yolov8n-pose.pt"
POSE_WEIGHTS_DIR = "pose"


class PoseEstimator(Protocol):
    """Giao diện bộ ước lượng tư thế cho một frame BGR."""

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        """Mảng `(17, 3)` gồm x, y pixel và độ tin cậy của người chính; không có người thì `None`."""
        ...


def _largest_box_index(boxes: Any) -> int:
    # Nhiều người trong frame thì lấy người có hộp bao lớn nhất, coi là người đang tập (spec §6 ý 4).
    xywh = np.asarray(boxes.xywh.cpu().numpy(), dtype=float)
    areas = xywh[:, 2] * xywh[:, 3]
    return int(np.argmax(areas))


class _UltralyticsPoseEstimator:
    """Bọc model YOLOv8-Pose của ultralytics về giao diện `PoseEstimator`."""

    def __init__(self, model: Any) -> None:
        self._model = model

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        """Chạy model trên một frame, trả keypoint của người có hộp bao lớn nhất."""
        result = self._model.predict(frame, verbose=False)[0]
        if result.keypoints is None:
            return None
        people = np.asarray(result.keypoints.data.cpu().numpy(), dtype=float)
        if people.shape[0] == 0:
            return None
        person_index = 0 if people.shape[0] == 1 else _largest_box_index(result.boxes)
        return people[person_index]


def load_yolo_pose(weights: str) -> PoseEstimator:
    """Nạp YOLOv8-Pose từ `weights` (đường dẫn hoặc tên trọng số ultralytics) và bọc về `PoseEstimator`."""
    # Import trong hàm: ultralytics kéo theo torch, nặng và không có trong môi trường test/CI (ai-services/README.md).
    from ultralytics import YOLO

    return _UltralyticsPoseEstimator(YOLO(weights))


def load_pose_estimator() -> PoseEstimator:
    """Nạp trọng số cục bộ `MODELS_DIR/pose/yolov8n-pose.pt` nếu có, không thì để ultralytics tự tải (spec Q2)."""
    # Đọc cấu hình lúc gọi, không lúc import, để đổi `MODELS_DIR` (cấu hình, test) có hiệu lực.
    weights_path = get_settings().MODELS_DIR / POSE_WEIGHTS_DIR / DEFAULT_WEIGHTS
    weights = str(weights_path) if weights_path.is_file() else DEFAULT_WEIGHTS
    # Chỉ ghi tên file trọng số, không ghi đường dẫn tuyệt đối của máy chạy worker.
    logger.info("loading pose model weights: %s", Path(weights).name)
    return load_yolo_pose(weights)

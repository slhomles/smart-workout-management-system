"""Adapter YOLOv8-Pose: ước lượng 17 keypoint COCO của người chính trong frame (spec ai-video-worker §2.1, §6 ý 4, 10).

`ultralytics`/`torch` chỉ được import bên trong `load_yolo_pose`: chúng nằm ở `requirements-ml.txt`, không có trong
môi trường test/CI (ai-services/README.md). Không đăng ký `app.core.models.registry` vì worker chạy ở tiến trình
khác với API `/health` (spec §6 ý 12).
"""

import hashlib
import logging
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from app.core.config import get_settings
from app.video_worker.tracker import SubjectTracker

logger = logging.getLogger(__name__)

MODEL_NAME = "yolov8_pose"
MODEL_VERSION = "8.2.0"
DEFAULT_WEIGHTS = "yolov8n-pose.pt"
FINETUNED_WEIGHTS = "best.pt"
POSE_WEIGHTS_DIR = "pose"
MODEL_VERSION_HASH_LEN = 12
MODEL_VERSION_MAX_LEN = 50
HASH_CHUNK_BYTES = 1024 * 1024
# Ghim đúng mặc định ultralytics 8.2.0 để tái lập kết quả suy luận (spec ai-pose-finetune §2.8).
PREDICT_PARAMS: dict[str, object] = {
    "imgsz": 640,
    "conf": 0.25,
    "iou": 0.7,
    "max_det": 300,
    "half": False,
    "verbose": False,
}


class PoseEstimator(Protocol):
    """Giao diện bộ ước lượng tư thế cho một frame BGR."""

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        """Mảng `(17, 3)` gồm x, y pixel và độ tin cậy của người chính; không có người thì `None`."""
        ...


class _UltralyticsPoseEstimator:
    """Bọc model YOLOv8-Pose của ultralytics kèm khoá đối tượng xuyên suốt video."""

    def __init__(self, model: Any, model_version: str = MODEL_VERSION) -> None:
        self._model = model
        self._tracker = SubjectTracker()
        self.model_version = model_version

    def reset(self) -> None:
        """Xoá trạng thái khoá đối tượng trước khi xử lý video mới."""
        self._tracker.reset()

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        """Chạy model trên một frame, trả keypoint của người tập chính đang được theo dõi."""
        result = self._model.predict(frame, **PREDICT_PARAMS)[0]
        if result.keypoints is None:
            self._tracker.note_empty()
            return None
        people = np.asarray(result.keypoints.data.cpu().numpy(), dtype=float)
        # ultralytics 8.2.0 trả shape (1, 0, 3) thay vì (0, 17, 3) khi frame không có người.
        if people.ndim != 3 or people.shape[0] == 0 or people.shape[1] == 0:
            self._tracker.note_empty()
            return None
        person_index = self._pick_person(result.boxes, people.shape[0])
        return people[person_index]

    def _pick_person(self, boxes: Any, count: int) -> int:
        if boxes is None or getattr(boxes, "xywh", None) is None:
            return 0
        xywh = np.asarray(boxes.xywh.cpu().numpy(), dtype=float)
        if xywh.ndim != 2 or xywh.shape[0] != count or xywh.shape[1] < 4:
            return 0
        return self._tracker.select(xywh)


def _sha256_file(path: Path) -> str:
    """Tính mã băm SHA-256 hex của file trọng số theo từng khối 1 MiB."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(HASH_CHUNK_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def _weights_model_version(weights: str) -> str:
    """Trả `MODEL_VERSION+<sha12>` khi nạp từ file cục bộ (≤ 50 ký tự), hoặc `MODEL_VERSION` khi nạp bằng tên."""
    path = Path(weights)
    if not path.is_file():
        return MODEL_VERSION
    version = f"{MODEL_VERSION}+{_sha256_file(path)[:MODEL_VERSION_HASH_LEN]}"
    return version[:MODEL_VERSION_MAX_LEN]


def resolve_pose_weights() -> str:
    """Chọn trọng số theo thứ tự `MODELS_DIR/pose/best.pt` → `yolov8n-pose.pt` cục bộ → tên mặc định."""
    # Đọc cấu hình lúc gọi, không lúc import, để đổi `MODELS_DIR` (cấu hình, test) có hiệu lực.
    pose_dir = get_settings().MODELS_DIR / POSE_WEIGHTS_DIR
    finetuned = pose_dir / FINETUNED_WEIGHTS
    if finetuned.is_file():
        return str(finetuned)
    default_local = pose_dir / DEFAULT_WEIGHTS
    if default_local.is_file():
        return str(default_local)
    return DEFAULT_WEIGHTS


def load_yolo_pose(weights: str) -> PoseEstimator:
    """Nạp YOLOv8-Pose từ `weights` (đường dẫn hoặc tên trọng số ultralytics) và bọc về `PoseEstimator`."""
    # Import trong hàm: ultralytics kéo theo torch, nặng và không có trong môi trường test/CI (ai-services/README.md).
    from ultralytics import YOLO

    return _UltralyticsPoseEstimator(YOLO(weights), _weights_model_version(weights))


def load_pose_estimator() -> PoseEstimator:
    """Nạp trọng số pose theo quy ước `resolve_pose_weights()` (spec ai-pose-finetune §2.8)."""
    weights = resolve_pose_weights()
    # Chỉ ghi tên file trọng số, không ghi đường dẫn tuyệt đối của máy chạy worker.
    logger.info("loading pose model weights: %s", Path(weights).name)
    return load_yolo_pose(weights)

"""Điểm vào tiến trình worker video: kiểm cấu hình, nạp luật và model, rồi chạy vòng lặp (spec ai-video-worker §6 ý 8).

Mã thoát: `0` dừng bình thường (kể cả Ctrl+C), `1` không nạp được model, `2` lỗi cấu hình (token, luật) hoặc backend
từ chối token. Log chỉ có thông điệp ngắn và tên lớp exception, KHÔNG có token hay đường dẫn file (06 §3.1, §5).
"""

import argparse
import logging
import os
import socket
import threading

from app.core.config import Settings, get_settings
from app.core.logging import setup_logging
from app.video_worker.backend_client import WorkerAuthError, create_backend_client
from app.video_worker.pose_model import load_pose_estimator
from app.video_worker.rules import PoseRulesError, load_pose_rules
from app.video_worker.stabilizer import StabilizerConfig
from app.video_worker.video_io import OpenCvCodec
from app.video_worker.worker import WorkerDeps, run_forever

logger = logging.getLogger(__name__)

EXIT_OK = 0
EXIT_MODEL_ERROR = 1
EXIT_CONFIG_ERROR = 2

# 06-ai-contracts.md §3.1: AI_WORKER_TOKEN tối thiểu 32 ký tự ngẫu nhiên.
MIN_TOKEN_LENGTH = 32
# Giới hạn `worker_id` của ClaimVideoJobRequest (06 §3.2: 1–100 ký tự).
MAX_WORKER_ID_LENGTH = 100
DEVELOPMENT_ENVIRONMENT = "development"


class _StartupError(Exception):
    """Khởi động thất bại; mang mã thoát để `main` trả về."""

    def __init__(self, exit_code: int) -> None:
        super().__init__(exit_code)
        self.exit_code = exit_code


def default_worker_id() -> str:
    """`<hostname>-<pid>`, cắt còn 100 ký tự để backend nhận được."""
    return f"{socket.gethostname()}-{os.getpid()}"[:MAX_WORKER_ID_LENGTH]


def main(argv: list[str] | None = None) -> int:
    """Chạy worker tới khi dừng; trả mã thoát của tiến trình."""
    args = _parse_args(argv)
    settings = get_settings()
    setup_logging(settings.LOG_LEVEL)
    if not _is_token_usable(settings):
        logger.error("video worker: AI_WORKER_TOKEN is empty or shorter than %d characters", MIN_TOKEN_LENGTH)
        return EXIT_CONFIG_ERROR
    try:
        deps = _build_deps(settings, args.worker_id)
    except _StartupError as exc:
        return exc.exit_code
    return _run(deps, settings.AI_WORKER_POLL_SECONDS)


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m app.video_worker", description="Worker phân tích video tư thế.")
    parser.add_argument("--worker-id", default=None, help="Tên worker gửi khi claim job (1–100 ký tự).")
    args = parser.parse_args(argv)
    # Tính mặc định lúc chạy, không lúc tạo parser, để giá trị luôn là hostname/pid của tiến trình hiện tại.
    if args.worker_id is None:
        args.worker_id = default_worker_id()
    return args


def _is_token_usable(settings: Settings) -> bool:
    token = settings.AI_WORKER_TOKEN
    if not token:
        return False
    return settings.ENVIRONMENT == DEVELOPMENT_ENVIRONMENT or len(token) >= MIN_TOKEN_LENGTH


def _build_deps(settings: Settings, worker_id: str) -> WorkerDeps:
    """Nạp luật trước model: luật hỏng là lỗi cấu hình, không cần tốn thời gian nạp YOLO."""
    try:
        rules = load_pose_rules()
    except PoseRulesError as exc:
        logger.error("video worker: pose rules invalid at field %r", exc.path)
        raise _StartupError(EXIT_CONFIG_ERROR) from exc
    except OSError as exc:
        logger.error("video worker: cannot read pose rules (%s)", type(exc).__name__)
        raise _StartupError(EXIT_CONFIG_ERROR) from exc
    try:
        estimator = load_pose_estimator()
    # ultralytics/torch có thể ném ImportError, OSError, RuntimeError hay lỗi mạng khi tải trọng số lần đầu; loại nào
    # cũng làm worker không chạy được, nên gom về một mã thoát và chỉ log tên lớp (traceback có thể chứa đường dẫn).
    except Exception as exc:
        logger.error("video worker: cannot load pose model (%s)", type(exc).__name__)
        raise _StartupError(EXIT_MODEL_ERROR) from exc
    backend = create_backend_client(settings.BACKEND_URL, settings.AI_WORKER_TOKEN)
    stabilizer_cfg = StabilizerConfig() if settings.AI_POSE_STABILIZE else None
    return WorkerDeps(
        backend=backend,
        estimator=estimator,
        rules=rules,
        codec=OpenCvCodec(),
        worker_id=worker_id,
        stabilizer_config=stabilizer_cfg,
    )


def _run(deps: WorkerDeps, poll_seconds: float) -> int:
    logger.info("video worker: started")
    try:
        run_forever(deps, threading.Event(), poll_seconds)
    except WorkerAuthError as exc:
        logger.error("video worker: backend rejected worker token (%s)", type(exc).__name__)
        return EXIT_CONFIG_ERROR
    except KeyboardInterrupt:
        logger.info("video worker: interrupted, stopping")
    return EXIT_OK

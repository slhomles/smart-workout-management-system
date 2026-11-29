"""Client httpx đồng bộ gọi 4 route worker của backend (06-ai-contracts §3.2, §3.3; spec ai-video-worker §6 ý 6).

Phân loại theo status code: 401 → `WorkerAuthError`; 404/409 → `JobGoneError`; 422 → `ResultRejectedError`;
lỗi mạng hoặc ≥ 500 → thử lại (trừ `claim`); status khác → `BackendUnavailableError`.
Log chỉ ghi hành động, job_id, status, số lần thử, tên lớp exception; không ghi token, byte video, đường dẫn file.
"""

import logging
import time
import uuid
from collections.abc import Callable
from pathlib import Path

import httpx
from pydantic import ValidationError

from app.video_worker.schemas import ClaimedJob, VideoJobWorkerResult

logger = logging.getLogger(__name__)

# 06 §3.3: lỗi mạng khi báo kết quả thì thử lại tối đa 3 lần, chờ 2, 4, 8 giây.
RETRY_DELAYS_SECONDS = (2, 4, 8)
JOBS_PATH = "/api/v1/ai/video-jobs"
WORKER_TOKEN_HEADER = "X-Worker-Token"
# Gọi ngắn (claim/failure) và truyền video (tải nguồn/gửi kết quả) có timeout khác nhau (spec §6 ý 6).
SHORT_TIMEOUT_SECONDS = 10.0
TRANSFER_TIMEOUT_SECONDS = 300.0
RESULT_VIDEO_FILENAME = "result.mp4"
RESULT_VIDEO_CONTENT_TYPE = "video/mp4"

Sleep = Callable[[float], None]


class BackendError(Exception):
    """Lớp cha của mọi lỗi khi gọi backend; message ngắn, không chứa token."""

    default_message = "Lỗi khi gọi backend"

    def __init__(self, message: str | None = None) -> None:
        super().__init__(message or self.default_message)


class WorkerAuthError(BackendError):
    """Backend trả 401: token worker sai hoặc thiếu, worker không thể tiếp tục."""

    default_message = "Backend từ chối token worker"


class JobGoneError(BackendError):
    """Backend trả 404/409: job không còn hoặc không ở trạng thái cho phép, bỏ qua job."""

    default_message = "Job không còn xử lý được"


class ResultRejectedError(BackendError):
    """Backend trả 422: dữ liệu gửi lên không hợp lệ."""

    default_message = "Backend từ chối dữ liệu gửi lên"


class BackendUnavailableError(BackendError):
    """Backend không phản hồi đúng (lỗi mạng, ≥ 500 sau khi hết lượt thử, status hoặc body lạ)."""

    default_message = "Backend không khả dụng"


class _RetryableStatusError(BackendError):
    """Status ≥ 500: lỗi tạm thời phía backend, chỉ dùng nội bộ để kích hoạt thử lại."""


_RETRYABLE_ERRORS = (httpx.TransportError, _RetryableStatusError)


def _classify(response: httpx.Response, action: str) -> None:
    """Ném lỗi theo status code; trả về bình thường khi `200`."""
    status = response.status_code
    if status == httpx.codes.OK:
        return
    message = f"{action}: HTTP {status}"
    if status == httpx.codes.UNAUTHORIZED:
        raise WorkerAuthError(message)
    if status in (httpx.codes.NOT_FOUND, httpx.codes.CONFLICT):
        raise JobGoneError(message)
    if status == httpx.codes.UNPROCESSABLE_ENTITY:
        raise ResultRejectedError(message)
    if status >= httpx.codes.INTERNAL_SERVER_ERROR:
        raise _RetryableStatusError(message)
    raise BackendUnavailableError(message)


def _parse_claimed_job(response: httpx.Response) -> ClaimedJob:
    try:
        return ClaimedJob.model_validate_json(response.content)
    except ValidationError as exc:
        logger.warning("Backend claim trả body sai hợp đồng: %s", type(exc).__name__)
        raise BackendUnavailableError("claim: body sai hợp đồng") from exc


class BackendClient:
    """Gọi các route `/api/v1/ai/video-jobs/...` của backend thay mặt worker."""

    def __init__(self, http: httpx.Client, base_url: str, sleep: Sleep) -> None:
        self._http = http
        self._jobs_url = base_url.rstrip("/") + JOBS_PATH
        self._sleep = sleep

    def claim(self, worker_id: str) -> ClaimedJob | None:
        """Nhận job kế tiếp; `None` khi hết job (204). Không thử lại vì claim không idempotent."""
        try:
            response = self._http.post(
                f"{self._jobs_url}/claim", json={"worker_id": worker_id}, timeout=SHORT_TIMEOUT_SECONDS
            )
            if response.status_code == httpx.codes.NO_CONTENT:
                return None
            _classify(response, "claim")
        except _RETRYABLE_ERRORS as exc:
            logger.warning("Backend claim lỗi: %s", type(exc).__name__)
            raise BackendUnavailableError("claim: backend không phản hồi") from exc
        return _parse_claimed_job(response)

    def download_source(self, job_id: uuid.UUID | str, dest: Path) -> None:
        """Tải video gốc của job, ghi thẳng ra `dest` (ghi đè ở mỗi lần thử)."""
        url = f"{self._jobs_url}/{job_id}/source-video"
        self._with_retry("source-video", str(job_id), lambda: self._download_once(url, dest))

    def submit_result(self, job_id: uuid.UUID | str, video_path: Path, result: VideoJobWorkerResult) -> None:
        """Gửi video kết quả (part `video`) và kết quả phân tích (part `result`, chuỗi JSON)."""
        url = f"{self._jobs_url}/{job_id}/result"
        result_json = result.model_dump_json()
        self._with_retry("result", str(job_id), lambda: self._submit_result_once(url, video_path, result_json))

    def submit_failure(self, job_id: uuid.UUID | str, error_message: str) -> None:
        """Báo job thất bại kèm thông báo ngắn."""
        url = f"{self._jobs_url}/{job_id}/failure"
        self._with_retry("failure", str(job_id), lambda: self._submit_failure_once(url, error_message))

    def _download_once(self, url: str, dest: Path) -> None:
        with self._http.stream("GET", url, timeout=TRANSFER_TIMEOUT_SECONDS) as response:
            _classify(response, "source-video")
            with dest.open("wb") as file:
                for chunk in response.iter_bytes():
                    file.write(chunk)

    def _submit_result_once(self, url: str, video_path: Path, result_json: str) -> None:
        # Mở lại file ở mỗi lần thử để lần gửi lại luôn đọc từ byte đầu tiên.
        with video_path.open("rb") as video:
            response = self._http.post(
                url,
                files={"video": (RESULT_VIDEO_FILENAME, video, RESULT_VIDEO_CONTENT_TYPE)},
                data={"result": result_json},
                timeout=TRANSFER_TIMEOUT_SECONDS,
            )
        _classify(response, "result")

    def _submit_failure_once(self, url: str, error_message: str) -> None:
        response = self._http.post(url, json={"error_message": error_message}, timeout=SHORT_TIMEOUT_SECONDS)
        _classify(response, "failure")

    def _with_retry(self, action: str, job_id: str, send: Callable[[], None]) -> None:
        """Gửi tối đa `len(RETRY_DELAYS_SECONDS) + 1` lần, chờ backoff giữa các lần khi lỗi mạng hoặc ≥ 500."""
        delays: tuple[int | None, ...] = (*RETRY_DELAYS_SECONDS, None)
        for attempt, delay in enumerate(delays, start=1):
            try:
                send()
                return
            except _RETRYABLE_ERRORS as exc:
                logger.warning(
                    "Backend %s job %s lần thử %d lỗi: %s", action, job_id, attempt, type(exc).__name__
                )
                if delay is None:
                    raise BackendUnavailableError(f"{action}: hết lượt thử") from exc
                self._sleep(delay)


def create_backend_client(
    base_url: str,
    token: str,
    transport: httpx.BaseTransport | None = None,
    sleep: Sleep = time.sleep,
) -> BackendClient:
    """Tạo `BackendClient`; header `X-Worker-Token` đặt một lần cho mọi request (06 §3.1)."""
    http = httpx.Client(headers={WORKER_TOKEN_HEADER: token}, transport=transport)
    return BackendClient(http, base_url, sleep)

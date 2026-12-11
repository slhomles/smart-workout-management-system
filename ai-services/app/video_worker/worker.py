"""Vòng lặp worker video: nhận job → tải video → phân tích, vẽ khung xương → báo kết quả (06-ai-contracts §3.3).

Quy tắc theo spec ai-video-worker §6 ý 7, 8, 11:
- thông báo `failure` là hằng cố định, không chứa chi tiết exception hay stack trace;
- log chỉ ghi `job_id`, slug bài, outcome, số rep, tên lớp exception; không ghi token, byte video,
  đường dẫn file tạm hay nội dung `result`.
"""

import logging
import tempfile
import threading
import uuid
from collections.abc import Generator
from contextlib import ExitStack
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

from app.video_worker.analyzer import AnalysisSummary, PoseAnalyzer
from app.video_worker.backend_client import BackendClient, BackendUnavailableError, JobGoneError, ResultRejectedError
from app.video_worker.pose_model import MODEL_NAME, MODEL_VERSION, PoseEstimator
from app.video_worker.rules import ExerciseRule, PoseRules
from app.video_worker.schemas import (
    ClaimedJob,
    RepEventInput,
    VideoJobWorkerResult,
    WorkerPostureIssue,
)
from app.video_worker.stabilizer import PoseStabilizer, StabilizerConfig
from app.video_worker.video_io import VideoCodec, VideoDecodeError

logger = logging.getLogger(__name__)

MSG_UNSUPPORTED_EXERCISE = "Bài tập này chưa hỗ trợ phân tích video bằng AI"
MSG_DECODE_FAILED = "Không giải mã được video"
MSG_NO_PERSON = "Không phát hiện người trong video"
MSG_INVALID_RESULT = "Kết quả phân tích không hợp lệ"
MSG_INTERNAL = "Lỗi xử lý video, vui lòng thử lại"

SOURCE_FILENAME = "source.mp4"
RESULT_FILENAME = "result.mp4"


class Outcome(StrEnum):
    """Kết cục của một lượt `run_once`."""

    idle = "idle"
    completed = "completed"
    failed = "failed"
    skipped = "skipped"
    unreported = "unreported"


@dataclass(frozen=True)
class WorkerDeps:
    """Các phụ thuộc của worker, tiêm vào để test thay bằng bản giả."""

    backend: BackendClient
    estimator: PoseEstimator
    rules: PoseRules
    codec: VideoCodec
    worker_id: str
    tmp_root: Path | None = None
    stabilizer_config: StabilizerConfig | None = None


class _AnalysisFailed(Exception):
    """Phân tích hoặc render không thành công; mang thông báo `failure` cố định gửi backend."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


@dataclass(frozen=True)
class _JobReport:
    """Outcome của một job kèm số rep (khi đã phân tích xong) để ghi log."""

    outcome: Outcome
    rep_count: int | None = None


def run_once(deps: WorkerDeps) -> Outcome:
    """Xử lý tối đa một job. Lỗi khi claim và `WorkerAuthError` được để lan ra cho bên gọi."""
    job = deps.backend.claim(deps.worker_id)
    if job is None:
        return Outcome.idle
    rule = deps.rules.exercises.get(job.exercise_slug)
    if rule is None:
        # Bài chưa có luật thì báo ngay, không tải video và không tạo thư mục tạm (spec §6 ý 7).
        report = _JobReport(_report_failure(deps, job.job_id, MSG_UNSUPPORTED_EXERCISE))
    else:
        report = _process_job(deps, job, rule)
    _log_report(job, report)
    return report.outcome


def run_forever(deps: WorkerDeps, stop: threading.Event, poll_seconds: float) -> None:
    """Lặp `run_once` tới khi `stop` được set; chờ `poll_seconds` khi hết job hoặc backend không phản hồi."""
    while not stop.is_set():
        try:
            outcome = run_once(deps)
        except BackendUnavailableError as exc:
            logger.warning("video worker: backend unavailable on claim (%s)", type(exc).__name__)
            stop.wait(poll_seconds)
            continue
        # Vừa xử lý xong một job thì có thể còn job khác đang chờ, nên nhận tiếp ngay không chờ.
        if outcome is Outcome.idle:
            stop.wait(poll_seconds)


def _process_job(deps: WorkerDeps, job: ClaimedJob, rule: ExerciseRule) -> _JobReport:
    """Tải, phân tích, render và gửi kết quả; thư mục tạm luôn bị xoá khi rời `with`, kể cả khi lỗi."""
    with tempfile.TemporaryDirectory(dir=deps.tmp_root) as tmp_name:
        tmp = Path(tmp_name)
        try:
            deps.backend.download_source(job.job_id, tmp / SOURCE_FILENAME)
        except JobGoneError:
            return _JobReport(Outcome.skipped)
        except BackendUnavailableError:
            # Spec chưa ghi ca này: job đã ở `processing` mà backend không phản hồi, nên không báo được
            # gì cho backend; coi như `unreported` giống lỗi mạng khi gửi result/failure.
            return _JobReport(Outcome.unreported)
        try:
            result = _analyze_video(deps, job.job_id, rule, tmp)
        except _AnalysisFailed as failure:
            return _JobReport(_report_failure(deps, job.job_id, failure.message))
        outcome = _submit_result(deps, job.job_id, tmp / RESULT_FILENAME, result)
        return _JobReport(outcome, len(result.rep_events))


def _analyze_video(deps: WorkerDeps, job_id: uuid.UUID, rule: ExerciseRule, tmp: Path) -> VideoJobWorkerResult:
    """Phân tích và render video; lỗi nào cũng được quy về `_AnalysisFailed` với thông báo cố định."""
    try:
        summary, frame_count = _render_video(deps, rule, tmp)
        if frame_count > 0 and summary.measured_frames > 0:
            model_version = str(getattr(deps.estimator, "model_version", MODEL_VERSION))
            return _build_result(summary, model_version)
    except VideoDecodeError as exc:
        raise _AnalysisFailed(MSG_DECODE_FAILED) from exc
    except Exception as exc:
        # Lỗi không lường trước (kể cả `VideoEncodeError`, kết quả sai schema): ghi đủ traceback để điều tra,
        # còn backend chỉ nhận thông báo chung, không lộ chi tiết nội bộ (spec §6 ý 7).
        logger.exception("video job %s: analysis failed (%s)", job_id, type(exc).__name__)
        raise _AnalysisFailed(MSG_INTERNAL) from exc
    raise _AnalysisFailed(MSG_DECODE_FAILED if frame_count == 0 else MSG_NO_PERSON)


def _render_video(deps: WorkerDeps, rule: ExerciseRule, tmp: Path) -> tuple[AnalysisSummary, int]:
    """Đọc từng frame, chạy pose + phân tích, vẽ và ghi `result.mp4`; trả tóm tắt và số frame đã đọc."""
    reset_fn = getattr(deps.estimator, "reset", None)
    if callable(reset_fn):
        reset_fn()
    source = deps.codec.open_source(tmp / SOURCE_FILENAME)
    with ExitStack() as cleanup:
        frames = source.frames()
        if isinstance(frames, Generator):
            # Đóng generator ngay cả khi lỗi giữa chừng để bộ đọc giải phóng file nguồn (Windows mới xoá được).
            cleanup.callback(frames.close)
        sink = deps.codec.open_sink(tmp / RESULT_FILENAME, source.fps, (source.width, source.height))
        cleanup.callback(sink.close)
        stabilizer = (
            PoseStabilizer(source.fps, deps.stabilizer_config) if deps.stabilizer_config is not None else None
        )
        analyzer = PoseAnalyzer(rule, deps.rules.min_visibility, source.fps, stabilizer=stabilizer)
        frame_count = 0
        for frame in frames:
            mark = analyzer.add_frame(deps.estimator.predict(frame))
            sink.write(deps.codec.draw(frame, mark.segments, mark.rep_count))
            frame_count += 1
    return analyzer.finish(), frame_count


def _build_result(summary: AnalysisSummary, model_version: str) -> VideoJobWorkerResult:
    """Dựng part `result` gửi backend (không có `result_video_media_id`, backend tự gán)."""
    return VideoJobWorkerResult(
        model_name=MODEL_NAME,
        model_version=model_version,
        overall_score=summary.overall_score,
        correct_form_pct=summary.correct_form_pct,
        feedback_summary=summary.feedback_summary,
        rep_events=[RepEventInput.model_validate(rep.to_dict()) for rep in summary.rep_events],
        posture_issues=[WorkerPostureIssue.model_validate(issue.to_dict()) for issue in summary.posture_issues],
    )


def _submit_result(deps: WorkerDeps, job_id: uuid.UUID, video_path: Path, result: VideoJobWorkerResult) -> Outcome:
    """Gửi video và kết quả; backend từ chối dữ liệu (422) thì báo `failure` thay thế."""
    try:
        deps.backend.submit_result(job_id, video_path, result)
    except JobGoneError:
        return Outcome.skipped
    except ResultRejectedError:
        return _report_failure(deps, job_id, MSG_INVALID_RESULT)
    except BackendUnavailableError:
        return Outcome.unreported
    return Outcome.completed


def _report_failure(deps: WorkerDeps, job_id: uuid.UUID, message: str) -> Outcome:
    """Báo job thất bại với thông báo cố định; trả outcome tương ứng phản hồi của backend."""
    try:
        deps.backend.submit_failure(job_id, message)
    except JobGoneError:
        return Outcome.skipped
    except BackendUnavailableError:
        return Outcome.unreported
    return Outcome.failed


def _log_report(job: ClaimedJob, report: _JobReport) -> None:
    """Một dòng log cho mỗi job; `unreported` ở mức WARNING vì job có thể kẹt ở `processing`."""
    level = logging.WARNING if report.outcome is Outcome.unreported else logging.INFO
    reps = "" if report.rep_count is None else f", {report.rep_count} rep"
    logger.log(level, "video job %s (%s): %s%s", job.job_id, job.exercise_slug, report.outcome.value, reps)

"""Engine Python của worker video chạy trên video hoặc chuỗi C4, xuất C5 `sw-replay/v1` (spec §2.3)."""

from __future__ import annotations

import math
import time
from collections.abc import Callable, Generator, Sequence
from contextlib import ExitStack
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.eval.pose_data.checks import expect_int
from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.joints import (
    BLAZEPOSE33_COLS,
    SW12_PIXEL_COLS,
    sw12_to_coco17,
    to_sw12,
)
from app.eval.pose_data.replay import (
    REPLAY_SCHEMA,
    RepEvent as ReplayRepEvent,
    ReplayPrediction,
    parse_replay_prediction,
)
from app.eval.pose_data.sequences import LandmarkSequence
from app.video_worker.analyzer import AnalysisSummary, PoseAnalyzer, frame_time_ms
from app.video_worker.geometry import measure_joint
from app.video_worker.pose_model import PoseEstimator
from app.video_worker.rep_events import RepEvent as WorkerRepEvent
from app.video_worker.rules import ExerciseRule, PoseRules
from app.video_worker.stabilizer import PoseStabilizer, StabilizerConfig
from app.video_worker.video_io import VideoCodec, VideoSource

ENGINE_NAME = "py"
# Khớp version FastAPI của ai-services trong `app/main.py`; hậu tố phân biệt chế độ stabilizer.
ENGINE_BASE_VERSION = "0.1.0"
ENGINE_VERSION_STABILIZED = f"{ENGINE_BASE_VERSION}+stabilized"
ENGINE_VERSION_RAW = f"{ENGINE_BASE_VERSION}+raw"
COUNT_UNIT_FRAMES = "frames"
# Bỏ 10 khung khởi động để loại nhiễu JIT/warm-up khi đo tốc độ xử lý worker (spec §2.3a).
WARMUP_FRAMES = 10
# Ngưỡng cắt khoảng trống giữa hai khung giữ tư thế isometric theo công thức C5 (fe-pose-engine-v3 §2.3).
HOLD_GAP_CAP_MS = 500
SECONDS_PER_MINUTE = 60.0
_BLAZEPOSE_VISIBILITY_COL = 3


@dataclass(frozen=True)
class PyEngineConfig:
    """Cấu hình chạy engine Python của worker: bộ luật, mã băm luật và bật/tắt stabilizer."""

    rules: PoseRules
    rules_sha256: str
    use_stabilizer: bool = True


@dataclass(frozen=True)
class VideoEngineDeps:
    """Phụ thuộc tiêm vào cho chế độ chạy video (codec, estimator, đồng hồ đo tốc độ)."""

    codec: VideoCodec
    estimator: PoseEstimator
    clock: Callable[[], float] = time.perf_counter


@dataclass(frozen=True)
class VideoRunResult:
    """Kết quả chạy một video: dự đoán C5, tổng số khung đã đọc và giây xử lý mỗi phút video."""

    prediction: ReplayPrediction
    frame_count: int
    sec_per_video_min: float | None


@dataclass(frozen=True)
class _RunTarget:
    """Định danh chuỗi/video và bài tập khi đóng gói dự đoán C5."""

    sequence_id: str
    exercise_slug: str


@dataclass(frozen=True)
class _AnalyzerOutcome:
    """Dữ liệu tổng hợp sau khi chạy hết chuỗi qua `PoseAnalyzer`."""

    summary: AnalysisSummary
    mistake_counts: dict[str, int]
    hold_ms: int | None


class _HoldTimer:
    """Cộng `Σ min(Δt, HOLD_GAP_CAP_MS)` giữa hai khung liền nhau đo được khớp giữ (fe-pose-engine-v3 §2.3)."""

    def __init__(self, max_gap_ms: int = HOLD_GAP_CAP_MS) -> None:
        self._max_gap_ms = max_gap_ms
        self.total_ms = 0
        self._prev_t_ms: int | None = None

    def update(self, t_ms: int, is_holding: bool) -> None:
        if not is_holding:
            self._prev_t_ms = None
            return
        if self._prev_t_ms is not None and t_ms > self._prev_t_ms:
            self.total_ms += min(t_ms - self._prev_t_ms, self._max_gap_ms)
        self._prev_t_ms = t_ms


def blazepose33_to_coco17(
    landmarks: Sequence[Sequence[float]] | np.ndarray,
    width: int,
    height: int,
) -> np.ndarray:
    """Đổi 33 landmark BlazePose chuẩn hoá `[x, y, z, vis]` sang mảng COCO-17 pixel `(17, 3)` (mặt = 0)."""
    valid_width = expect_int(width, "width", min_value=1)
    valid_height = expect_int(height, "height", min_value=1)
    bp33 = np.asarray(landmarks, dtype=np.float64)
    if bp33.ndim != 2 or bp33.shape[1] != BLAZEPOSE33_COLS:
        fail("landmarks", f"phải có shape (33, {BLAZEPOSE33_COLS})")
    sw12_bp = to_sw12(bp33, "blazepose33")
    sw12_px = np.empty((sw12_bp.shape[0], SW12_PIXEL_COLS), dtype=np.float64)
    sw12_px[:, 0] = sw12_bp[:, 0] * valid_width
    sw12_px[:, 1] = sw12_bp[:, 1] * valid_height
    sw12_px[:, 2] = sw12_bp[:, _BLAZEPOSE_VISIBILITY_COL]
    return sw12_to_coco17(sw12_px)


def seconds_per_video_minute(
    frame_seconds: Sequence[float],
    fps: float,
    warmup: int = WARMUP_FRAMES,
) -> float | None:
    """Tính giây xử lý trên mỗi phút video sau khi bỏ `warmup` khung đầu; `len <= warmup` trả `None`."""
    if not math.isfinite(fps) or fps <= 0.0:
        raise EvalConfigError(f"fps phải là số hữu hạn > 0, nhận {fps!r}")
    if warmup < 0:
        raise EvalConfigError(f"warmup phải >= 0, nhận {warmup!r}")
    measured = frame_seconds[warmup:]
    if not measured:
        return None
    video_minutes = (len(measured) / fps) / SECONDS_PER_MINUTE
    return float(sum(measured) / video_minutes)


def _require_exercise_rule(rules: PoseRules, exercise_slug: str) -> ExerciseRule:
    rule = rules.exercises.get(exercise_slug)
    if rule is None:
        raise EvalConfigError(f"không có luật tư thế cho bài tập: {exercise_slug!r}")
    return rule


def _make_analyzer(rule: ExerciseRule, config: PyEngineConfig, fps: float) -> PoseAnalyzer:
    stabilizer = PoseStabilizer(fps, StabilizerConfig()) if config.use_stabilizer else None
    return PoseAnalyzer(rule, config.rules.min_visibility, fps, stabilizer=stabilizer)


def _to_replay_event(event: WorkerRepEvent) -> ReplayRepEvent:
    return ReplayRepEvent(
        rep_no=event.rep_no,
        start_offset_ms=event.start_offset_ms,
        eccentric_ms=event.eccentric_ms,
        pause_bottom_ms=event.pause_bottom_ms,
        concentric_ms=event.concentric_ms,
        pause_top_ms=event.pause_top_ms,
        min_joint_angle_deg=event.min_joint_angle_deg,
        max_joint_angle_deg=event.max_joint_angle_deg,
        is_full_rom=event.is_full_rom,
    )


def _build_prediction(
    target: _RunTarget,
    config: PyEngineConfig,
    outcome: _AnalyzerOutcome,
) -> ReplayPrediction:
    events = tuple(_to_replay_event(rep) for rep in outcome.summary.rep_events)
    sorted_mistakes = tuple(
        (code, count) for code, count in sorted(outcome.mistake_counts.items()) if count >= 1
    )
    pred = ReplayPrediction(
        schema=REPLAY_SCHEMA,
        sequence_id=target.sequence_id,
        exercise_slug=target.exercise_slug,
        engine=ENGINE_NAME,
        engine_version=ENGINE_VERSION_STABILIZED if config.use_stabilizer else ENGINE_VERSION_RAW,
        rules_sha256=config.rules_sha256,
        rep_count=len(events),
        rep_events=events,
        evaluated_frames=outcome.summary.measured_frames,
        mistake_counts=sorted_mistakes,
        count_unit=COUNT_UNIT_FRAMES,
        partial_reps=sum(1 for rep in events if not rep.is_full_rom),
        hold_ms=outcome.hold_ms,
    )
    return parse_replay_prediction(pred.to_json_dict())


def _update_hold_timer(
    hold_timer: _HoldTimer | None,
    pose: np.ndarray | None,
    rule: ExerciseRule,
    t_and_vis: tuple[int, float],
) -> None:
    if hold_timer is None or rule.hold_joint is None:
        return
    t_ms, min_visibility = t_and_vis
    is_holding = measure_joint(pose, rule.hold_joint, min_visibility) is not None
    hold_timer.update(t_ms, is_holding)


def _reset_estimator(estimator: PoseEstimator) -> None:
    reset_fn = getattr(estimator, "reset", None)
    if callable(reset_fn):
        reset_fn()


def run_on_sequence(sequence: LandmarkSequence, config: PyEngineConfig) -> ReplayPrediction:
    """Chạy engine Python của worker trên một chuỗi landmark C4 và trả kết quả C5 hợp lệ."""
    rule = _require_exercise_rule(config.rules, sequence.exercise_slug)
    analyzer = _make_analyzer(rule, config, sequence.fps)
    hold_timer = _HoldTimer() if rule.mode == "isometric" else None
    for frame in sequence.frames:
        pose = (
            None
            if frame.landmarks is None
            else blazepose33_to_coco17(frame.landmarks, sequence.width, sequence.height)
        )
        analyzer.add_frame(pose)
        _update_hold_timer(hold_timer, pose, rule, (frame.t_ms, config.rules.min_visibility))
    outcome = _AnalyzerOutcome(
        summary=analyzer.finish(),
        mistake_counts=analyzer.mistake_frame_counts(),
        hold_ms=None if hold_timer is None else hold_timer.total_ms,
    )
    return _build_prediction(_RunTarget(sequence.sequence_id, sequence.exercise_slug), config, outcome)


def _consume_video_frames(
    source: VideoSource,
    deps: VideoEngineDeps,
    rule: ExerciseRule,
    config: PyEngineConfig,
) -> tuple[_AnalyzerOutcome, list[float]]:
    analyzer = _make_analyzer(rule, config, source.fps)
    hold_timer = _HoldTimer() if rule.mode == "isometric" else None
    frame_seconds: list[float] = []
    with ExitStack() as cleanup:
        frames = source.frames()
        if isinstance(frames, Generator):
            # Đảm bảo giải phóng VideoCapture kể cả khi có lỗi giữa chừng (giống `video_worker/worker.py`).
            cleanup.callback(frames.close)
        prev_time = deps.clock()
        for frame_idx, frame in enumerate(frames):
            pose = deps.estimator.predict(frame)
            analyzer.add_frame(pose)
            _update_hold_timer(
                hold_timer,
                pose,
                rule,
                (frame_time_ms(frame_idx, source.fps), config.rules.min_visibility),
            )
            now = deps.clock()
            frame_seconds.append(now - prev_time)
            prev_time = now
    outcome = _AnalyzerOutcome(
        summary=analyzer.finish(),
        mistake_counts=analyzer.mistake_frame_counts(),
        hold_ms=None if hold_timer is None else hold_timer.total_ms,
    )
    return outcome, frame_seconds


def run_on_video(
    video_path: Path,
    exercise_slug: str,
    config: PyEngineConfig,
    deps: VideoEngineDeps,
) -> VideoRunResult:
    """Chạy engine Python của worker trên một file video (không render), trả C5 kèm tốc độ xử lý."""
    rule = _require_exercise_rule(config.rules, exercise_slug)
    _reset_estimator(deps.estimator)
    source = deps.codec.open_source(video_path)
    outcome, frame_seconds = _consume_video_frames(source, deps, rule, config)
    prediction = _build_prediction(_RunTarget(video_path.stem, exercise_slug), config, outcome)
    return VideoRunResult(
        prediction=prediction,
        frame_count=len(frame_seconds),
        sec_per_video_min=seconds_per_video_minute(frame_seconds, source.fps),
    )

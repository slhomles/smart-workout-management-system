"""Pipeline phân tích từng frame: góc → FSM → luật → điểm → nhận xét (spec ai-video-worker §6 ý 5).

Xử lý một lượt theo từng frame và chỉ giữ bộ đếm, không giữ frame hay pose, để video dài không làm đầy bộ nhớ.
"""

from collections import Counter
from dataclasses import dataclass

import numpy as np

from app.video_worker.feedback import build_feedback
from app.video_worker.form_check import PoseFrame, PoseViolation, check_pose, evaluate_checks
from app.video_worker.geometry import JointMeasure, measure_joint, round_half_up
from app.video_worker.rep_counter import RepCounter
from app.video_worker.rep_events import RepEvent
from app.video_worker.rules import ExerciseRule
from app.video_worker.skeleton import Segment, skeleton_segments
from app.video_worker.stabilizer import PoseStabilizer
from app.video_worker.tempo import correct_form_pct

# Điểm tính theo phần trăm × 100 (số nguyên) để kết quả tất định, khớp `numeric(5,2)` của backend (spec §6 ý 5).
PERCENT_SCALE = 10000
SCORE_DIVISOR = 100


def frame_time_ms(index: int, fps: float) -> int:
    """Thời điểm (ms, làm tròn nửa lên) của frame thứ `index` ở `fps` khung hình/giây."""
    return int(round_half_up(index * 1000 / fps))


@dataclass(frozen=True)
class FrameMark:
    """Dữ liệu vẽ lên một frame: cạnh khung xương và số rep sau frame đó."""

    segments: list[Segment]
    rep_count: int


@dataclass(frozen=True)
class AnalysisSummary:
    """Kết quả cả video; điểm là `None` khi không đủ dữ liệu để chấm."""

    rep_events: list[RepEvent]
    overall_score: float | None
    correct_form_pct: float | None
    feedback_summary: str
    measured_frames: int


def _overall_score(reps: list[RepEvent], evaluated: int, violating: int) -> float | None:
    """Trung bình của % frame đúng form và % rep đủ biên độ; công thức giả định đã chốt ở spec §6 ý 5 (Q4)."""
    if not reps or evaluated == 0:
        return None
    full_rom_count = sum(1 for rep in reps if rep.is_full_rom)
    correct_form = round_half_up(PERCENT_SCALE * (evaluated - violating) / evaluated)
    full_rom = round_half_up(PERCENT_SCALE * full_rom_count / len(reps))
    return round_half_up((correct_form + full_rom) / 2) / SCORE_DIVISOR


class PoseAnalyzer:
    """Phân tích tuần tự các pose của một video theo luật một bài tập."""

    def __init__(
        self,
        rule: ExerciseRule,
        min_visibility: float,
        fps: float,
        stabilizer: PoseStabilizer | None = None,
    ) -> None:
        if rule.rep is None:
            raise ValueError("PoseAnalyzer chưa hỗ trợ mode isometric")
        self._rule = rule
        self._rep = rule.rep
        self._min_visibility = min_visibility
        self._fps = fps
        self._stabilizer = stabilizer
        self._counter = RepCounter(self._rep)
        self._frame_index = 0
        self._measured_frames = 0
        self._evaluated_frames = 0
        self._violating_frames = 0
        self._mistake_frames: Counter[str] = Counter()

    def add_frame(self, pose: np.ndarray | None) -> FrameMark:
        """Đưa pose của frame kế tiếp (`None` khi không có người) và trả dữ liệu vẽ cho frame đó."""
        t_ms = frame_time_ms(self._frame_index, self._fps)
        self._frame_index += 1
        measure = self._measure(pose, self._rep.joint, t_ms)
        update = self._counter.update(t_ms, None if measure is None else measure.angle_deg)
        violations: list[PoseViolation] = []
        if measure is not None:
            self._measured_frames += 1
            if update.phase is not None:
                violations = self._grade_frame(pose, update.phase, t_ms)
        rep_count = len(self._filtered_reps()) if self._stabilizer is not None else update.rep_count
        return FrameMark(skeleton_segments(pose, self._min_visibility, violations), rep_count)

    def finish(self) -> AnalysisSummary:
        """Tổng hợp rep, điểm và nhận xét sau frame cuối."""
        reps = self._filtered_reps()
        return AnalysisSummary(
            rep_events=reps,
            overall_score=_overall_score(reps, self._evaluated_frames, self._violating_frames),
            correct_form_pct=correct_form_pct(self._evaluated_frames, self._violating_frames),
            feedback_summary=build_feedback(reps, dict(self._mistake_frames)),
            measured_frames=self._measured_frames,
        )

    def _measure(self, pose: np.ndarray | None, joint: tuple[str, str, str], t_ms: float) -> JointMeasure | None:
        if self._stabilizer is not None:
            return self._stabilizer.measure_joint(pose, joint, t_ms, self._min_visibility)
        return measure_joint(pose, joint, self._min_visibility)

    def _filtered_reps(self) -> list[RepEvent]:
        raw = self._counter.reps()
        return self._stabilizer.filter_reps(raw) if self._stabilizer is not None else raw

    def _grade_frame(self, pose: np.ndarray | None, phase: str, t_ms: float) -> list[PoseViolation]:
        """Chấm frame theo luật tư thế; mỗi `mistake_code` tính tối đa một lần mỗi frame."""
        stabilizer = self._stabilizer
        if stabilizer is not None:
            raw = evaluate_checks(
                self._rule.checks,
                phase,
                lambda joint: stabilizer.measure_joint(pose, joint, t_ms, self._min_visibility),
                PoseFrame(pose, self._min_visibility),
            )
            violations = stabilizer.debounce_violations(raw)
        else:
            violations = check_pose(self._rule, pose, phase, self._min_visibility)
        self._evaluated_frames += 1
        if violations:
            self._violating_frames += 1
            self._mistake_frames.update({violation.mistake_code for violation in violations})
        return violations

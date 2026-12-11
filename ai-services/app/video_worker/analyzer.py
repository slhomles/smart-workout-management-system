"""Pipeline phân tích từng frame: góc → FSM → luật → điểm → nhận xét (spec ai-video-worker §6 ý 5).

Xử lý một lượt theo từng frame và chỉ giữ bộ đếm, không giữ frame hay pose, để video dài không làm đầy bộ nhớ.
"""

from collections import Counter
from dataclasses import dataclass

import numpy as np

from app.video_worker.feedback import build_feedback, build_isometric_feedback
from app.video_worker.form_check import PoseFrame, PoseViolation, check_pose, evaluate_checks
from app.video_worker.geometry import JointMeasure, measure_joint, round_half_up
from app.video_worker.issue_tracker import IssueTracker, PostureIssueEvent
from app.video_worker.rep_counter import RepCounter
from app.video_worker.rep_events import RepEvent
from app.video_worker.rules import ExerciseRule, RepRule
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
    posture_issues: tuple[PostureIssueEvent, ...] = ()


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
        self._rule = rule
        self._min_visibility = min_visibility
        self._fps = fps
        self._stabilizer = stabilizer
        self._hold_joint: tuple[str, str, str] | None
        self._rep: RepRule | None
        self._counter: RepCounter | None
        if rule.mode == "isometric":
            if rule.hold_joint is None:
                raise ValueError("Rule isometric phải có hold_joint")
            self._hold_joint = rule.hold_joint
            self._rep = None
            self._counter = None
        elif rule.mode == "reps":
            if rule.rep is None:
                raise ValueError("Rule reps phải có rep")
            self._hold_joint = None
            self._rep = rule.rep
            self._counter = RepCounter(rule.rep)
        else:
            raise ValueError(f"mode không hỗ trợ: {rule.mode!r}")
        self._frame_index = 0
        self._measured_frames = 0
        self._evaluated_frames = 0
        self._violating_frames = 0
        self._mistake_frames: Counter[str] = Counter()
        self._active_codes: frozenset[str] = frozenset()
        self._issues = IssueTracker(rule.checks)

    def add_frame(self, pose: np.ndarray | None) -> FrameMark:
        """Đưa pose của frame kế tiếp (`None` khi không có người) và trả dữ liệu vẽ cho frame đó."""
        frame_index = self._frame_index
        t_ms = frame_time_ms(frame_index, self._fps)
        self._frame_index += 1
        if self._hold_joint is not None:
            return self._add_isometric_frame(pose, self._hold_joint, frame_index, t_ms)
        return self._add_reps_frame(pose, frame_index, t_ms)

    def finish(self) -> AnalysisSummary:
        """Tổng hợp rep, điểm, nhận xét và các lỗi tư thế sau frame cuối."""
        if self._hold_joint is not None:
            return self._finish_isometric()
        if self._counter is None:
            raise RuntimeError("PoseAnalyzer ở chế độ reps thiếu bộ đếm rep")
        reps = self._filtered_reps(self._counter)
        partial_code = None if self._rep is None else self._rep.partial_mistake_code
        return AnalysisSummary(
            rep_events=reps,
            overall_score=_overall_score(reps, self._evaluated_frames, self._violating_frames),
            correct_form_pct=correct_form_pct(self._evaluated_frames, self._violating_frames),
            feedback_summary=build_feedback(reps, dict(self._mistake_frames)),
            measured_frames=self._measured_frames,
            posture_issues=tuple(self._issues.finish(reps, partial_code)),
        )

    def _add_isometric_frame(
        self, pose: np.ndarray | None, hold_joint: tuple[str, str, str], frame_index: int, t_ms: int
    ) -> FrameMark:
        measure = self._measure(pose, hold_joint, t_ms)
        violations: list[PoseViolation] = []
        if measure is not None:
            self._measured_frames += 1
            violations = self._grade_frame(pose, "hold", frame_index, t_ms)
        else:
            self._reset_active_codes()
        return FrameMark(skeleton_segments(pose, self._min_visibility, violations), 0)

    def _add_reps_frame(self, pose: np.ndarray | None, frame_index: int, t_ms: int) -> FrameMark:
        rep = self._rep
        counter = self._counter
        if rep is None or counter is None:
            raise RuntimeError("PoseAnalyzer ở chế độ reps thiếu cấu hình đếm rep")
        measure = self._measure(pose, rep.joint, t_ms)
        update = counter.update(t_ms, None if measure is None else measure.angle_deg)
        violations: list[PoseViolation] = []
        if measure is not None:
            self._measured_frames += 1
        if measure is not None and update.phase is not None:
            violations = self._grade_frame(pose, update.phase, frame_index, t_ms)
        else:
            self._reset_active_codes()
        rep_count = len(self._filtered_reps(counter)) if self._stabilizer is not None else update.rep_count
        return FrameMark(skeleton_segments(pose, self._min_visibility, violations), rep_count)

    def _finish_isometric(self) -> AnalysisSummary:
        form_pct = correct_form_pct(self._evaluated_frames, self._violating_frames)
        # Làm tròn nửa lên bằng round_half_up thay cho round() của Python (spec ai-pose-rules-v2 §2.3).
        hold_ms = int(round_half_up(self._measured_frames * 1000 / self._fps))
        return AnalysisSummary(
            rep_events=[],
            overall_score=form_pct,
            correct_form_pct=form_pct,
            feedback_summary=build_isometric_feedback(hold_ms, dict(self._mistake_frames)),
            measured_frames=self._measured_frames,
            posture_issues=tuple(self._issues.finish([])),
        )

    def _measure(self, pose: np.ndarray | None, joint: tuple[str, str, str], t_ms: float) -> JointMeasure | None:
        if self._stabilizer is not None:
            return self._stabilizer.measure_joint(pose, joint, t_ms, self._min_visibility)
        return measure_joint(pose, joint, self._min_visibility)

    def _filtered_reps(self, counter: RepCounter) -> list[RepEvent]:
        raw = counter.reps()
        return self._stabilizer.filter_reps(raw) if self._stabilizer is not None else raw

    def _reset_active_codes(self) -> None:
        self._active_codes = frozenset()
        self._issues.reset()

    def _grade_frame(self, pose: np.ndarray | None, phase: str, frame_index: int, t_ms: int) -> list[PoseViolation]:
        """Chấm frame theo luật tư thế; mỗi `mistake_code` tính tối đa một lần mỗi frame."""
        stabilizer = self._stabilizer
        if stabilizer is not None:
            raw = evaluate_checks(
                self._rule.checks,
                phase,
                lambda joint: stabilizer.measure_joint(pose, joint, t_ms, self._min_visibility),
                PoseFrame(pose, self._min_visibility),
                self._active_codes,
            )
        else:
            raw = check_pose(self._rule, pose, phase, self._min_visibility, self._active_codes)
        # Cổng margin đặt trước debounce: trạng thái lưu theo tập mã vi phạm thô của khung hiện tại (spec §2.4).
        self._active_codes = frozenset(violation.mistake_code for violation in raw)
        violations = stabilizer.debounce_violations(raw) if stabilizer is not None else raw
        self._evaluated_frames += 1
        self._issues.record(frame_index, t_ms, violations)
        if violations:
            self._violating_frames += 1
            self._mistake_frames.update({violation.mistake_code for violation in violations})
        return violations

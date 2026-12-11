"""Unit test cho IssueTracker: gom đợt lỗi liên tục, gắn rep_no, partial ROM và lọc kiểu góc."""

from app.video_worker.form_check import PoseViolation
from app.video_worker.issue_tracker import IssueTracker
from app.video_worker.rep_events import RepEvent
from app.video_worker.rules_schema import FormCheck


def _angle_check(code: str, severity: str = "critical") -> FormCheck:
    return FormCheck(
        mistake_code=code,
        joint=("shoulder", "hip", "knee"),
        min_deg=40.0,
        max_deg=None,
        phases=("eccentric", "bottom", "concentric"),
        severity=severity,
        check_type="joint_angle",
    )


def _ratio_check(code: str) -> FormCheck:
    return FormCheck(
        mistake_code=code,
        joint=("shoulder", "hip", "knee"),
        min_deg=None,
        max_deg=None,
        phases=("concentric",),
        severity="warning",
        check_type="x_alignment",
        points=("wrist", "ankle"),
        max_ratio=0.45,
    )


def _violation(code: str, angle: float, severity: str = "critical") -> PoseViolation:
    return PoseViolation(
        mistake_code=code,
        severity=severity,
        joint=("shoulder", "hip", "knee"),
        side="left",
        measured_angle_deg=angle,
    )


def test_deduplicates_consecutive_violation_frames_and_maps_rep_no() -> None:
    tracker = IssueTracker([_angle_check("SQUAT_BACK_ROUNDING")])
    tracker.record(10, 1000, [_violation("SQUAT_BACK_ROUNDING", 35.2)])
    tracker.record(11, 1033, [_violation("SQUAT_BACK_ROUNDING", 33.8)])
    tracker.record(12, 1066, [])
    tracker.record(40, 4500, [_violation("SQUAT_BACK_ROUNDING", 37.0)])

    reps = [
        RepEvent(1, 500, 1000, 100, 900, 100, 82.0, 170.0, True),
        RepEvent(2, 4000, 1000, 100, 900, 100, 85.0, 170.0, True),
    ]
    issues = tracker.finish(reps, partial_mistake_code="SQUAT_SHALLOW_DEPTH")

    assert len(issues) == 2
    assert (issues[0].mistake_code, issues[0].rep_no, issues[0].offset_ms, issues[0].measured_angle_deg) == (
        "SQUAT_BACK_ROUNDING",
        1,
        1000,
        35.2,
    )
    assert (issues[1].mistake_code, issues[1].rep_no, issues[1].offset_ms, issues[1].frame_index) == (
        "SQUAT_BACK_ROUNDING",
        2,
        4500,
        40,
    )


def test_ratio_check_clears_measured_angle_and_emits_partial_rom_issue() -> None:
    tracker = IssueTracker([_ratio_check("DEADLIFT_BAR_DRIFT")])
    tracker.record(5, 800, [_violation("DEADLIFT_BAR_DRIFT", 0.62, severity="warning")])

    reps = [RepEvent(1, 0, 1000, 0, 1000, 0, 115.0, 168.0, False)]
    issues = tracker.finish(reps, partial_mistake_code="SQUAT_SHALLOW_DEPTH")

    assert len(issues) == 2
    assert issues[0].mistake_code == "DEADLIFT_BAR_DRIFT"
    assert issues[0].measured_angle_deg is None
    assert issues[1].mistake_code == "SQUAT_SHALLOW_DEPTH"
    assert issues[1].rep_no == 1
    assert issues[1].offset_ms == 1000
    assert issues[1].measured_angle_deg == 115.0

"""Unit test cho pipeline `app.video_worker.analyzer` (AVW-08), nhận xét `feedback` và khung xương `skeleton` (AVW-09).

Quy ước theo spec docs/features/ai-video-worker.md §5: `SQ`, `TRUNK`, `SQ_RULE` là luật giả (chỉ là dữ liệu test),
`SEQ16` là chuỗi góc gối 16 frame ở fps 10, `trunk_deg = 30` ở frame 5 và 6.
"""

import numpy as np
import pytest

from app.video_worker.analyzer import AnalysisSummary, FrameMark, PoseAnalyzer, frame_time_ms
from app.video_worker.feedback import MAX_FEEDBACK_LENGTH, build_feedback
from app.video_worker.form_check import PoseViolation
from app.video_worker.rep_events import RepEvent
from app.video_worker.rules import ExerciseRule, FormCheck, RepRule
from app.video_worker.skeleton import COCO_SKELETON_EDGES, Segment, skeleton_segments
from tests.test_video_worker_rules import KP

SQ = RepRule(
    joint=("hip", "knee", "ankle"),
    start="extended",
    first_phase="eccentric",
    extended_deg=160,
    flexed_deg=100,
    partial_deg=130,
    partial_mistake_code="SQUAT_SHALLOW_DEPTH",
)
TRUNK = FormCheck(
    mistake_code="SQUAT_BACK_ROUNDING",
    joint=("shoulder", "hip", "knee"),
    min_deg=40,
    max_deg=None,
    phases=("eccentric", "bottom", "concentric"),
    severity="critical",
)
SQ_RULE = ExerciseRule(source="test", view="side", rep=SQ, checks=(TRUNK,))

SEQ16: list[float | None] = [None, 170, 170, 150, 120, 95, 95, 120, 150, 170, 170, 150, 95, 150, 170, None]
ROUNDED_TRUNK_FRAMES = {5, 6}
FPS = 10.0
NO_REP_FEEDBACK = "Không đếm được rep nào. Hãy quay ngang người và giữ toàn thân trong khung hình."

SEQ16_REP_1 = {
    "rep_no": 1,
    "start_offset_ms": 200,
    "eccentric_ms": 200,
    "pause_bottom_ms": 200,
    "concentric_ms": 200,
    "pause_top_ms": 200,
    "min_joint_angle_deg": pytest.approx(95, abs=0.01),
    "max_joint_angle_deg": pytest.approx(170, abs=0.01),
    "is_full_rom": True,
}
SEQ16_REP_2 = {
    "rep_no": 2,
    "start_offset_ms": 1000,
    "eccentric_ms": 100,
    "pause_bottom_ms": 100,
    "concentric_ms": 100,
    "pause_top_ms": 0,
    "min_joint_angle_deg": pytest.approx(95, abs=0.01),
    "max_joint_angle_deg": pytest.approx(170, abs=0.01),
    "is_full_rom": True,
}


def seq16_pose(index: int) -> np.ndarray | None:
    knee = SEQ16[index]
    if knee is None:
        return None
    trunk = 30.0 if index in ROUNDED_TRUNK_FRAMES else 170.0
    return KP(knee, trunk)


def run_seq16() -> tuple[list[FrameMark], AnalysisSummary]:
    analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=FPS)
    marks = [analyzer.add_frame(seq16_pose(index)) for index in range(len(SEQ16))]
    return marks, analyzer.finish()


def edge_flags(mark: FrameMark) -> dict[tuple[int, int], bool]:
    """Ánh xạ cạnh → `is_violation`, nhận diện cạnh qua toạ độ đã làm tròn của pose."""
    return {(segment.start, segment.end): segment.is_violation for segment in mark.segments}


def rounded_xy(pose: np.ndarray, index: int) -> tuple[int, int]:
    x, y = pose[index][:2]
    return int(np.floor(x + 0.5)), int(np.floor(y + 0.5))


def make_rep(rep_no: int, eccentric_ms: int, concentric_ms: int, is_full_rom: bool = True) -> RepEvent:
    return RepEvent(rep_no, 0, eccentric_ms, 0, concentric_ms, 0, 95.0, 170.0, is_full_rom)


# --- AVW-08: PoseAnalyzer ---------------------------------------------------------------------------------------


@pytest.mark.tc("AVW-08")
def test_finish_seq16_returns_two_reps_with_exact_timings() -> None:
    _, summary = run_seq16()

    assert [rep.to_dict() for rep in summary.rep_events] == [SEQ16_REP_1, SEQ16_REP_2]


@pytest.mark.tc("AVW-08")
def test_finish_seq16_two_violating_frames_returns_scores_and_measured_frames() -> None:
    _, summary = run_seq16()

    assert summary.correct_form_pct == 85.71
    assert summary.overall_score == 92.86
    assert summary.measured_frames == 14


@pytest.mark.tc("AVW-08")
def test_finish_seq16_returns_exact_vietnamese_feedback() -> None:
    _, summary = run_seq16()

    assert summary.feedback_summary == (
        "Đếm được 2 rep (2 rep đủ biên độ). Tempo trung bình: hạ 0,2 giây, lên 0,2 giây. "
        "Lỗi tư thế: SQUAT_BACK_ROUNDING (2 khung hình)."
    )


@pytest.mark.tc("AVW-08")
def test_add_frame_seq16_returns_rep_count_after_each_update() -> None:
    marks, _ = run_seq16()

    assert [mark.rep_count for mark in marks] == [0] * 9 + [1] * 5 + [2] * 2


@pytest.mark.tc("AVW-08")
def test_add_frame_seq16_no_person_frames_return_empty_segments() -> None:
    marks, _ = run_seq16()

    assert marks[0].segments == []
    assert marks[15].segments == []


@pytest.mark.tc("AVW-08")
@pytest.mark.parametrize("index", sorted(ROUNDED_TRUNK_FRAMES))
def test_add_frame_rounded_trunk_marks_shoulder_hip_knee_edges_as_violation(index: int) -> None:
    marks, _ = run_seq16()
    pose = seq16_pose(index)
    assert pose is not None

    shoulder, hip, knee, ankle = (rounded_xy(pose, keypoint) for keypoint in (5, 11, 13, 15))
    assert len(marks[index].segments) == 3
    assert edge_flags(marks[index]) == {(shoulder, hip): True, (hip, knee): True, (knee, ankle): False}


@pytest.mark.tc("AVW-08")
def test_add_frame_seq16_other_frames_have_no_violation_segment() -> None:
    marks, _ = run_seq16()

    for index, mark in enumerate(marks):
        if index in ROUNDED_TRUNK_FRAMES or SEQ16[index] is None:
            continue
        assert len(mark.segments) == 3, index
        assert not any(segment.is_violation for segment in mark.segments), index


@pytest.mark.tc("AVW-08")
@pytest.mark.parametrize(("index", "fps", "expected"), [(2, 30.0, 67), (3, 29.97, 100), (0, 10.0, 0)])
def test_frame_time_ms_index_and_fps_returns_rounded_int_ms(index: int, fps: float, expected: int) -> None:
    result = frame_time_ms(index, fps)

    assert result == expected
    assert isinstance(result, int)


@pytest.mark.tc("AVW-08")
def test_finish_five_standing_frames_without_rep_returns_full_form_and_no_score() -> None:
    analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=FPS)
    for _ in range(5):
        analyzer.add_frame(KP(170))

    summary = analyzer.finish()

    assert summary.rep_events == []
    assert summary.overall_score is None
    assert summary.correct_form_pct == 100
    assert summary.measured_frames == 5
    assert summary.feedback_summary == NO_REP_FEEDBACK


@pytest.mark.tc("AVW-08")
def test_finish_no_person_frames_returns_none_scores_and_zero_measured() -> None:
    analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=FPS)
    marks = [analyzer.add_frame(None) for _ in range(3)]

    summary = analyzer.finish()

    assert [(mark.segments, mark.rep_count) for mark in marks] == [([], 0)] * 3
    assert summary.measured_frames == 0
    assert summary.correct_form_pct is None
    assert summary.overall_score is None
    assert summary.feedback_summary == NO_REP_FEEDBACK


@pytest.mark.tc("AVW-08")
def test_build_feedback_several_mistakes_sorts_by_frames_desc_then_code() -> None:
    reps = [make_rep(1, 1449, 951), make_rep(2, 1450, 1049, is_full_rom=False)]

    feedback = build_feedback(reps, {"B_CODE": 3, "A_CODE": 3, "C_CODE": 7})

    assert feedback == (
        "Đếm được 2 rep (1 rep đủ biên độ). Tempo trung bình: hạ 1,5 giây, lên 1,0 giây. "
        "Lỗi tư thế: C_CODE (7 khung hình), A_CODE (3 khung hình), B_CODE (3 khung hình)."
    )


@pytest.mark.tc("AVW-08")
def test_build_feedback_reps_without_mistakes_returns_no_mistake_sentence() -> None:
    feedback = build_feedback([make_rep(1, 2950, 1000)], {})

    assert feedback == (
        "Đếm được 1 rep (1 rep đủ biên độ). Tempo trung bình: hạ 3,0 giây, lên 1,0 giây. "
        "Không phát hiện lỗi tư thế."
    )


@pytest.mark.tc("AVW-08")
def test_build_feedback_no_rep_ignores_mistakes() -> None:
    assert build_feedback([], {"SQUAT_BACK_ROUNDING": 4}) == NO_REP_FEEDBACK


@pytest.mark.tc("AVW-08")
def test_build_feedback_very_long_mistakes_truncates_to_2000_chars() -> None:
    mistakes = {f"CODE_{index:03d}_" + "X" * 40: index + 1 for index in range(100)}

    feedback = build_feedback([make_rep(1, 1000, 1000)], mistakes)

    assert len(feedback) == MAX_FEEDBACK_LENGTH
    assert feedback.startswith("Đếm được 1 rep (1 rep đủ biên độ). Tempo trung bình: hạ 1,0 giây, lên 1,0 giây.")


# --- AVW-09: skeleton_segments ----------------------------------------------------------------------------------


def full_pose(confidence: float = 0.9) -> np.ndarray:
    """17 điểm, toạ độ thực khác nhau theo chỉ số; điểm 0 là `(10.6, 20.4)` để kiểm làm tròn."""
    pose = np.zeros((17, 3), dtype=np.float64)
    for index in range(17):
        pose[index] = [10.6 + 10 * index, 20.4 + 5 * index, confidence]
    return pose


def expected_point(index: int) -> tuple[int, int]:
    # 10.6 + 10k làm tròn nửa lên thành 11 + 10k; 20.4 + 5k thành 20 + 5k (trừ khi phần lẻ ≥ 0.5).
    return int(np.floor(10.6 + 10 * index + 0.5)), int(np.floor(20.4 + 5 * index + 0.5))


@pytest.mark.tc("AVW-09")
def test_coco_skeleton_edges_returns_twelve_body_edges() -> None:
    assert COCO_SKELETON_EDGES == (
        (5, 6), (5, 7), (7, 9), (6, 8), (8, 10), (5, 11), (6, 12), (11, 12), (11, 13), (13, 15), (12, 14), (14, 16),
    )


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_full_pose_returns_twelve_rounded_int_segments() -> None:
    segments = skeleton_segments(full_pose(), 0.5, [])

    assert segments == [
        Segment(expected_point(first), expected_point(second), False) for first, second in COCO_SKELETON_EDGES
    ]
    assert all(isinstance(value, int) for segment in segments for value in (*segment.start, *segment.end))


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_point_10_6_20_4_rounds_half_up_to_11_20() -> None:
    pose = full_pose()
    pose[5] = [10.6, 20.4, 0.9]
    pose[6] = [30.5, 40.5, 0.9]

    first = skeleton_segments(pose, 0.5, [])[0]

    assert (first.start, first.end) == ((11, 20), (31, 41))
    assert type(first.start[0]) is int


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_right_trunk_violation_marks_only_right_hip_edges() -> None:
    violation = PoseViolation("SQUAT_BACK_ROUNDING", "critical", ("shoulder", "hip", "knee"), "right", 30.0)

    segments = skeleton_segments(full_pose(), 0.5, [violation])

    flagged = [edge for edge, segment in zip(COCO_SKELETON_EDGES, segments, strict=True) if segment.is_violation]
    assert len(segments) == 12
    assert flagged == [(6, 12), (12, 14)]


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_low_confidence_left_knee_drops_its_edges() -> None:
    pose = full_pose()
    pose[13, 2] = 0.3

    segments = skeleton_segments(pose, 0.5, [])

    expected_edges = [edge for edge in COCO_SKELETON_EDGES if 13 not in edge]
    assert len(segments) == 10
    assert segments == [Segment(expected_point(a), expected_point(b), False) for a, b in expected_edges]


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_no_pose_returns_empty() -> None:
    assert skeleton_segments(None, 0.5, []) == []


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_threshold_above_confidence_returns_empty() -> None:
    assert skeleton_segments(full_pose(), 0.95, []) == []


@pytest.mark.tc("AVW-09")
def test_skeleton_segments_wrong_shape_or_non_finite_point_skips_safely() -> None:
    pose = full_pose()
    pose[16, 0] = np.nan

    segments = skeleton_segments(pose, 0.5, [])

    assert skeleton_segments(np.zeros((10, 3)), 0.5, []) == []
    assert len(segments) == 11
    assert all(expected_point(16) != segment.end for segment in segments)

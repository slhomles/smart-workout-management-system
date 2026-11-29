"""Unit test cho FSM đếm rep (`rep_counter`, AVW-04..06), luật tư thế (`form_check`) và tempo (`tempo`) (AVW-07).

Số kỳ vọng chép từ spec docs/features/ai-video-worker.md §5, khớp test jest `frontend/__tests__/fe-pose-*.test.ts`
(AVW-06 lấy số của test jest, spec §6 ý 3). Rule giả chỉ là dữ liệu test, không phải ngưỡng thật.
"""

import dataclasses
import math

import numpy as np
import pytest

from app.video_worker.form_check import PoseViolation, check_pose
from app.video_worker.rep_counter import RepCounter, RepEvent, RepUpdate, phase_of
from app.video_worker.rules import ExerciseRule, FormCheck, RepRule
from app.video_worker.tempo import TempoSummary, correct_form_pct, summarize_tempo

SQ = RepRule(
    joint=("hip", "knee", "ankle"),
    start="extended",
    first_phase="eccentric",
    extended_deg=160,
    flexed_deg=100,
    partial_deg=130,
    partial_mistake_code="SQUAT_SHALLOW_DEPTH",
)
CURL = RepRule(("shoulder", "elbow", "wrist"), "extended", "concentric", 150, 60, 100, None)
DL = RepRule(("shoulder", "hip", "knee"), "flexed", "concentric", 165, 100, 130, None)

MS_FIELDS = ("start_offset_ms", "eccentric_ms", "pause_bottom_ms", "concentric_ms", "pause_top_ms")
REP_EVENT_KEYS = {"rep_no", *MS_FIELDS, "min_joint_angle_deg", "max_joint_angle_deg", "is_full_rom"}
STATES = ["idle", "at_start", "moving_out", "at_end", "moving_back"]

Pair = tuple[float, float | None]

AVW04_FIRST_REP: list[Pair] = [
    (0, 170), (500, 165), (1000, 150), (2500, 120), (4000, 95), (4200, 90), (4500, 110), (5000, 140), (5500, 165),
]
AVW04_REP_1 = {
    "rep_no": 1,
    "start_offset_ms": 1000,
    "eccentric_ms": 3000,
    "pause_bottom_ms": 500,
    "concentric_ms": 1000,
    "pause_top_ms": 0,
    "min_joint_angle_deg": 90,
    "max_joint_angle_deg": 165,
    "is_full_rom": True,
}
AVW06_INVALID_SAMPLES: list[Pair] = [
    (0, None), (100, 170), (1100, 150), (2100, 95), (2200, math.nan), (2300, math.inf), (2400, -0.1), (2500, 180.1),
    (2000, 170), (3100, 165),
]


def feed(counter: RepCounter, pairs: list[Pair]) -> list[RepUpdate]:
    """Đưa lần lượt từng `(t_ms, angle)` vào `counter.update`."""
    return [counter.update(t_ms, angle) for t_ms, angle in pairs]


def completed_dict(update: RepUpdate) -> dict[str, object]:
    assert update.completed_rep is not None
    return update.completed_rep.to_dict()


def assert_subset(actual: dict[str, object], expected: dict[str, object]) -> None:
    assert {key: actual[key] for key in expected} == expected


def assert_ms_fields_are_int(reps: list[RepEvent]) -> None:
    for rep in reps:
        for name in MS_FIELDS:
            assert type(getattr(rep, name)) is int, name


# --- AVW-04: rep đủ biên độ, hai rep ---------------------------------------------------------------------------


@pytest.mark.tc("AVW-04")
def test_update_full_rom_squat_returns_states_phases_and_rep() -> None:
    updates = feed(RepCounter(SQ), AVW04_FIRST_REP)

    assert [f"{u.state}/{u.phase}" for u in updates] == [
        "at_start/top",
        "at_start/top",
        "moving_out/eccentric",
        "moving_out/eccentric",
        "at_end/bottom",
        "at_end/bottom",
        "moving_back/concentric",
        "moving_back/concentric",
        "at_start/top",
    ]
    assert [(u.completed_rep, u.rep_count, u.partial_mistake_code) for u in updates[:-1]] == [(None, 0, None)] * 8
    last = updates[-1]
    assert completed_dict(last) == AVW04_REP_1
    assert set(completed_dict(last)) == REP_EVENT_KEYS
    assert last.rep_count == 1
    assert last.partial_mistake_code is None


@pytest.mark.tc("AVW-04")
def test_reps_second_rep_leaves_start_updates_previous_pause_top() -> None:
    counter = RepCounter(SQ)
    first_updates = feed(counter, AVW04_FIRST_REP)
    assert counter.reps()[0].pause_top_ms == 0

    feed(counter, [(6500, 170), (7000, 150)])
    assert counter.reps()[0].pause_top_ms == 1500
    # completed_rep đã trả ra trước đó giữ nguyên pause_top_ms = 0.
    assert completed_dict(first_updates[-1])["pause_top_ms"] == 0

    end = feed(counter, [(8000, 98), (8300, 120), (9000, 162)])
    assert end[-1].rep_count == 2
    assert [rep.to_dict() for rep in counter.reps()] == [
        {**AVW04_REP_1, "pause_top_ms": 1500},
        {
            "rep_no": 2,
            "start_offset_ms": 7000,
            "eccentric_ms": 1000,
            "pause_bottom_ms": 300,
            "concentric_ms": 700,
            "pause_top_ms": 0,
            "min_joint_angle_deg": 98,
            "max_joint_angle_deg": 162,
            "is_full_rom": True,
        },
    ]
    assert completed_dict(end[-1]) == counter.reps()[1].to_dict()
    assert_ms_fields_are_int(counter.reps())


@pytest.mark.tc("AVW-04")
def test_reps_mutating_returned_list_does_not_change_next_call() -> None:
    counter = RepCounter(SQ)
    feed(counter, AVW04_FIRST_REP)

    copy = counter.reps()
    copy.append(dataclasses.replace(copy[0], rep_no=99))
    copy.pop(0)
    copy.clear()

    assert [rep.to_dict() for rep in counter.reps()] == [AVW04_REP_1]
    assert counter.reps() is not counter.reps()
    with pytest.raises(dataclasses.FrozenInstanceError):
        counter.reps()[0].eccentric_ms = 1  # type: ignore[misc]  # cố ý gán vào dataclass frozen để kiểm bất biến


@pytest.mark.tc("AVW-04")
def test_update_fractional_t_ms_returns_int_ms_fields_rounded_half_up() -> None:
    counter = RepCounter(SQ)
    updates = feed(counter, [(0.2, 170), (1000.4, 150), (2000.6, 90), (2500.5, 120), (3000.2, 170)])

    assert_subset(
        completed_dict(updates[-1]),
        {"start_offset_ms": 1000, "eccentric_ms": 1000, "pause_bottom_ms": 500, "concentric_ms": 500},
    )
    assert_ms_fields_are_int(counter.reps())


# --- AVW-05: concentric trước, bắt đầu ở flexed, biên ngưỡng -----------------------------------------------------


@pytest.mark.tc("AVW-05")
def test_update_curl_concentric_first_returns_phases_and_rep() -> None:
    updates = feed(RepCounter(CURL), [(0, 160), (400, 140), (1200, 55), (1500, 58), (1800, 80), (4800, 155)])

    assert [u.phase for u in updates] == ["bottom", "concentric", "top", "top", "eccentric", "bottom"]
    assert completed_dict(updates[-1]) == {
        "rep_no": 1,
        "start_offset_ms": 400,
        "concentric_ms": 800,
        "pause_top_ms": 600,
        "eccentric_ms": 3000,
        "pause_bottom_ms": 0,
        "min_joint_angle_deg": 55,
        "max_joint_angle_deg": 155,
        "is_full_rom": True,
    }


@pytest.mark.tc("AVW-05")
def test_update_deadlift_flexed_start_returns_states_and_rep() -> None:
    updates = feed(RepCounter(DL), [(0, 90), (300, 120), (1300, 170), (2300, 150), (4300, 95)])

    assert [u.state for u in updates] == ["at_start", "moving_out", "at_end", "moving_back", "at_start"]
    assert_subset(
        completed_dict(updates[-1]),
        {
            "start_offset_ms": 300,
            "concentric_ms": 1000,
            "pause_top_ms": 1000,
            "eccentric_ms": 2000,
            "pause_bottom_ms": 0,
            "min_joint_angle_deg": 95,
            "max_joint_angle_deg": 170,
        },
    )


@pytest.mark.tc("AVW-05")
def test_phase_of_five_states_returns_phase_by_first_phase() -> None:
    assert [phase_of(state, SQ) for state in STATES] == [None, "top", "eccentric", "bottom", "concentric"]
    assert [phase_of(state, CURL) for state in STATES] == [None, "bottom", "concentric", "top", "eccentric"]


@pytest.mark.tc("AVW-05")
def test_update_below_extended_threshold_stays_idle_until_equal() -> None:
    updates = feed(RepCounter(SQ), [(0, 130), (100, 90), (200, 159.9), (300, 160)])

    for update in updates[:3]:
        assert update.state == "idle"
        assert update.phase is None
    assert updates[3].state == "at_start"


@pytest.mark.tc("AVW-05")
def test_update_bounce_at_bottom_keeps_enter_o_and_last_leave_o() -> None:
    updates = feed(
        RepCounter(SQ), [(0, 170), (1000, 100.1), (2000, 100), (2500, 100.1), (3000, 100), (3500, 159.9), (4000, 160)]
    )

    assert [u.state for u in updates[1:]] == [
        "moving_out", "at_end", "moving_back", "at_end", "moving_back", "at_start",
    ]
    assert_subset(
        completed_dict(updates[-1]),
        {
            "start_offset_ms": 1000,
            "eccentric_ms": 1000,
            "pause_bottom_ms": 1500,
            "concentric_ms": 500,
            "min_joint_angle_deg": 100,
            "max_joint_angle_deg": 160,
            "is_full_rom": True,
        },
    )
    assert updates[-1].rep_count == 1


@pytest.mark.tc("AVW-05")
def test_update_jump_start_to_opposite_and_back_returns_zero_phases() -> None:
    updates = feed(RepCounter(SQ), [(0, 170), (1000, 90), (2000, 170)])

    assert updates[1].state == "at_end"
    assert_subset(
        completed_dict(updates[2]),
        {"start_offset_ms": 1000, "eccentric_ms": 0, "pause_bottom_ms": 1000, "concentric_ms": 0, "is_full_rom": True},
    )


# --- AVW-06: thiếu biên độ, nhiễu, mẫu lỗi, reset, ngưỡng sai ------------------------------------------------------


@pytest.mark.tc("AVW-06")
def test_update_partial_rep_and_noise_returns_partial_code_and_real_pause() -> None:
    counter = RepCounter(SQ)
    updates = feed(
        counter,
        [
            (0, 170), (1000, 150), (2000, 125), (2600, 128), (3000, 165), (4000, 145), (4500, 140), (5000, 170),
            (6000, 150), (7000, 95), (8000, 165),
        ],
    )

    partial = updates[4]
    assert completed_dict(partial) == {
        "rep_no": 1,
        "start_offset_ms": 1000,
        "eccentric_ms": 1000,
        "pause_bottom_ms": 0,
        "concentric_ms": 1000,
        "pause_top_ms": 0,
        "min_joint_angle_deg": 125,
        "max_joint_angle_deg": 165,
        "is_full_rom": False,
    }
    assert partial.partial_mistake_code == "SQUAT_SHALLOW_DEPTH"
    assert partial.rep_count == 1
    noise = updates[7]
    assert (noise.state, noise.completed_rep, noise.rep_count, noise.partial_mistake_code) == ("at_start", None, 1, None)
    second = updates[10]
    assert_subset(completed_dict(second), {"rep_no": 2, "start_offset_ms": 6000, "is_full_rom": True})
    assert second.partial_mistake_code is None
    assert counter.reps()[0].pause_top_ms == 3000


@pytest.mark.tc("AVW-06")
def test_update_noise_back_to_start_resets_last_pause_to_zero() -> None:
    counter = RepCounter(SQ)
    feed(counter, [(0, 170), (1000, 150), (2000, 95), (3000, 165)])

    assert counter.update(4000, 145).state == "moving_out"
    assert counter.reps()[0].pause_top_ms == 1000
    back = counter.update(5000, 170)
    assert (back.state, back.rep_count) == ("at_start", 1)
    assert counter.reps()[0].pause_top_ms == 0


@pytest.mark.tc("AVW-06")
def test_update_angle_equal_partial_returns_partial_rep_per_jest() -> None:
    updates = feed(RepCounter(SQ), [(0, 170), (1000, 130), (2000, 170)])

    last = updates[-1]
    assert_subset(
        completed_dict(last),
        {
            "eccentric_ms": 0,
            "pause_bottom_ms": 0,
            "concentric_ms": 1000,
            "min_joint_angle_deg": 130,
            "max_joint_angle_deg": 170,
            "is_full_rom": False,
        },
    )
    assert last.partial_mistake_code == "SQUAT_SHALLOW_DEPTH"
    assert last.rep_count == 1


@pytest.mark.tc("AVW-06")
def test_update_deadlift_partial_rep_returns_null_partial_code() -> None:
    updates = feed(RepCounter(DL), [(0, 90), (1000, 130), (2000, 95)])

    last = updates[-1]
    assert_subset(
        completed_dict(last),
        {
            "concentric_ms": 0,
            "pause_top_ms": 0,
            "eccentric_ms": 1000,
            "min_joint_angle_deg": 95,
            "max_joint_angle_deg": 130,
            "is_full_rom": False,
        },
    )
    assert last.partial_mistake_code is None


@pytest.mark.tc("AVW-06")
def test_update_invalid_or_backward_samples_are_ignored() -> None:
    updates = feed(RepCounter(SQ), AVW06_INVALID_SAMPLES)

    assert updates[0].state == "idle"
    assert [(u.state, u.phase, u.completed_rep, u.partial_mistake_code, u.rep_count) for u in updates[4:9]] == [
        ("at_end", "bottom", None, None, 0)
    ] * 5
    # Đi thẳng O → S trong một mẫu nên leaveO = enterS = 3100, concentric_ms = 0 (theo test jest, spec §6 ý 3).
    assert_subset(
        completed_dict(updates[9]),
        {
            "start_offset_ms": 1000,
            "eccentric_ms": 1000,
            "pause_bottom_ms": 1000,
            "concentric_ms": 0,
            "min_joint_angle_deg": 95,
            "max_joint_angle_deg": 165,
        },
    )


@pytest.mark.tc("AVW-06")
def test_update_non_finite_t_ms_ignored_equal_t_ms_accepted() -> None:
    updates = feed(RepCounter(SQ), [(100, 170), (math.nan, 150), (math.inf, 150), (100, 150)])

    assert [u.state for u in updates] == ["at_start", "at_start", "at_start", "moving_out"]


@pytest.mark.tc("AVW-06")
def test_update_first_valid_sample_while_idle_sets_t0() -> None:
    updates = feed(RepCounter(SQ), [(0, 0), (100, 180), (500, 90), (900, 170)])

    assert updates[0].state == "idle"
    assert completed_dict(updates[3])["start_offset_ms"] == 500


@pytest.mark.tc("AVW-06")
def test_reset_after_reps_clears_reps_and_t0() -> None:
    counter = RepCounter(SQ)
    feed(counter, AVW06_INVALID_SAMPLES)
    assert len(counter.reps()) == 1

    counter.reset()

    assert counter.reps() == []
    first = counter.update(5000, 170)
    assert (first.state, first.rep_count) == ("at_start", 0)
    after = feed(counter, [(6000, 90), (7000, 170)])
    assert_subset(completed_dict(after[1]), {"rep_no": 1, "start_offset_ms": 1000})


@pytest.mark.tc("AVW-06")
@pytest.mark.parametrize(
    "patch",
    [
        {"flexed_deg": 160},
        {"partial_deg": 100},
        {"partial_deg": 160},
        {"extended_deg": 181},
        {"flexed_deg": math.nan},
        {"flexed_deg": -1},
        {"extended_deg": math.inf},
    ],
)
def test_rep_counter_invalid_thresholds_raises_value_error(patch: dict[str, float]) -> None:
    with pytest.raises(ValueError):
        RepCounter(dataclasses.replace(SQ, **patch))  # type: ignore[arg-type]  # patch chỉ chứa field ngưỡng float


@pytest.mark.tc("AVW-06")
def test_rep_counter_boundary_thresholds_zero_and_180_accepted() -> None:
    counter = RepCounter(dataclasses.replace(SQ, flexed_deg=0, extended_deg=180))

    assert counter.update(0, 180).state == "at_start"


# --- AVW-07: check_pose, summarize_tempo, correct_form_pct --------------------------------------------------------

LEFT = {"shoulder": 5, "elbow": 7, "wrist": 9, "hip": 11, "knee": 13, "ankle": 15}
TEST_MIN = FormCheck("TEST_MIN_ANGLE", ("shoulder", "hip", "knee"), 90, None, ("eccentric", "bottom", "concentric"),
                     "critical")
TEST_MAX = FormCheck("TEST_MAX_ANGLE", ("shoulder", "elbow", "wrist"), None, 90,
                     ("eccentric", "bottom", "concentric", "top"), "warning")
CHECK_RULE = ExerciseRule(source="test", view="side", rep=SQ, checks=(TEST_MIN, TEST_MAX))
TILTED_SHOULDER = (0.1, 1.0)


def arm_pose(shoulder: tuple[float, float], elbow_deg: float = 90.0, conf: float = 0.9) -> np.ndarray:
    """Pose `(17, 3)`: bên trái tin cậy `conf`, hông (0,0), gối (1,0); khuỷu ngay dưới vai, góc khuỷu `elbow_deg`."""
    pose = np.zeros((17, 3), dtype=np.float64)
    radians = math.radians(elbow_deg)
    elbow = (shoulder[0], shoulder[1] + 1)
    wrist = (elbow[0] + math.sin(radians), elbow[1] - math.cos(radians))
    points = {"shoulder": shoulder, "elbow": elbow, "wrist": wrist, "hip": (0.0, 0.0), "knee": (1.0, 0.0),
              "ankle": (1.0, 1.0)}
    for name, (x, y) in points.items():
        pose[LEFT[name]] = [x, y, conf]
    return pose


@pytest.mark.tc("AVW-07")
def test_check_pose_hip_below_min_returns_one_violation() -> None:
    result = check_pose(CHECK_RULE, arm_pose(TILTED_SHOULDER), "eccentric", 0.5)

    assert result == [PoseViolation("TEST_MIN_ANGLE", "critical", ("shoulder", "hip", "knee"), "left", 84.29)]
    assert result[0].measured_angle_deg == 84.29


@pytest.mark.tc("AVW-07")
def test_check_pose_angle_equal_threshold_returns_empty() -> None:
    assert check_pose(CHECK_RULE, arm_pose((0.0, 1.0)), "eccentric", 0.5) == []


@pytest.mark.tc("AVW-07")
def test_check_pose_phase_not_in_check_phases_skips_check() -> None:
    result = check_pose(CHECK_RULE, arm_pose(TILTED_SHOULDER), "top", 0.5)

    assert "TEST_MIN_ANGLE" not in [violation.mistake_code for violation in result]
    assert result == []


@pytest.mark.tc("AVW-07")
def test_check_pose_phase_none_returns_empty() -> None:
    assert check_pose(CHECK_RULE, arm_pose(TILTED_SHOULDER, elbow_deg=120), None, 0.5) == []


@pytest.mark.tc("AVW-07")
def test_check_pose_low_confidence_returns_empty() -> None:
    assert check_pose(CHECK_RULE, arm_pose(TILTED_SHOULDER, elbow_deg=120, conf=0.3), "eccentric", 0.5) == []


@pytest.mark.tc("AVW-07")
def test_check_pose_two_violations_returns_in_checks_order() -> None:
    result = check_pose(CHECK_RULE, arm_pose(TILTED_SHOULDER, elbow_deg=120), "eccentric", 0.5)

    assert [violation.mistake_code for violation in result] == ["TEST_MIN_ANGLE", "TEST_MAX_ANGLE"]
    assert result[1] == PoseViolation("TEST_MAX_ANGLE", "warning", ("shoulder", "elbow", "wrist"), "left", 120)


def tempo_rep(phases: tuple[int, int, int, int], is_full_rom: bool) -> RepEvent:
    """Rep chỉ đặt các field `summarize_tempo` dùng (ecc, pause_bottom, conc, pause_top)."""
    eccentric, pause_bottom, concentric, pause_top = phases
    return RepEvent(1, 0, eccentric, pause_bottom, concentric, pause_top, None, None, is_full_rom)


@pytest.mark.tc("AVW-07")
def test_summarize_tempo_three_reps_returns_rounded_averages() -> None:
    reps = [
        tempo_rep((3000, 200, 1000, 300), True),
        tempo_rep((2901, 100, 1100, 300), True),
        tempo_rep((2000, 0, 901, 0), False),
    ]

    summary = summarize_tempo(reps)

    assert summary == TempoSummary(
        rep_count=3,
        avg_eccentric_ms=2634,
        avg_pause_bottom_ms=100,
        avg_concentric_ms=1000,
        avg_pause_top_ms=200,
        time_under_tension_ms=11802,
        full_rom_pct=66.7,
    )
    assert summary is not None
    assert type(summary.avg_eccentric_ms) is int
    assert type(summary.time_under_tension_ms) is int


@pytest.mark.tc("AVW-07")
def test_summarize_tempo_half_average_rounds_up() -> None:
    summary = summarize_tempo([tempo_rep((1000, 0, 0, 0), True), tempo_rep((1001, 0, 0, 0), True)])

    assert summary is not None
    assert summary.avg_eccentric_ms == 1001
    assert summary.full_rom_pct == 100


@pytest.mark.tc("AVW-07")
def test_summarize_tempo_empty_returns_none() -> None:
    assert summarize_tempo([]) is None


@pytest.mark.tc("AVW-07")
@pytest.mark.parametrize(
    ("evaluated", "violating", "expected"),
    [(0, 0, None), (10, 0, 100), (3, 1, 66.67), (3, 3, 0)],
)
def test_correct_form_pct_valid_counts_returns_rounded_pct(
    evaluated: int, violating: int, expected: float | None
) -> None:
    assert correct_form_pct(evaluated, violating) == expected


@pytest.mark.tc("AVW-07")
@pytest.mark.parametrize(("evaluated", "violating"), [(2, 3), (-1, 0), (2.5, 1), (3, math.nan), (True, 0)])
def test_correct_form_pct_invalid_counts_raises_value_error(evaluated: float, violating: float) -> None:
    with pytest.raises(ValueError):
        correct_form_pct(evaluated, violating)  # type: ignore[arg-type]  # cố ý truyền số không nguyên để kiểm lỗi

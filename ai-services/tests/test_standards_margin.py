"""Unit và integration test cho biên dung sai `margin_deg` trong engine worker (PSTD-05, PSTD-06)."""

import json
import math
from dataclasses import replace
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.video_worker.analyzer import AnalysisSummary, FrameMark, PoseAnalyzer
from app.video_worker.form_check import PoseFrame, evaluate_checks
from app.video_worker.geometry import COCO_KEYPOINT_INDEX, JointMeasure
from app.video_worker.margin import is_violation
from app.video_worker.rules import (
    ExerciseRule,
    FormCheck,
    PoseRulesError,
    load_pose_rules,
    validate_pose_rules,
)
from app.video_worker.stabilizer import PoseStabilizer, StabilizerConfig
from tests.test_video_worker_analyzer import FPS, SEQ16, SQ, SQ_RULE, TRUNK, seq16_pose
from tests.test_video_worker_rules import KP

MARGIN_CASES_PATH = Path(__file__).resolve().parents[2] / "shared" / "eval-contracts" / "margin-cases.v1.json"
MARGIN_CONTRACT: dict[str, Any] = json.loads(MARGIN_CASES_PATH.read_text("utf-8"))
MARGIN_CASES: list[dict[str, Any]] = MARGIN_CONTRACT["cases"]
TEST_SLUG = "test-squat"


def _minimal_rules(check: dict[str, Any]) -> dict[str, Any]:
    return {
        "version": 1,
        "min_visibility": 0.5,
        "exercises": {
            TEST_SLUG: {
                "source": "test margin",
                "view": "side",
                "rep": {
                    "joint": ["hip", "knee", "ankle"],
                    "start": "extended",
                    "first_phase": "eccentric",
                    "extended_deg": 160,
                    "flexed_deg": 100,
                    "partial_deg": 130,
                    "partial_mistake_code": "TEST_SHALLOW",
                },
                "checks": [check],
            },
        },
    }


_CHECK_TEMPLATES: dict[str, dict[str, Any]] = {
    "joint_angle": {
        "type": "joint_angle",
        "mistake_code": "TEST_ANGLE",
        "joint": ["shoulder", "hip", "knee"],
        "min_deg": 160,
        "max_deg": None,
        "phases": ["bottom"],
        "severity": "warning",
    },
    "segment_tilt": {
        "type": "segment_tilt",
        "mistake_code": "TEST_TILT",
        "segment": ["shoulder", "hip"],
        "axis": "horizontal",
        "min_deg": None,
        "max_deg": 25,
        "phases": ["hold"],
        "severity": "warning",
    },
    "x_alignment": {
        "type": "x_alignment",
        "mistake_code": "TEST_ALIGN",
        "points": ["wrist", "shoulder"],
        "max_ratio": 0.3,
        "phases": ["top"],
        "severity": "warning",
    },
    "knee_valgus": {
        "type": "knee_valgus",
        "mistake_code": "TEST_VALGUS",
        "min_ratio": 0.8,
        "phases": ["bottom"],
        "severity": "warning",
    },
}


def _check_dict(check_type: str, margin_deg: object = None, *, include_margin: bool = True) -> dict[str, Any]:
    base = dict(_CHECK_TEMPLATES[check_type])
    if include_margin:
        base["margin_deg"] = margin_deg
    return base


def _form_check_from_contract(raw: dict[str, Any]) -> FormCheck:
    check_type = str(raw["type"])
    min_deg = None if raw["min_deg"] is None else float(raw["min_deg"])
    max_deg = None if raw["max_deg"] is None else float(raw["max_deg"])
    margin_deg = None if raw["margin_deg"] is None else float(raw["margin_deg"])
    if check_type == "segment_tilt":
        return FormCheck(
            mistake_code="CONTRACT_TILT",
            joint=("shoulder", "hip", "hip"),
            min_deg=min_deg,
            max_deg=max_deg,
            phases=("bottom",),
            severity="warning",
            check_type="segment_tilt",
            segment=("shoulder", "hip"),
            axis="horizontal",
            margin_deg=margin_deg,
        )
    return FormCheck(
        mistake_code="CONTRACT_ANGLE",
        joint=("hip", "knee", "ankle"),
        min_deg=min_deg,
        max_deg=max_deg,
        phases=("bottom",),
        severity="warning",
        check_type="joint_angle",
        margin_deg=margin_deg,
    )


def _pose_for_horizontal_tilt(tilt_deg: float) -> np.ndarray:
    """Pose COCO-17 có đoạn (shoulder, hip) trái nghiêng đúng `tilt_deg` độ so với trục ngang."""
    pose = np.zeros((17, 3), dtype=np.float64)
    rad = math.radians(tilt_deg)
    pose[COCO_KEYPOINT_INDEX["shoulder"]["left"]] = [100.0, 100.0, 0.9]
    pose[COCO_KEYPOINT_INDEX["hip"]["left"]] = [100.0 + 100.0 * math.cos(rad), 100.0 + 100.0 * math.sin(rad), 0.9]
    return pose


def _squat_rule_with_margin(margin_deg: float | None) -> ExerciseRule:
    trunk_with_margin = replace(TRUNK, margin_deg=margin_deg)
    return ExerciseRule(source="test", view="side", rep=SQ, checks=(trunk_with_margin,))


def _run_sequence(
    rule: ExerciseRule,
    poses: list[np.ndarray | None],
    stabilizer: PoseStabilizer | None = None,
) -> tuple[list[FrameMark], AnalysisSummary]:
    analyzer = PoseAnalyzer(rule, 0.5, fps=FPS, stabilizer=stabilizer)
    marks = [analyzer.add_frame(pose) for pose in poses]
    return marks, analyzer.finish()


# --- PSTD-05: parse & validate margin_deg trong rules_schema ---------------------------------------------------


@pytest.mark.tc("PSTD-05")
@pytest.mark.parametrize("check_type", ["joint_angle", "segment_tilt"])
@pytest.mark.parametrize("margin", [0, 5, 20, 12.5])
def test_validate_pose_rules_valid_margin_deg_sets_form_check_field(check_type: str, margin: float) -> None:
    rules = validate_pose_rules(_minimal_rules(_check_dict(check_type, margin)))

    check = rules.exercises[TEST_SLUG].checks[0]
    assert check.margin_deg == float(margin)


@pytest.mark.tc("PSTD-05")
@pytest.mark.parametrize("check_type", ["joint_angle", "segment_tilt"])
def test_validate_pose_rules_null_margin_deg_on_angle_checks_returns_none(check_type: str) -> None:
    rules = validate_pose_rules(_minimal_rules(_check_dict(check_type, None)))

    assert rules.exercises[TEST_SLUG].checks[0].margin_deg is None


@pytest.mark.tc("PSTD-05")
@pytest.mark.parametrize("check_type", ["joint_angle", "segment_tilt", "x_alignment", "knee_valgus"])
def test_validate_pose_rules_omitted_margin_deg_defaults_to_none(check_type: str) -> None:
    rules = validate_pose_rules(_minimal_rules(_check_dict(check_type, include_margin=False)))

    assert rules.exercises[TEST_SLUG].checks[0].margin_deg is None


@pytest.mark.tc("PSTD-05")
@pytest.mark.parametrize("check_type", ["joint_angle", "segment_tilt"])
@pytest.mark.parametrize("bad_margin", [-1, 21, True, False, "5", math.nan, math.inf])
def test_validate_pose_rules_invalid_margin_deg_raises_at_exact_path(
    check_type: str, bad_margin: object
) -> None:
    with pytest.raises(PoseRulesError) as caught:
        validate_pose_rules(_minimal_rules(_check_dict(check_type, bad_margin)))

    assert caught.value.path == f"exercises.{TEST_SLUG}.checks.0.margin_deg"


@pytest.mark.tc("PSTD-05")
@pytest.mark.parametrize("check_type", ["x_alignment", "knee_valgus"])
@pytest.mark.parametrize("margin", [0, 5, None])
def test_validate_pose_rules_margin_deg_on_ratio_checks_raises_at_exact_path(
    check_type: str, margin: object
) -> None:
    with pytest.raises(PoseRulesError) as caught:
        validate_pose_rules(_minimal_rules(_check_dict(check_type, margin)))

    assert caught.value.path == f"exercises.{TEST_SLUG}.checks.0.margin_deg"


@pytest.mark.tc("PSTD-05")
def test_load_pose_rules_real_file_is_valid_with_all_margin_deg_none() -> None:
    rules = load_pose_rules()

    assert len(rules.exercises) > 0
    for rule in rules.exercises.values():
        for check in rule.checks:
            assert check.margin_deg is None


# --- PSTD-06: hợp đồng margin-cases.v1.json, evaluate_checks và PoseAnalyzer -----------------------------------


@pytest.mark.tc("PSTD-06")
def test_margin_cases_contract_file_has_expected_schema_and_five_cases() -> None:
    assert MARGIN_CONTRACT["schema"] == "sw-margin-cases/v1"
    assert len(MARGIN_CASES) == 5


@pytest.mark.tc("PSTD-06")
@pytest.mark.parametrize("case", MARGIN_CASES, ids=[case["id"] for case in MARGIN_CASES])
def test_is_violation_contract_case_matches_every_step(case: dict[str, Any]) -> None:
    check = _form_check_from_contract(case["check"])
    was_active = False

    for step_index, step in enumerate(case["steps"]):
        if not step["in_phase"] or step["value"] is None:
            actual = False
            was_active = False
        else:
            actual = is_violation(check, float(step["value"]), was_active)
            was_active = actual
        assert actual is step["expect_violation"], f"{case['id']} step {step_index}"


@pytest.mark.tc("PSTD-06")
@pytest.mark.parametrize("case", MARGIN_CASES, ids=[case["id"] for case in MARGIN_CASES])
def test_evaluate_checks_contract_case_matches_every_step(case: dict[str, Any]) -> None:
    check = _form_check_from_contract(case["check"])
    active_codes: frozenset[str] = frozenset()

    for step_index, step in enumerate(case["steps"]):
        phase = "bottom" if step["in_phase"] else "top"
        value = step["value"]
        frame = (
            PoseFrame(None, 0.5)
            if value is None
            else PoseFrame(_pose_for_horizontal_tilt(float(value)), 0.5)
        )
        violations = evaluate_checks(
            (check,),
            phase,
            lambda _joint, v=value: None if v is None else JointMeasure("left", float(v)),
            frame=frame,
            active_codes=active_codes,
        )
        actual = bool(violations)
        active_codes = frozenset(v.mistake_code for v in violations)
        assert actual is step["expect_violation"], f"{case['id']} step {step_index}"


@pytest.mark.tc("PSTD-06")
@pytest.mark.parametrize("was_active", [False, True])
def test_is_violation_ratio_checks_ignore_hysteresis_state(was_active: bool) -> None:
    align = FormCheck(
        "ALIGN", ("wrist", "shoulder", "shoulder"), None, None, ("top",), "warning",
        check_type="x_alignment", points=("wrist", "shoulder"), max_ratio=0.3,
    )
    valgus = FormCheck(
        "VALGUS", ("hip", "knee", "knee"), None, None, ("bottom",), "warning",
        check_type="knee_valgus", min_ratio=0.8,
    )

    assert is_violation(align, 0.3, was_active) is False
    assert is_violation(align, 0.31, was_active) is True
    assert is_violation(valgus, 0.8, was_active) is False
    assert is_violation(valgus, 0.79, was_active) is True


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_margin_zero_matches_no_margin_exactly() -> None:
    poses = [seq16_pose(i) for i in range(len(SEQ16))]

    marks_none, summary_none = _run_sequence(SQ_RULE, poses)
    marks_zero, summary_zero = _run_sequence(_squat_rule_with_margin(0.0), poses)

    assert marks_zero == marks_none
    assert summary_zero == summary_none
    assert summary_none.correct_form_pct == 85.71
    assert summary_none.overall_score == 92.86
    assert summary_none.measured_frames == 14


def _squat_poses(trunk_by_index: dict[int, float]) -> list[np.ndarray | None]:
    return [
        None if knee is None else KP(knee, trunk_by_index.get(idx, 170.0))
        for idx, knee in enumerate(SEQ16)
    ]


def _flagged_frame_indices(marks: list[FrameMark]) -> list[int]:
    return [idx for idx, mark in enumerate(marks) if any(seg.is_violation for seg in mark.segments)]


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_borderline_frames_within_margin_not_counted_as_violation() -> None:
    # TRUNK.min_deg = 40; trunk = 37 vượt ngưỡng gốc 3 độ nhưng nằm trong margin_deg = 5.
    poses = _squat_poses({5: 37.0, 6: 37.0})

    _, summary_plain = _run_sequence(SQ_RULE, poses)
    marks_margin, summary_margin = _run_sequence(_squat_rule_with_margin(5.0), poses)

    assert summary_plain.correct_form_pct == 85.71
    assert "SQUAT_BACK_ROUNDING (2 khung hình)" in summary_plain.feedback_summary
    assert summary_margin.correct_form_pct == 100.0
    assert summary_margin.overall_score == 100.0
    assert "Không phát hiện lỗi tư thế." in summary_margin.feedback_summary
    assert _flagged_frame_indices(marks_margin) == []


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_hysteresis_and_reset_on_missing_frame() -> None:
    # Frame 4: 37 (chưa vào), 5: 34 (vào < 35), 6: 37 (giữ < 40), 7: 40 (thoát >= 40), 8: 37 (không vào lại).
    poses = _squat_poses({4: 37.0, 5: 34.0, 6: 37.0, 7: 40.0, 8: 37.0})

    marks, summary = _run_sequence(_squat_rule_with_margin(5.0), poses)

    assert _flagged_frame_indices(marks) == [5, 6]
    assert "SQUAT_BACK_ROUNDING (2 khung hình)" in summary.feedback_summary


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_ungraded_none_frame_resets_active_margin_state() -> None:
    # Frame 5 vào vi phạm (34 < 35), frame 6 mất người (None -> reset), frame 7 góc 37 không bị giữ vi phạm.
    poses = _squat_poses({5: 34.0, 7: 37.0})
    poses[6] = None

    marks, _ = _run_sequence(_squat_rule_with_margin(5.0), poses)

    assert _flagged_frame_indices(marks) == [5]
    assert marks[6].segments == []


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_isometric_missing_frame_resets_active_margin_state() -> None:
    check = FormCheck(
        "PLANK_HIP_SAG", ("shoulder", "hip", "knee"), 40.0, None, ("hold",), "warning", margin_deg=5.0
    )
    plank_rule = ExerciseRule(
        source="test", view="side", rep=None, checks=(check,), mode="isometric", hold_joint=("hip", "knee", "ankle")
    )
    poses: list[np.ndarray | None] = [KP(170.0, 34.0), None, KP(170.0, 37.0)]

    marks, summary = _run_sequence(plank_rule, poses)

    assert _flagged_frame_indices(marks) == [0]
    assert summary.measured_frames == 2
    assert summary.correct_form_pct == 50.0


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_margin_state_is_isolated_per_instance() -> None:
    rule = _squat_rule_with_margin(5.0)
    analyzer_a = PoseAnalyzer(rule, 0.5, fps=FPS)
    analyzer_b = PoseAnalyzer(rule, 0.5, fps=FPS)

    for knee in (170.0, 150.0, 120.0):
        analyzer_a.add_frame(KP(knee, 170.0))
        analyzer_b.add_frame(KP(knee, 170.0))
    mark_a = analyzer_a.add_frame(KP(95.0, 34.0))
    mark_b = analyzer_b.add_frame(KP(95.0, 37.0))

    assert _flagged_frame_indices([mark_a]) == [0]
    assert _flagged_frame_indices([mark_b]) == []


@pytest.mark.tc("PSTD-06")
def test_pose_analyzer_margin_gate_runs_before_stabilizer_debounce() -> None:
    # Filter passthrough (median=1, alpha=1.0), debounce cần 2 frame liên tiếp (200ms ở 10fps).
    # Frame 5: 34 (<35) -> raw vi phạm, debounce chưa phát (streak 1).
    # Frame 6: 37 (<40) -> nhờ _active_codes lấy từ raw trước debounce nên vẫn vi phạm -> debounce phát (streak 2).
    cfg = StabilizerConfig(median_window=1, ema_alpha=1.0, min_violation_ms=200)
    stabilizer = PoseStabilizer(fps=FPS, config=cfg)
    poses = _squat_poses({5: 34.0, 6: 37.0})

    marks, summary = _run_sequence(_squat_rule_with_margin(5.0), poses, stabilizer=stabilizer)

    assert _flagged_frame_indices(marks) == [6]
    assert "SQUAT_BACK_ROUNDING (1 khung hình)" in summary.feedback_summary

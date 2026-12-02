"""Unit test cho bộ luật tư thế v2 theo spec `docs/features/ai-pose-rules-v2.md` (APRV-01..14).

Số ngưỡng trong fixture chỉ là dữ liệu test giả lập, không phải ngưỡng tập luyện thật.
"""

import copy
import json
import math
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

import numpy as np
import pytest

import app.video_worker
from app.video_worker.analyzer import AnalysisSummary, FrameMark, PoseAnalyzer
from app.video_worker.feedback import MAX_ISOMETRIC_FEEDBACK_LENGTH, NO_HOLD_MESSAGE, build_isometric_feedback
from app.video_worker.form_check import PoseFrame, PoseViolation, check_pose, evaluate_checks
from app.video_worker.geometry import (
    COCO_KEYPOINT_INDEX,
    JointMeasure,
    measure_joint,
    measure_knee_valgus,
    measure_segment_tilt,
    measure_x_alignment,
)
from app.video_worker.rules import (
    POSE_RULES_PATH,
    ExerciseRule,
    FormCheck,
    PoseRulesError,
    RepRule,
    load_pose_rules,
    validate_pose_rules,
)
from app.video_worker.skeleton import COCO_SKELETON_EDGES, skeleton_segments
from app.video_worker.stabilizer import PoseStabilizer, StabilizerConfig
from tests.test_video_worker_adapters import _forbidden_imports
from tests.test_video_worker_analyzer import SEQ16_REP_1, SEQ16_REP_2, run_seq16
from tests.test_video_worker_rules import SIX_SLUGS, VALID_FIXTURE

Mutation = Callable[[dict[str, Any]], object]

V2_FIXTURE: dict[str, Any] = {
    "version": 1,
    "min_visibility": 0.5,
    "exercises": {
        "push-up": {
            "source": "dữ liệu test v1",
            "view": "side",
            "rep": {
                "joint": ["shoulder", "elbow", "wrist"],
                "start": "extended",
                "first_phase": "eccentric",
                "extended_deg": 160,
                "flexed_deg": 90,
                "partial_deg": 120,
                "partial_mistake_code": "PUSHUP_PARTIAL_ROM",
            },
            "checks": [
                {
                    "mistake_code": "PUSHUP_HIP_SAG",
                    "joint": ["shoulder", "hip", "ankle"],
                    "min_deg": 160,
                    "max_deg": None,
                    "phases": ["eccentric", "bottom", "concentric", "top"],
                    "severity": "warning",
                },
            ],
        },
        "plank": {
            "source": "dữ liệu test isometric",
            "view": "side",
            "mode": "isometric",
            "rep": None,
            "hold_joint": ["shoulder", "hip", "ankle"],
            "checks": [
                {
                    "mistake_code": "PLANK_HIP_SAG",
                    "joint": ["shoulder", "hip", "ankle"],
                    "min_deg": 160,
                    "max_deg": None,
                    "phases": ["hold"],
                    "severity": "warning",
                },
                {
                    "type": "segment_tilt",
                    "mistake_code": "PLANK_TORSO_TILT",
                    "segment": ["shoulder", "hip"],
                    "axis": "horizontal",
                    "min_deg": None,
                    "max_deg": 20,
                    "phases": ["hold"],
                    "severity": "warning",
                },
            ],
        },
        "overhead-press": {
            "source": "dữ liệu test x_alignment",
            "view": "side",
            "rep": {
                "joint": ["shoulder", "elbow", "wrist"],
                "start": "flexed",
                "first_phase": "concentric",
                "extended_deg": 160,
                "flexed_deg": 80,
                "partial_deg": 120,
                "partial_mistake_code": None,
            },
            "checks": [
                {
                    "type": "x_alignment",
                    "mistake_code": "OHP_BAR_FORWARD",
                    "points": ["wrist", "shoulder"],
                    "max_ratio": 0.3,
                    "phases": ["concentric", "top"],
                    "severity": "warning",
                },
            ],
        },
        "goblet-squat": {
            "source": "dữ liệu test knee_valgus",
            "view": "front",
            "rep": {
                "joint": ["hip", "knee", "ankle"],
                "start": "extended",
                "first_phase": "eccentric",
                "extended_deg": 160,
                "flexed_deg": 90,
                "partial_deg": 130,
                "partial_mistake_code": None,
            },
            "checks": [
                {
                    "type": "knee_valgus",
                    "mistake_code": "SQUAT_KNEE_VALGUS",
                    "min_ratio": 0.7,
                    "phases": ["eccentric", "bottom", "concentric"],
                    "severity": "critical",
                },
            ],
        },
    },
}

PLANK = "exercises.plank"
OHP = "exercises.overhead-press"
GOBLET = "exercises.goblet-squat"
PUSHUP = "exercises.push-up"


def _set_exercise(slug: str, field: str, value: object) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        raw["exercises"][slug][field] = value
        return raw

    return mutate


def _del_exercise_field(slug: str, field: str) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        del raw["exercises"][slug][field]
        return raw

    return mutate


def _set_check(slug: str, index: int, **fields: object) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        raw["exercises"][slug]["checks"][index].update(fields)
        return raw

    return mutate


def _del_check_field(slug: str, index: int, field: str) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        del raw["exercises"][slug]["checks"][index][field]
        return raw

    return mutate


def _capture_v2_error(build: Mutation) -> PoseRulesError:
    raw = build(copy.deepcopy(V2_FIXTURE))
    with pytest.raises(PoseRulesError) as caught:
        validate_pose_rules(raw)
    return caught.value


# --- APRV-01: tương thích ngược JSON v1 -------------------------------------------------------------------------


@pytest.mark.tc("APRV-01")
def test_validate_pose_rules_v1_fixture_defaults_mode_and_check_type() -> None:
    rules = validate_pose_rules(copy.deepcopy(VALID_FIXTURE))
    rule = rules.exercises["push-up"]
    check = rule.checks[0]

    assert rule.mode == "reps"
    assert rule.hold_joint is None
    assert check.check_type == "joint_angle"
    assert (check.segment, check.axis, check.points, check.max_ratio, check.min_ratio) == (
        None,
        None,
        None,
        None,
        None,
    )
    assert rule == ExerciseRule(
        source="dữ liệu test",
        view="side",
        rep=RepRule(("shoulder", "elbow", "wrist"), "extended", "eccentric", 160, 90, 120, "PUSHUP_PARTIAL_ROM"),
        checks=(
            FormCheck(
                mistake_code="PUSHUP_HIP_SAG",
                joint=("shoulder", "hip", "ankle"),
                min_deg=160,
                max_deg=None,
                phases=("eccentric", "bottom", "concentric", "top"),
                severity="warning",
            ),
        ),
    )


@pytest.mark.tc("APRV-01")
def test_load_pose_rules_real_file_v1_entries_default_to_reps_and_joint_angle() -> None:
    raw_exercises: dict[str, dict[str, Any]] = json.loads(POSE_RULES_PATH.read_text(encoding="utf-8"))["exercises"]
    rules = load_pose_rules()

    for slug, raw_exercise in raw_exercises.items():
        rule = rules.exercises[slug]
        if "mode" not in raw_exercise:
            assert (rule.mode, rule.hold_joint) == ("reps", None)
            assert rule.rep is not None
        for check, raw_check in zip(rule.checks, raw_exercise["checks"], strict=True):
            if "type" not in raw_check:
                assert (
                    check.check_type,
                    check.segment,
                    check.axis,
                    check.points,
                    check.max_ratio,
                    check.min_ratio,
                ) == ("joint_angle", None, None, None, None, None)


# --- APRV-02: segment_tilt --------------------------------------------------------------------------------------


@pytest.mark.tc("APRV-02")
def test_validate_pose_rules_segment_tilt_valid_parses_fields_and_ignores_joint() -> None:
    raw = copy.deepcopy(V2_FIXTURE)
    raw["exercises"]["plank"]["checks"][1]["joint"] = "ignored-garbage"
    raw["exercises"]["plank"]["checks"].append({
        "type": "segment_tilt",
        "mistake_code": "PLANK_SHIN_TILT",
        "segment": ["knee", "ankle"],
        "axis": "vertical",
        "min_deg": 10,
        "max_deg": 90,
        "phases": ["hold"],
        "severity": "info",
    })

    checks = validate_pose_rules(raw).exercises["plank"].checks
    horizontal, vertical = checks[1], checks[2]

    assert horizontal == FormCheck(
        mistake_code="PLANK_TORSO_TILT",
        joint=("shoulder", "hip", "hip"),
        min_deg=None,
        max_deg=20,
        phases=("hold",),
        severity="warning",
        check_type="segment_tilt",
        segment=("shoulder", "hip"),
        axis="horizontal",
    )
    assert vertical == FormCheck(
        mistake_code="PLANK_SHIN_TILT",
        joint=("knee", "ankle", "ankle"),
        min_deg=10,
        max_deg=90,
        phases=("hold",),
        severity="info",
        check_type="segment_tilt",
        segment=("knee", "ankle"),
        axis="vertical",
    )


SEGMENT_TILT_INVALID_CASES: list[tuple[str, Mutation, str]] = [
    ("axis-la", _set_check("plank", 1, axis="diagonal"), f"{PLANK}.checks.1.axis"),
    ("axis-null", _set_check("plank", 1, axis=None), f"{PLANK}.checks.1.axis"),
    ("axis-thieu", _del_check_field("plank", 1, "axis"), f"{PLANK}.checks.1.axis"),
    ("segment-1-khop", _set_check("plank", 1, segment=["shoulder"]), f"{PLANK}.checks.1.segment"),
    ("segment-3-khop", _set_check("plank", 1, segment=["shoulder", "hip", "ankle"]), f"{PLANK}.checks.1.segment"),
    ("segment-khop-la", _set_check("plank", 1, segment=["shoulder", "neck"]), f"{PLANK}.checks.1.segment"),
    ("max-deg-91", _set_check("plank", 1, max_deg=91), f"{PLANK}.checks.1.max_deg"),
    ("min-deg-am", _set_check("plank", 1, min_deg=-1), f"{PLANK}.checks.1.min_deg"),
    ("min-lon-hon-max", _set_check("plank", 1, min_deg=50, max_deg=30), f"{PLANK}.checks.1.min_deg"),
    ("ca-hai-can-null", _set_check("plank", 1, min_deg=None, max_deg=None), f"{PLANK}.checks.1"),
    ("type-la", _set_check("plank", 1, type="distance"), f"{PLANK}.checks.1.type"),
    ("type-null", _set_check("plank", 1, type=None), f"{PLANK}.checks.1.type"),
]


@pytest.mark.tc("APRV-02")
@pytest.mark.parametrize(
    ("build", "expected_path"),
    [case[1:] for case in SEGMENT_TILT_INVALID_CASES],
    ids=[case[0] for case in SEGMENT_TILT_INVALID_CASES],
)
def test_validate_pose_rules_segment_tilt_invalid_raises_error_at_path(build: Mutation, expected_path: str) -> None:
    error = _capture_v2_error(build)

    assert isinstance(error, PoseRulesError)
    assert error.path == expected_path


# --- APRV-03: x_alignment & knee_valgus -------------------------------------------------------------------------


@pytest.mark.tc("APRV-03")
def test_validate_pose_rules_x_alignment_and_knee_valgus_valid_parse_fields() -> None:
    rules = validate_pose_rules(copy.deepcopy(V2_FIXTURE))
    alignment = rules.exercises["overhead-press"].checks[0]
    valgus = rules.exercises["goblet-squat"].checks[0]

    assert alignment == FormCheck(
        mistake_code="OHP_BAR_FORWARD",
        joint=("wrist", "shoulder", "shoulder"),
        min_deg=None,
        max_deg=None,
        phases=("concentric", "top"),
        severity="warning",
        check_type="x_alignment",
        points=("wrist", "shoulder"),
        max_ratio=0.3,
    )
    assert valgus == FormCheck(
        mistake_code="SQUAT_KNEE_VALGUS",
        joint=("hip", "knee", "knee"),
        min_deg=None,
        max_deg=None,
        phases=("eccentric", "bottom", "concentric"),
        severity="critical",
        check_type="knee_valgus",
        min_ratio=0.7,
    )


ALIGNMENT_VALGUS_INVALID_CASES: list[tuple[str, Mutation, str]] = [
    ("max-ratio-0", _set_check("overhead-press", 0, max_ratio=0), f"{OHP}.checks.0.max_ratio"),
    ("max-ratio-am", _set_check("overhead-press", 0, max_ratio=-0.5), f"{OHP}.checks.0.max_ratio"),
    ("max-ratio-true", _set_check("overhead-press", 0, max_ratio=True), f"{OHP}.checks.0.max_ratio"),
    ("max-ratio-vuot-5", _set_check("overhead-press", 0, max_ratio=5.01), f"{OHP}.checks.0.max_ratio"),
    ("max-ratio-nan", _set_check("overhead-press", 0, max_ratio=math.nan), f"{OHP}.checks.0.max_ratio"),
    ("points-thieu", _del_check_field("overhead-press", 0, "points"), f"{OHP}.checks.0.points"),
    ("points-3-khop", _set_check("overhead-press", 0, points=["wrist", "shoulder", "hip"]), f"{OHP}.checks.0.points"),
    ("min-ratio-0", _set_check("goblet-squat", 0, min_ratio=0), f"{GOBLET}.checks.0.min_ratio"),
    ("min-ratio-am", _set_check("goblet-squat", 0, min_ratio=-0.2), f"{GOBLET}.checks.0.min_ratio"),
    ("min-ratio-vuot-2", _set_check("goblet-squat", 0, min_ratio=2.01), f"{GOBLET}.checks.0.min_ratio"),
    ("min-ratio-true", _set_check("goblet-squat", 0, min_ratio=True), f"{GOBLET}.checks.0.min_ratio"),
    ("min-ratio-thieu", _del_check_field("goblet-squat", 0, "min_ratio"), f"{GOBLET}.checks.0.min_ratio"),
]


@pytest.mark.tc("APRV-03")
@pytest.mark.parametrize(
    ("build", "expected_path"),
    [case[1:] for case in ALIGNMENT_VALGUS_INVALID_CASES],
    ids=[case[0] for case in ALIGNMENT_VALGUS_INVALID_CASES],
)
def test_validate_pose_rules_alignment_and_valgus_invalid_raises_at_path(build: Mutation, expected_path: str) -> None:
    error = _capture_v2_error(build)

    assert isinstance(error, PoseRulesError)
    assert error.path == expected_path


# --- APRV-04: mode isometric & hold_joint -----------------------------------------------------------------------


@pytest.mark.tc("APRV-04")
def test_validate_pose_rules_isometric_valid_parses_hold_joint_and_hold_phase() -> None:
    plank = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]

    assert plank.mode == "isometric"
    assert plank.rep is None
    assert plank.hold_joint == ("shoulder", "hip", "ankle")
    assert plank.checks[0].phases == ("hold",)


@pytest.mark.tc("APRV-04")
def test_validate_pose_rules_isometric_ignores_rep_and_reps_ignores_hold_joint() -> None:
    raw = copy.deepcopy(V2_FIXTURE)
    raw["exercises"]["plank"]["rep"] = {"ignored": "object"}
    raw["exercises"]["push-up"]["hold_joint"] = ["not", "validated"]
    rules_with_rep = validate_pose_rules(raw)

    raw_no_rep = copy.deepcopy(V2_FIXTURE)
    del raw_no_rep["exercises"]["plank"]["rep"]
    rules_without_rep = validate_pose_rules(raw_no_rep)

    assert rules_with_rep.exercises["plank"].rep is None
    assert rules_with_rep.exercises["push-up"].hold_joint is None
    assert rules_without_rep.exercises["plank"].rep is None


ISOMETRIC_INVALID_CASES: list[tuple[str, Mutation, str]] = [
    ("thieu-hold-joint", _del_exercise_field("plank", "hold_joint"), f"{PLANK}.hold_joint"),
    ("hold-joint-2-khop", _set_exercise("plank", "hold_joint", ["shoulder", "hip"]), f"{PLANK}.hold_joint"),
    ("hold-joint-khop-la", _set_exercise("plank", "hold_joint", ["shoulder", "head", "ankle"]), f"{PLANK}.hold_joint"),
    ("mode-la", _set_exercise("plank", "mode", "static"), f"{PLANK}.mode"),
    ("mode-null", _set_exercise("plank", "mode", None), f"{PLANK}.mode"),
    ("reps-thieu-rep", _del_exercise_field("push-up", "rep"), f"{PUSHUP}.rep"),
]


@pytest.mark.tc("APRV-04")
@pytest.mark.parametrize(
    ("build", "expected_path"),
    [case[1:] for case in ISOMETRIC_INVALID_CASES],
    ids=[case[0] for case in ISOMETRIC_INVALID_CASES],
)
def test_validate_pose_rules_isometric_invalid_raises_error_at_path(build: Mutation, expected_path: str) -> None:
    error = _capture_v2_error(build)

    assert isinstance(error, PoseRulesError)
    assert error.path == expected_path


# --- Helper pose cho APRV-05..08 --------------------------------------------------------------------------------


def _make_pose(points: Mapping[tuple[str, str], tuple[float, float, float]]) -> np.ndarray:
    """Dựng mảng COCO-17 `(17, 3)` toàn 0 rồi điền `(x, y, conf)` cho các cặp `(joint, side)` cần test."""
    pose = np.zeros((17, 3), dtype=np.float64)
    for (joint, side), coords in points.items():
        pose[COCO_KEYPOINT_INDEX[joint][side]] = coords
    return pose


# --- APRV-05 & APRV-06: measure_segment_tilt --------------------------------------------------------------------


@pytest.mark.tc("APRV-05")
@pytest.mark.parametrize(
    ("end_xy", "axis", "expected_deg"),
    [
        ((0.0, 100.0), "vertical", 0.0),
        ((100.0, 100.0), "vertical", 45.0),
        ((100.0, 0.0), "vertical", 90.0),
        ((0.0, 100.0), "horizontal", 90.0),
        ((100.0, 100.0), "horizontal", 45.0),
        ((100.0, 0.0), "horizontal", 0.0),
    ],
    ids=[
        "vertical-thang-dung",
        "vertical-nghieng-45",
        "vertical-nam-ngang",
        "horizontal-thang-dung",
        "horizontal-nghieng-45",
        "horizontal-nam-ngang",
    ],
)
def test_measure_segment_tilt_known_segments_returns_exact_degrees(
    end_xy: tuple[float, float], axis: str, expected_deg: float
) -> None:
    pose = _make_pose({
        ("shoulder", "left"): (0.0, 0.0, 0.9),
        ("hip", "left"): (end_xy[0], end_xy[1], 0.9),
    })

    result = measure_segment_tilt(pose, ("shoulder", "hip"), axis, 0.5)

    assert result == JointMeasure("left", expected_deg)


@pytest.mark.tc("APRV-05")
def test_measure_segment_tilt_right_side_higher_confidence_selects_right() -> None:
    pose = _make_pose({
        ("shoulder", "left"): (0.0, 0.0, 0.6),
        ("hip", "left"): (0.0, 100.0, 0.6),
        ("shoulder", "right"): (0.0, 0.0, 0.9),
        ("hip", "right"): (100.0, 0.0, 0.9),
    })

    assert measure_segment_tilt(pose, ("shoulder", "hip"), "vertical", 0.5) == JointMeasure("right", 90.0)


@pytest.mark.tc("APRV-05")
def test_measure_segment_tilt_invalid_axis_raises_value_error() -> None:
    pose = _make_pose({
        ("shoulder", "left"): (0.0, 0.0, 0.9),
        ("hip", "left"): (0.0, 100.0, 0.9),
    })

    with pytest.raises(ValueError, match="axis"):
        measure_segment_tilt(pose, ("shoulder", "hip"), "diagonal", 0.5)
    with pytest.raises(ValueError, match="axis"):
        measure_segment_tilt(None, ("shoulder", "hip"), "diagonal", 0.5)


SEGMENT_TILT_NONE_CASES: list[tuple[str, Callable[[], np.ndarray | None]]] = [
    (
        "start-duoi-nguong",
        lambda: _make_pose({("shoulder", "left"): (0.0, 0.0, 0.49), ("hip", "left"): (0.0, 100.0, 0.9)}),
    ),
    (
        "end-duoi-nguong",
        lambda: _make_pose({("shoulder", "left"): (0.0, 0.0, 0.9), ("hip", "left"): (0.0, 100.0, 0.49)}),
    ),
    (
        "hai-diem-trung-nhau",
        lambda: _make_pose({("shoulder", "left"): (50.0, 50.0, 0.9), ("hip", "left"): (50.0, 50.0, 0.9)}),
    ),
    (
        "toa-do-nan",
        lambda: _make_pose({("shoulder", "left"): (math.nan, 0.0, 0.9), ("hip", "left"): (0.0, 100.0, 0.9)}),
    ),
    (
        "toa-do-inf",
        lambda: _make_pose({("shoulder", "left"): (0.0, 0.0, 0.9), ("hip", "left"): (0.0, math.inf, 0.9)}),
    ),
    ("pose-none", lambda: None),
    ("sai-shape", lambda: np.full((10, 3), 0.9)),
]


@pytest.mark.tc("APRV-06")
@pytest.mark.parametrize(
    "build_pose",
    [case[1] for case in SEGMENT_TILT_NONE_CASES],
    ids=[case[0] for case in SEGMENT_TILT_NONE_CASES],
)
def test_measure_segment_tilt_invalid_or_low_visibility_returns_none(
    build_pose: Callable[[], np.ndarray | None],
) -> None:
    assert measure_segment_tilt(build_pose(), ("shoulder", "hip"), "vertical", 0.5) is None


# --- APRV-07: measure_x_alignment -------------------------------------------------------------------------------


@pytest.mark.tc("APRV-07")
@pytest.mark.parametrize(
    ("wrist_x", "expected_ratio"),
    [
        (160.0, 0.6),
        (90.0, 0.1),
        (112.5, 0.13),
    ],
    ids=["lech-60px", "lech-10px", "lam-tron-half-up"],
)
def test_measure_x_alignment_known_offsets_returns_normalized_ratio(wrist_x: float, expected_ratio: float) -> None:
    pose = _make_pose({
        ("wrist", "left"): (wrist_x, 0.0, 0.9),
        ("shoulder", "left"): (100.0, 0.0, 0.9),
        ("hip", "left"): (100.0, 100.0, 0.9),
    })

    result = measure_x_alignment(pose, ("wrist", "shoulder"), 0.5)

    assert result == JointMeasure("left", expected_ratio)


@pytest.mark.tc("APRV-07")
def test_measure_x_alignment_right_side_higher_confidence_uses_right_torso() -> None:
    pose = _make_pose({
        ("wrist", "left"): (160.0, 0.0, 0.6),
        ("shoulder", "left"): (100.0, 0.0, 0.6),
        ("hip", "left"): (100.0, 100.0, 0.6),
        ("wrist", "right"): (150.0, 0.0, 0.9),
        ("shoulder", "right"): (100.0, 0.0, 0.9),
        ("hip", "right"): (100.0, 200.0, 0.9),
    })

    assert measure_x_alignment(pose, ("wrist", "shoulder"), 0.5) == JointMeasure("right", 0.25)


X_ALIGNMENT_NONE_CASES: list[tuple[str, Callable[[], np.ndarray | None]]] = [
    (
        "thieu-vai",
        lambda: _make_pose({
            ("wrist", "left"): (160.0, 0.0, 0.9),
            ("shoulder", "left"): (100.0, 0.0, 0.49),
            ("hip", "left"): (100.0, 100.0, 0.9),
        }),
    ),
    (
        "thieu-hong",
        lambda: _make_pose({
            ("wrist", "left"): (160.0, 0.0, 0.9),
            ("shoulder", "left"): (100.0, 0.0, 0.9),
            ("hip", "left"): (100.0, 100.0, 0.49),
        }),
    ),
    (
        "thieu-co-tay",
        lambda: _make_pose({
            ("wrist", "left"): (160.0, 0.0, 0.49),
            ("shoulder", "left"): (100.0, 0.0, 0.9),
            ("hip", "left"): (100.0, 100.0, 0.9),
        }),
    ),
    (
        "torso-len-bang-0",
        lambda: _make_pose({
            ("wrist", "left"): (160.0, 0.0, 0.9),
            ("shoulder", "left"): (100.0, 50.0, 0.9),
            ("hip", "left"): (100.0, 50.0, 0.9),
        }),
    ),
    (
        "toa-do-nan",
        lambda: _make_pose({
            ("wrist", "left"): (math.nan, 0.0, 0.9),
            ("shoulder", "left"): (100.0, 0.0, 0.9),
            ("hip", "left"): (100.0, 100.0, 0.9),
        }),
    ),
    ("pose-none", lambda: None),
    ("sai-shape", lambda: np.full((10, 3), 0.9)),
]


@pytest.mark.tc("APRV-07")
@pytest.mark.parametrize(
    "build_pose",
    [case[1] for case in X_ALIGNMENT_NONE_CASES],
    ids=[case[0] for case in X_ALIGNMENT_NONE_CASES],
)
def test_measure_x_alignment_missing_joints_or_zero_torso_returns_none(
    build_pose: Callable[[], np.ndarray | None],
) -> None:
    assert measure_x_alignment(build_pose(), ("wrist", "shoulder"), 0.5) is None


# --- APRV-08: measure_knee_valgus -------------------------------------------------------------------------------


def _valgus_pose(
    left_knee_x: float = 25.0,
    right_knee_x: float = 75.0,
    left_hip_x: float = 0.0,
    right_hip_x: float = 100.0,
) -> np.ndarray:
    return _make_pose({
        ("knee", "left"): (left_knee_x, 200.0, 0.9),
        ("knee", "right"): (right_knee_x, 200.0, 0.9),
        ("hip", "left"): (left_hip_x, 100.0, 0.9),
        ("hip", "right"): (right_hip_x, 100.0, 0.9),
    })


@pytest.mark.tc("APRV-08")
@pytest.mark.parametrize(
    ("left_knee_x", "right_knee_x", "expected_ratio"),
    [
        (25.0, 75.0, 0.5),
        (-5.0, 105.0, 1.1),
        (50.0, 62.5, 0.13),
    ],
    ids=["chum-goi-0.5", "rong-goi-1.1", "lam-tron-half-up"],
)
def test_measure_knee_valgus_known_widths_returns_left_ratio(
    left_knee_x: float, right_knee_x: float, expected_ratio: float
) -> None:
    pose = _valgus_pose(left_knee_x=left_knee_x, right_knee_x=right_knee_x)

    assert measure_knee_valgus(pose, 0.5) == JointMeasure("left", expected_ratio)


@pytest.mark.tc("APRV-08")
@pytest.mark.parametrize(
    ("joint", "side"),
    [
        ("knee", "left"),
        ("knee", "right"),
        ("hip", "left"),
        ("hip", "right"),
    ],
    ids=["goi-trai-mo", "goi-phai-mo", "hong-trai-mo", "hong-phai-mo"],
)
def test_measure_knee_valgus_single_joint_below_visibility_returns_none(joint: str, side: str) -> None:
    pose = _valgus_pose()
    pose[COCO_KEYPOINT_INDEX[joint][side], 2] = 0.49

    assert measure_knee_valgus(pose, 0.5) is None


def _valgus_pose_with_nan() -> np.ndarray:
    pose = _valgus_pose()
    pose[COCO_KEYPOINT_INDEX["knee"]["left"], 0] = math.nan
    return pose


KNEE_VALGUS_NONE_CASES: list[tuple[str, Callable[[], np.ndarray | None]]] = [
    ("hip-width-bang-0", lambda: _valgus_pose(left_hip_x=50.0, right_hip_x=50.0)),
    ("toa-do-nan", _valgus_pose_with_nan),
    ("pose-none", lambda: None),
    ("sai-shape", lambda: np.full((10, 3), 0.9)),
]


@pytest.mark.tc("APRV-08")
@pytest.mark.parametrize(
    "build_pose",
    [case[1] for case in KNEE_VALGUS_NONE_CASES],
    ids=[case[0] for case in KNEE_VALGUS_NONE_CASES],
)
def test_measure_knee_valgus_zero_hip_width_or_invalid_pose_returns_none(
    build_pose: Callable[[], np.ndarray | None],
) -> None:
    assert measure_knee_valgus(build_pose(), 0.5) is None


# --- APRV-09: evaluate_checks & check_pose đủ 4 kiểu check ------------------------------------------------------


ALL_FOUR_CHECKS: tuple[FormCheck, ...] = (
    FormCheck(
        mistake_code="TEST_JOINT_ANGLE",
        joint=("shoulder", "elbow", "wrist"),
        min_deg=100.0,
        max_deg=None,
        phases=("bottom",),
        severity="info",
    ),
    FormCheck(
        mistake_code="TEST_SEGMENT_TILT",
        joint=("shoulder", "hip", "hip"),
        min_deg=None,
        max_deg=30.0,
        phases=("bottom",),
        severity="warning",
        check_type="segment_tilt",
        segment=("shoulder", "hip"),
        axis="vertical",
    ),
    FormCheck(
        mistake_code="TEST_X_ALIGNMENT",
        joint=("wrist", "shoulder", "shoulder"),
        min_deg=None,
        max_deg=None,
        phases=("bottom",),
        severity="warning",
        check_type="x_alignment",
        points=("wrist", "shoulder"),
        max_ratio=0.3,
    ),
    FormCheck(
        mistake_code="TEST_KNEE_VALGUS",
        joint=("hip", "knee", "knee"),
        min_deg=None,
        max_deg=None,
        phases=("bottom",),
        severity="critical",
        check_type="knee_valgus",
        min_ratio=0.7,
    ),
)

ALL_FOUR_RULE = ExerciseRule(
    source="dữ liệu test v2",
    view="front",
    rep=RepRule(("hip", "knee", "ankle"), "extended", "eccentric", 160, 90, 120, None),
    checks=ALL_FOUR_CHECKS,
)


def _all_four_pose(conf: float = 0.9) -> np.ndarray:
    """Pose thỏa cả 4 phép đo: khuỷu trái 90°, thân nghiêng dọc 36.87° (torso 100px), cổ tay lệch 0.5, valgus 0.5."""
    return _make_pose({
        ("shoulder", "left"): (100.0, 0.0, conf),
        ("elbow", "left"): (100.0, 100.0, conf),
        ("wrist", "left"): (150.0, 100.0, conf),
        ("hip", "left"): (160.0, 80.0, conf),
        ("hip", "right"): (260.0, 80.0, conf),
        ("knee", "left"): (185.0, 200.0, conf),
        ("knee", "right"): (235.0, 200.0, conf),
    })


EXPECTED_ALL_FOUR_VIOLATIONS = [
    PoseViolation("TEST_JOINT_ANGLE", "info", ("shoulder", "elbow", "wrist"), "left", 90.0),
    PoseViolation("TEST_SEGMENT_TILT", "warning", ("shoulder", "hip", "hip"), "left", 36.87),
    PoseViolation("TEST_X_ALIGNMENT", "warning", ("wrist", "shoulder", "shoulder"), "left", 0.5),
    PoseViolation("TEST_KNEE_VALGUS", "critical", ("hip", "knee", "knee"), "left", 0.5),
]


@pytest.mark.tc("APRV-09")
def test_check_pose_all_four_types_in_phase_returns_all_violations_in_order() -> None:
    result = check_pose(ALL_FOUR_RULE, _all_four_pose(), "bottom", 0.5)

    assert result == EXPECTED_ALL_FOUR_VIOLATIONS


@pytest.mark.tc("APRV-09")
def test_evaluate_checks_all_four_types_with_pose_frame_returns_all_violations_in_order() -> None:
    pose = _all_four_pose()
    result = evaluate_checks(
        ALL_FOUR_CHECKS,
        "bottom",
        lambda joint: measure_joint(pose, joint, 0.5),
        PoseFrame(pose, 0.5),
    )

    assert result == EXPECTED_ALL_FOUR_VIOLATIONS


BOUNDARY_CHECKS: tuple[FormCheck, ...] = (
    FormCheck("JA_MIN", ("shoulder", "elbow", "wrist"), 90.0, None, ("bottom",), "info"),
    FormCheck("JA_MAX", ("shoulder", "elbow", "wrist"), None, 90.0, ("bottom",), "info"),
    FormCheck(
        "TILT_MIN",
        ("shoulder", "hip", "hip"),
        36.87,
        None,
        ("bottom",),
        "warning",
        check_type="segment_tilt",
        segment=("shoulder", "hip"),
        axis="vertical",
    ),
    FormCheck(
        "TILT_MAX",
        ("shoulder", "hip", "hip"),
        None,
        36.87,
        ("bottom",),
        "warning",
        check_type="segment_tilt",
        segment=("shoulder", "hip"),
        axis="vertical",
    ),
    FormCheck(
        "ALIGN_MAX",
        ("wrist", "shoulder", "shoulder"),
        None,
        None,
        ("bottom",),
        "warning",
        check_type="x_alignment",
        points=("wrist", "shoulder"),
        max_ratio=0.5,
    ),
    FormCheck(
        "VALGUS_MIN",
        ("hip", "knee", "knee"),
        None,
        None,
        ("bottom",),
        "critical",
        check_type="knee_valgus",
        min_ratio=0.5,
    ),
)


@pytest.mark.tc("APRV-09")
def test_evaluate_checks_exact_threshold_boundaries_returns_empty() -> None:
    rule = ExerciseRule(source="test", view="front", rep=ALL_FOUR_RULE.rep, checks=BOUNDARY_CHECKS)

    assert check_pose(rule, _all_four_pose(), "bottom", 0.5) == []


@pytest.mark.tc("APRV-09")
def test_check_pose_segment_tilt_below_min_deg_reports_violation() -> None:
    tilt_min_check = FormCheck(
        mistake_code="TEST_TILT_TOO_VERTICAL",
        joint=("shoulder", "hip", "hip"),
        min_deg=45.0,
        max_deg=None,
        phases=("bottom",),
        severity="warning",
        check_type="segment_tilt",
        segment=("shoulder", "hip"),
        axis="vertical",
    )
    rule = ExerciseRule(source="test", view="side", rep=ALL_FOUR_RULE.rep, checks=(tilt_min_check,))

    result = check_pose(rule, _all_four_pose(), "bottom", 0.5)

    assert result == [PoseViolation("TEST_TILT_TOO_VERTICAL", "warning", ("shoulder", "hip", "hip"), "left", 36.87)]


@pytest.mark.tc("APRV-09")
@pytest.mark.parametrize("phase", ["top", "eccentric", None], ids=["ngoai-pha-top", "ngoai-pha-ecc", "phase-none"])
def test_check_pose_outside_phases_or_none_returns_empty(phase: str | None) -> None:
    assert check_pose(ALL_FOUR_RULE, _all_four_pose(), phase, 0.5) == []


@pytest.mark.tc("APRV-09")
def test_evaluate_checks_without_frame_evaluates_joint_angle_and_skips_v2() -> None:
    pose = _all_four_pose()

    result = evaluate_checks(ALL_FOUR_CHECKS, "bottom", lambda joint: measure_joint(pose, joint, 0.5))

    assert result == [PoseViolation("TEST_JOINT_ANGLE", "info", ("shoulder", "elbow", "wrist"), "left", 90.0)]


@pytest.mark.tc("APRV-09")
def test_check_pose_low_visibility_returns_empty() -> None:
    assert check_pose(ALL_FOUR_RULE, _all_four_pose(conf=0.49), "bottom", 0.5) == []


@pytest.mark.tc("APRV-09")
def test_evaluate_checks_unknown_check_type_raises_value_error() -> None:
    unknown_check = FormCheck(
        mistake_code="UNKNOWN_CODE",
        joint=("shoulder", "hip", "knee"),
        min_deg=10.0,
        max_deg=None,
        phases=("bottom",),
        severity="info",
        check_type="unsupported_type",
    )
    pose = _all_four_pose()

    with pytest.raises(ValueError, match="check_type"):
        evaluate_checks((unknown_check,), "bottom", lambda _: None, PoseFrame(pose, 0.5))
    with pytest.raises(ValueError, match="check_type"):
        evaluate_checks((unknown_check,), "bottom", lambda _: None)


@pytest.mark.tc("APRV-09")
def test_pose_analyzer_with_stabilizer_evaluates_and_debounces_v2_checks() -> None:
    ohp_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["overhead-press"]
    stabilizer = PoseStabilizer(fps=10.0, config=StabilizerConfig(min_violation_ms=150))
    analyzer = PoseAnalyzer(ohp_rule, 0.5, fps=10.0, stabilizer=stabilizer)
    # Khung 0 ở tư thế gập (bottom); khung 1..3 ở pha top với cổ tay lệch ngang 0.8 > max_ratio (0.3).
    flexed_pose = _make_pose({
        ("shoulder", "left"): (100.0, 100.0, 0.9),
        ("elbow", "left"): (100.0, 200.0, 0.9),
        ("wrist", "left"): (100.0, 100.0, 0.9),
        ("hip", "left"): (100.0, 200.0, 0.9),
    })
    top_forward_pose = _make_pose({
        ("shoulder", "left"): (100.0, 100.0, 0.9),
        ("elbow", "left"): (140.0, 50.0, 0.9),
        ("wrist", "left"): (180.0, 0.0, 0.9),
        ("hip", "left"): (100.0, 200.0, 0.9),
    })

    marks = [analyzer.add_frame(frame) for frame in (flexed_pose, top_forward_pose, top_forward_pose, top_forward_pose)]
    summary = analyzer.finish()

    # Frame 1 (vi phạm lần 1) bị debounce; frame 2 & 3 (liên tiếp >= 2 frame) tô đỏ cạnh vi phạm.
    assert not any(segment.is_violation for segment in marks[1].segments)
    assert any(segment.is_violation for segment in marks[2].segments)
    assert any(segment.is_violation for segment in marks[3].segments)
    assert summary.correct_form_pct is not None and summary.correct_form_pct < 100.0


# --- APRV-13: skeleton_segments với vi phạm v2 ------------------------------------------------------------------


def _full_body_pose(overrides: Mapping[tuple[str, str], tuple[float, float, float]] | None = None) -> np.ndarray:
    """Pose đủ 17 điểm rõ (conf 0.6) để mọi cạnh COCO-17 đều xuất hiện, rồi ghi đè các điểm cần thiết."""
    pose = np.zeros((17, 3), dtype=np.float64)
    for index in range(17):
        pose[index] = [20.0 + 15.0 * index, 30.0 + 10.0 * index, 0.6]
    if overrides is not None:
        for (joint, side), coords in overrides.items():
            pose[COCO_KEYPOINT_INDEX[joint][side]] = coords
    return pose


def _flagged_edges(pose: np.ndarray, violations: list[PoseViolation]) -> list[tuple[int, int]]:
    segments = skeleton_segments(pose, 0.5, violations)
    assert len(segments) == len(COCO_SKELETON_EDGES)
    return [edge for edge, segment in zip(COCO_SKELETON_EDGES, segments, strict=True) if segment.is_violation]


@pytest.mark.tc("APRV-13")
def test_skeleton_segments_segment_tilt_adjacent_pair_flags_torso_edge() -> None:
    check = FormCheck(
        mistake_code="TILT_TORSO",
        joint=("shoulder", "hip", "hip"),
        min_deg=None,
        max_deg=20.0,
        phases=("hold",),
        severity="warning",
        check_type="segment_tilt",
        segment=("shoulder", "hip"),
        axis="vertical",
    )
    rule = ExerciseRule(source="test", view="side", rep=None, checks=(check,), mode="isometric", hold_joint=("shoulder", "hip", "ankle"))
    pose = _full_body_pose({
        ("shoulder", "left"): (100.0, 0.0, 0.95),
        ("hip", "left"): (200.0, 100.0, 0.95),
    })

    violations = check_pose(rule, pose, "hold", 0.5)

    assert len(violations) == 1
    assert _flagged_edges(pose, violations) == [(5, 11)]


@pytest.mark.tc("APRV-13")
def test_skeleton_segments_segment_tilt_non_adjacent_pair_flags_full_chain() -> None:
    check = FormCheck(
        mistake_code="TILT_BODY",
        joint=("shoulder", "ankle", "ankle"),
        min_deg=None,
        max_deg=20.0,
        phases=("hold",),
        severity="warning",
        check_type="segment_tilt",
        segment=("shoulder", "ankle"),
        axis="vertical",
    )
    rule = ExerciseRule(source="test", view="side", rep=None, checks=(check,), mode="isometric", hold_joint=("shoulder", "hip", "ankle"))
    pose = _full_body_pose({
        ("shoulder", "right"): (100.0, 0.0, 0.95),
        ("ankle", "right"): (200.0, 100.0, 0.95),
    })

    violations = check_pose(rule, pose, "hold", 0.5)

    assert len(violations) == 1
    assert violations[0].side == "right"
    assert _flagged_edges(pose, violations) == [(6, 12), (12, 14), (14, 16)]


@pytest.mark.tc("APRV-13")
def test_skeleton_segments_x_alignment_flags_arm_chain() -> None:
    ohp_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["overhead-press"]
    pose = _full_body_pose({
        ("wrist", "left"): (160.0, 0.0, 0.95),
        ("shoulder", "left"): (100.0, 0.0, 0.95),
        ("hip", "left"): (100.0, 100.0, 0.95),
    })

    violations = check_pose(ohp_rule, pose, "top", 0.5)

    assert len(violations) == 1
    assert _flagged_edges(pose, violations) == [(5, 7), (7, 9)]


@pytest.mark.tc("APRV-13")
def test_skeleton_segments_knee_valgus_flags_left_thigh_edge() -> None:
    squat_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["goblet-squat"]
    pose = _full_body_pose({
        ("hip", "left"): (100.0, 100.0, 0.95),
        ("hip", "right"): (200.0, 100.0, 0.95),
        ("knee", "left"): (125.0, 200.0, 0.95),
        ("knee", "right"): (175.0, 200.0, 0.95),
    })

    violations = check_pose(squat_rule, pose, "bottom", 0.5)

    assert len(violations) == 1
    assert violations[0].side == "left"
    assert _flagged_edges(pose, violations) == [(11, 13)]


@pytest.mark.tc("APRV-13")
def test_skeleton_segments_multiple_v2_violations_flags_union_of_edges() -> None:
    pose = _full_body_pose()
    violations = [
        PoseViolation("OHP_BAR_FORWARD", "warning", ("wrist", "shoulder", "shoulder"), "left", 0.6),
        PoseViolation("SQUAT_KNEE_VALGUS", "critical", ("hip", "knee", "knee"), "left", 0.5),
        PoseViolation("TILT_BODY", "warning", ("shoulder", "ankle", "ankle"), "right", 45.0),
    ]

    assert _flagged_edges(pose, violations) == [(5, 7), (7, 9), (6, 12), (11, 13), (12, 14), (14, 16)]


@pytest.mark.tc("APRV-13")
def test_skeleton_segments_missing_points_or_unknown_violation_does_not_crash() -> None:
    pose_missing_elbow = _full_body_pose({("elbow", "left"): (100.0, 100.0, 0.2)})
    alignment_violation = PoseViolation("OHP_BAR_FORWARD", "warning", ("wrist", "shoulder", "shoulder"), "left", 0.6)
    unknown_violations = [
        PoseViolation("BAD_SIDE", "info", ("shoulder", "hip", "hip"), "both", 10.0),
        PoseViolation("BAD_JOINT", "info", ("head", "neck", "nose"), "left", 10.0),
    ]

    segments_missing = skeleton_segments(pose_missing_elbow, 0.5, [alignment_violation])
    segments_unknown = skeleton_segments(_full_body_pose(), 0.5, unknown_violations)

    assert len(segments_missing) == 10
    assert not any(segment.is_violation for segment in segments_missing)
    assert len(segments_unknown) == 12
    assert not any(segment.is_violation for segment in segments_unknown)
    assert skeleton_segments(None, 0.5, [alignment_violation]) == []


# --- APRV-10: PoseAnalyzer mode isometric & build_isometric_feedback --------------------------------------------


def _plank_pose(hip_y: float = 100.0, conf: float = 0.9) -> np.ndarray:
    """Pose Plank nhìn ngang: `hip_y=100` thẳng 180°, `125` võng hông 151.93° (nghiêng 14.04°), `160` võng sâu."""
    knee_y = (hip_y + 100.0) / 2.0
    return _make_pose({
        ("shoulder", "left"): (100.0, 100.0, conf),
        ("hip", "left"): (200.0, hip_y, conf),
        ("knee", "left"): (250.0, knee_y, conf),
        ("ankle", "left"): (300.0, 100.0, conf),
    })


def _run_analyzer(
    rule: ExerciseRule,
    frames: list[np.ndarray | None],
    fps: float = 10.0,
    stabilizer: PoseStabilizer | None = None,
) -> tuple[list[FrameMark], AnalysisSummary]:
    analyzer = PoseAnalyzer(rule, 0.5, fps=fps, stabilizer=stabilizer)
    marks = [analyzer.add_frame(frame) for frame in frames]
    return marks, analyzer.finish()


def _flagged_frame_indices(marks: list[FrameMark]) -> list[int]:
    return [index for index, mark in enumerate(marks) if any(segment.is_violation for segment in mark.segments)]


def _rep_counts(marks: list[FrameMark]) -> list[int]:
    return [mark.rep_count for mark in marks]


@pytest.mark.tc("APRV-10")
def test_pose_analyzer_isometric_plank_24_good_6_sag_returns_80_pct_and_feedback() -> None:
    plank_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]
    frames: list[np.ndarray | None] = [_plank_pose(100.0)] * 24 + [_plank_pose(125.0)] * 6

    marks, summary = _run_analyzer(plank_rule, frames, fps=10.0)

    assert summary.rep_events == []
    assert summary.measured_frames == 30
    assert summary.correct_form_pct == 80.0
    assert summary.overall_score == 80.0
    assert summary.feedback_summary == "Giữ tư thế trong 3,0 giây. Lỗi tư thế: PLANK_HIP_SAG (6 khung hình)."
    assert _rep_counts(marks) == [0] * 30
    assert _flagged_frame_indices(marks) == list(range(24, 30))


@pytest.mark.tc("APRV-10")
def test_pose_analyzer_isometric_plank_all_straight_returns_100_pct_and_stable_message() -> None:
    plank_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]
    frames: list[np.ndarray | None] = [_plank_pose(100.0)] * 30

    marks, summary = _run_analyzer(plank_rule, frames, fps=10.0)

    assert summary.rep_events == []
    assert summary.measured_frames == 30
    assert summary.correct_form_pct == 100.0
    assert summary.overall_score == 100.0
    assert summary.feedback_summary == "Giữ tư thế trong 3,0 giây. Tư thế ổn định."
    assert _rep_counts(marks) == [0] * 30
    assert _flagged_frame_indices(marks) == []


@pytest.mark.tc("APRV-10")
def test_pose_analyzer_isometric_skips_none_or_low_visibility_hold_joint() -> None:
    plank_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]
    low_vis_pose = _plank_pose(100.0, conf=0.9)
    low_vis_pose[COCO_KEYPOINT_INDEX["ankle"]["left"], 2] = 0.2
    frames: list[np.ndarray | None] = [None, _plank_pose(100.0), low_vis_pose, _plank_pose(125.0), None]

    marks, summary = _run_analyzer(plank_rule, frames, fps=10.0)

    assert marks[0].segments == []
    assert marks[4].segments == []
    assert _rep_counts(marks) == [0] * 5
    assert _flagged_frame_indices(marks) == [3]
    assert summary.rep_events == []
    assert summary.measured_frames == 2
    assert summary.correct_form_pct == 50.0
    assert summary.overall_score == 50.0
    assert summary.feedback_summary == "Giữ tư thế trong 0,2 giây. Lỗi tư thế: PLANK_HIP_SAG (1 khung hình)."


@pytest.mark.tc("APRV-10")
def test_pose_analyzer_isometric_all_none_frames_returns_none_scores_and_no_hold_message() -> None:
    plank_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]

    marks, summary = _run_analyzer(plank_rule, [None] * 5, fps=10.0)

    assert [(mark.segments, mark.rep_count) for mark in marks] == [([], 0)] * 5
    assert summary.rep_events == []
    assert summary.measured_frames == 0
    assert summary.correct_form_pct is None
    assert summary.overall_score is None
    assert summary.feedback_summary == NO_HOLD_MESSAGE


@pytest.mark.tc("APRV-10")
def test_build_isometric_feedback_formats_stable_mistakes_zero_and_truncates_500() -> None:
    assert build_isometric_feedback(0, {"PLANK_HIP_SAG": 3}) == NO_HOLD_MESSAGE
    assert build_isometric_feedback(-100, {}) == NO_HOLD_MESSAGE
    assert build_isometric_feedback(12500, {}) == "Giữ tư thế trong 12,5 giây. Tư thế ổn định."
    assert (
        build_isometric_feedback(12500, {"B_CODE": 4, "A_CODE": 4, "C_CODE": 10})
        == "Giữ tư thế trong 12,5 giây. Lỗi tư thế: C_CODE (10 khung hình), A_CODE (4 khung hình), B_CODE (4 khung hình)."
    )

    long_mistakes = {f"CODE_{index:03d}_" + "X" * 30: index + 1 for index in range(30)}
    truncated = build_isometric_feedback(12500, long_mistakes)
    assert len(truncated) == MAX_ISOMETRIC_FEEDBACK_LENGTH
    assert truncated.startswith("Giữ tư thế trong 12,5 giây. Lỗi tư thế:")


@pytest.mark.tc("APRV-10")
@pytest.mark.parametrize(
    ("invalid_rule", "expected_match"),
    [
        (ExerciseRule("test", "side", rep=None, checks=(), mode="isometric", hold_joint=None), "hold_joint"),
        (ExerciseRule("test", "side", rep=None, checks=(), mode="reps", hold_joint=None), "rep"),
        (ExerciseRule("test", "side", rep=None, checks=(), mode="unknown", hold_joint=("shoulder", "hip", "ankle")), "mode"),
    ],
    ids=["isometric-thieu-hold-joint", "reps-thieu-rep", "mode-la"],
)
def test_pose_analyzer_invalid_mode_configuration_raises_value_error(
    invalid_rule: ExerciseRule, expected_match: str
) -> None:
    with pytest.raises(ValueError, match=expected_match):
        PoseAnalyzer(invalid_rule, 0.5, fps=10.0)


# --- APRV-11: PoseAnalyzer mode isometric + PoseStabilizer ------------------------------------------------------


@pytest.mark.tc("APRV-11")
def test_pose_analyzer_isometric_with_stabilizer_debounces_single_sag_frame() -> None:
    plank_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]
    # 30 khung chuẩn + 1 khung võng sâu (kích cả PLANK_HIP_SAG & PLANK_TORSO_TILT) + 30 khung chuẩn.
    frames: list[np.ndarray | None] = [_plank_pose(100.0)] * 30 + [_plank_pose(160.0)] + [_plank_pose(100.0)] * 30

    marks, summary = _run_analyzer(plank_rule, frames, fps=30.0, stabilizer=PoseStabilizer(fps=30.0))

    assert summary.rep_events == []
    assert summary.measured_frames == 61
    assert summary.correct_form_pct == 100.0
    assert summary.overall_score == 100.0
    assert summary.feedback_summary == "Giữ tư thế trong 2,0 giây. Tư thế ổn định."
    assert _rep_counts(marks) == [0] * 61
    assert _flagged_frame_indices(marks) == []


@pytest.mark.tc("APRV-11")
def test_pose_analyzer_isometric_with_stabilizer_keeps_sustained_six_frame_sag() -> None:
    plank_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["plank"]
    # 6 khung võng sâu liên tiếp (>= min_violation_frames = 4 ở 30fps) phải bị ghi nhận PLANK_HIP_SAG.
    frames: list[np.ndarray | None] = [_plank_pose(100.0)] * 10 + [_plank_pose(160.0)] * 6 + [_plank_pose(100.0)] * 10

    marks, summary = _run_analyzer(plank_rule, frames, fps=30.0, stabilizer=PoseStabilizer(fps=30.0))

    assert summary.rep_events == []
    assert summary.measured_frames == 26
    assert summary.correct_form_pct is not None
    assert summary.correct_form_pct < 100.0
    assert summary.overall_score == summary.correct_form_pct
    assert "PLANK_HIP_SAG" in summary.feedback_summary
    assert _flagged_frame_indices(marks) != []


# --- APRV-12: PoseAnalyzer mode reps + v2 checks ----------------------------------------------------------------


def _ohp_pose(elbow_xy: tuple[float, float], wrist_xy: tuple[float, float]) -> np.ndarray:
    """Pose OHP nhìn ngang: vai `(100, 100)`, hông `(100, 200)` (`torso_len = 100`)."""
    return _make_pose({
        ("shoulder", "left"): (100.0, 100.0, 0.9),
        ("elbow", "left"): (elbow_xy[0], elbow_xy[1], 0.9),
        ("wrist", "left"): (wrist_xy[0], wrist_xy[1], 0.9),
        ("hip", "left"): (100.0, 200.0, 0.9),
    })


def _goblet_pose(left_knee_xy: tuple[float, float], right_knee_xy: tuple[float, float], ankle_y: float) -> np.ndarray:
    """Pose Goblet Squat chính diện: hông rộng 100px (`100..200`), gối và cổ chân đối xứng."""
    return _make_pose({
        ("hip", "left"): (100.0, 100.0, 0.9),
        ("hip", "right"): (200.0, 100.0, 0.9),
        ("knee", "left"): (left_knee_xy[0], left_knee_xy[1], 0.9),
        ("knee", "right"): (right_knee_xy[0], right_knee_xy[1], 0.9),
        ("ankle", "left"): (100.0, ankle_y, 0.9),
        ("ankle", "right"): (200.0, ankle_y, 0.9),
    })


def _segment_flags(mark: FrameMark) -> list[bool]:
    return [segment.is_violation for segment in mark.segments]


@pytest.mark.tc("APRV-12")
def test_pose_analyzer_reps_ohp_x_alignment_counts_two_reps_and_flags_bar_forward() -> None:
    ohp_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["overhead-press"]
    flexed = _ohp_pose((150.0, 150.0), (100.0, 150.0))  # 45°, ratio 0.0
    mid_aligned = _ohp_pose((110.0, 100.0), (115.0, 91.34))  # 120°, ratio 0.15
    mid_forward = _ohp_pose((140.0, 100.0), (160.0, 65.36))  # 120°, ratio 0.6 > 0.3
    top_aligned = _ohp_pose((100.0, 50.0), (100.0, 0.0))  # 180°, ratio 0.0
    top_forward = _ohp_pose((130.0, 50.0), (160.0, 0.0))  # 180°, ratio 0.6 > 0.3

    # Khung 2 (pha top) và khung 6 (pha concentric) lệch cổ tay vượt max_ratio=0.3.
    frames: list[np.ndarray | None] = [
        flexed,
        mid_aligned,
        top_forward,
        top_aligned,
        mid_aligned,
        flexed,
        mid_forward,
        top_aligned,
        mid_aligned,
        flexed,
    ]
    marks, summary = _run_analyzer(ohp_rule, frames, fps=10.0)

    assert [rep.is_full_rom for rep in summary.rep_events] == [True, True]
    assert (summary.measured_frames, summary.correct_form_pct, summary.overall_score) == (10, 80.0, 90.0)
    assert "OHP_BAR_FORWARD (2 khung hình)" in summary.feedback_summary
    assert _flagged_frame_indices(marks) == [2, 6]
    # Cạnh tay trái (vai-khuỷu và khuỷu-cổ tay) tô đỏ, cạnh thân (vai-hông) không tô đỏ.
    assert (_segment_flags(marks[2]), _segment_flags(marks[6])) == ([True, True, False], [True, True, False])


@pytest.mark.tc("APRV-12")
def test_pose_analyzer_reps_goblet_squat_knee_valgus_counts_two_reps_and_reports_valgus() -> None:
    squat_rule = validate_pose_rules(copy.deepcopy(V2_FIXTURE)).exercises["goblet-squat"]
    standing = _goblet_pose((100.0, 200.0), (200.0, 200.0), 300.0)  # 180°, ratio 1.0
    mid_clean = _goblet_pose((70.0, 140.0), (230.0, 140.0), 180.0)  # 106.26°, ratio 1.6
    bottom_clean = _goblet_pose((70.0, 120.0), (230.0, 120.0), 140.0)  # 67.38°, ratio 1.6
    bottom_valgus = _goblet_pose((130.0, 120.0), (170.0, 120.0), 140.0)  # 67.38°, ratio 0.4 < 0.7

    frames: list[np.ndarray | None] = [
        standing,
        mid_clean,
        bottom_valgus,
        mid_clean,
        standing,
        mid_clean,
        bottom_clean,
        mid_clean,
        standing,
    ]
    marks, summary = _run_analyzer(squat_rule, frames, fps=10.0)

    assert len(summary.rep_events) == 2
    assert [rep.is_full_rom for rep in summary.rep_events] == [True, True]
    assert summary.correct_form_pct is not None
    assert summary.correct_form_pct < 100.0
    assert "SQUAT_KNEE_VALGUS (1 khung hình)" in summary.feedback_summary
    assert _flagged_frame_indices(marks) == [2]


# --- APRV-14: Tương thích ngược & kiểm tra AST không import nặng ở cấp module -----------------------------------


@pytest.mark.tc("APRV-14")
def test_video_worker_v2_modules_do_not_import_heavy_libs_or_api_at_module_level() -> None:
    worker_dir = Path(app.video_worker.__file__).parent
    source_files = sorted(worker_dir.glob("*.py"))
    expected_modules = {
        "rules_schema.py",
        "rules.py",
        "geometry.py",
        "form_check.py",
        "analyzer.py",
        "feedback.py",
        "skeleton.py",
    }
    assert expected_modules <= {path.name for path in source_files}

    offenders = {path.name: _forbidden_imports(path) for path in source_files}
    assert {name: imports for name, imports in offenders.items() if imports} == {}


@pytest.mark.tc("APRV-14")
def test_backward_compatibility_real_pose_rules_superset_and_v1_analyzer_unchanged() -> None:
    rules = load_pose_rules()
    assert set(SIX_SLUGS) <= set(rules.exercises)

    _, summary = run_seq16()
    assert [rep.to_dict() for rep in summary.rep_events] == [SEQ16_REP_1, SEQ16_REP_2]
    assert summary.correct_form_pct == 85.71
    assert summary.overall_score == 92.86
    assert summary.measured_frames == 14
    assert summary.feedback_summary == (
        "Đếm được 2 rep (2 rep đủ biên độ). Tempo trung bình: hạ 0,2 giây, lên 0,2 giây. "
        "Lỗi tư thế: SQUAT_BACK_ROUNDING (2 khung hình)."
    )

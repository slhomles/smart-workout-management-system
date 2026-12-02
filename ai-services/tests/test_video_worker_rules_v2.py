"""Unit test cho bộ luật tư thế v2 theo spec `docs/features/ai-pose-rules-v2.md` (APRV-01..14).

Số ngưỡng trong fixture chỉ là dữ liệu test giả lập, không phải ngưỡng tập luyện thật.
"""

import copy
import json
import math
from collections.abc import Callable, Mapping
from typing import Any

import numpy as np
import pytest

from app.video_worker.geometry import (
    COCO_KEYPOINT_INDEX,
    JointMeasure,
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
from tests.test_video_worker_rules import VALID_FIXTURE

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

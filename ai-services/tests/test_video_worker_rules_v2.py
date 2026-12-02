"""Unit test cho bộ luật tư thế v2 theo spec `docs/features/ai-pose-rules-v2.md` (APRV-01..14).

Số ngưỡng trong fixture chỉ là dữ liệu test giả lập, không phải ngưỡng tập luyện thật.
"""

import copy
import json
import math
from collections.abc import Callable
from typing import Any

import pytest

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

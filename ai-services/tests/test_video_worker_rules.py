"""Unit test cho bảng luật `app.video_worker.rules` (AVW-01, AVW-02) và hình học `app.video_worker.geometry` (AVW-03).

Quy ước theo spec docs/features/ai-video-worker.md §5: `KP(knee_deg, trunk_deg=170.0, conf=0.9)` là pose COCO-17
giả lập (mảng `(17, 3)`: x, y pixel, độ tin cậy). Số ngưỡng trong fixture chỉ là dữ liệu test, không phải ngưỡng thật.
"""

import copy
import json
import math
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.video_worker.geometry import (
    COCO_KEYPOINT_INDEX,
    JointMeasure,
    angle_deg,
    measure_joint,
    pick_side,
    round_half_up,
)
from app.video_worker.rules import (
    POSE_RULES_PATH,
    ExerciseRule,
    FormCheck,
    PoseRules,
    PoseRulesError,
    RepRule,
    load_pose_rules,
    validate_pose_rules,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
SIX_SLUGS = [
    "barbell-back-squat",
    "barbell-curl",
    "conventional-deadlift",
    "overhead-press",
    "push-up",
    "walking-lunge",
]
LEG = ("hip", "knee", "ankle")
COCO_LEFT = {"shoulder": 5, "hip": 11, "knee": 13, "ankle": 15}
KNEE_XY = (320.0, 300.0)
SEGMENT_PX = 100.0


def KP(knee_deg: float, trunk_deg: float = 170.0, conf: float = 0.9) -> np.ndarray:
    """Pose `(17, 3)` của spec §5: chỉ vai, hông, gối, cổ chân trái có độ tin cậy `conf`, các đoạn dài 100 px."""
    pose = np.zeros((17, 3), dtype=np.float64)
    knee = np.array(KNEE_XY)
    ankle = knee + np.array([0.0, SEGMENT_PX])
    knee_rad = math.radians(knee_deg)
    # Gối→cổ chân hướng thẳng xuống (+y); xoay ngược knee_deg để gối→hông tạo đúng góc knee_deg.
    hip = knee + SEGMENT_PX * np.array([math.sin(knee_rad), math.cos(knee_rad)])
    hip_to_knee = math.atan2(knee[1] - hip[1], knee[0] - hip[0])
    shoulder_rad = hip_to_knee - math.radians(trunk_deg)
    shoulder = hip + SEGMENT_PX * np.array([math.cos(shoulder_rad), math.sin(shoulder_rad)])
    for name, point in (("shoulder", shoulder), ("hip", hip), ("knee", knee), ("ankle", ankle)):
        pose[COCO_LEFT[name]] = [point[0], point[1], conf]
    return pose


# --- AVW-01: file luật thật -------------------------------------------------------------------------------------

REAL_SLUGS = sorted(json.loads(POSE_RULES_PATH.read_text("utf-8"))["exercises"])


@pytest.mark.tc("AVW-01")
def test_load_pose_rules_default_path_includes_six_slugs() -> None:
    rules = load_pose_rules()

    assert isinstance(rules, PoseRules)
    assert rules.version == 1
    assert rules.min_visibility == 0.5
    assert set(SIX_SLUGS) <= set(rules.exercises)
    assert all(isinstance(rule, ExerciseRule) for rule in rules.exercises.values())


@pytest.mark.tc("AVW-01")
def test_pose_rules_path_points_to_shared_constants_file() -> None:
    assert POSE_RULES_PATH == REPO_ROOT / "shared" / "constants" / "pose-rules.json"
    assert POSE_RULES_PATH.is_file()


def _assert_rep_matches(rep: RepRule, raw_rep: dict[str, Any]) -> None:
    assert isinstance(rep.joint, tuple)
    assert rep.joint == tuple(raw_rep["joint"])
    assert rep.start == raw_rep["start"]
    assert rep.first_phase == raw_rep["first_phase"]
    assert rep.extended_deg == raw_rep["extended_deg"]
    assert rep.flexed_deg == raw_rep["flexed_deg"]
    assert rep.partial_deg == raw_rep["partial_deg"]
    assert rep.partial_mistake_code == raw_rep["partial_mistake_code"]


def _assert_joint_angle_check(check: FormCheck, raw_check: dict[str, Any]) -> None:
    assert check.joint == tuple(raw_check["joint"])
    assert check.min_deg == raw_check["min_deg"]
    assert check.max_deg == raw_check["max_deg"]


def _assert_segment_tilt_check(check: FormCheck, raw_check: dict[str, Any]) -> None:
    assert check.segment == tuple(raw_check["segment"])
    assert check.axis == raw_check["axis"]
    assert check.min_deg == raw_check["min_deg"]
    assert check.max_deg == raw_check["max_deg"]


def _assert_x_alignment_check(check: FormCheck, raw_check: dict[str, Any]) -> None:
    assert check.points == tuple(raw_check["points"])
    assert check.max_ratio == raw_check["max_ratio"]


def _assert_knee_valgus_check(check: FormCheck, raw_check: dict[str, Any]) -> None:
    assert check.min_ratio == raw_check["min_ratio"]


_CHECK_TYPE_ASSERTS: dict[str, Callable[[FormCheck, dict[str, Any]], None]] = {
    "joint_angle": _assert_joint_angle_check,
    "segment_tilt": _assert_segment_tilt_check,
    "x_alignment": _assert_x_alignment_check,
    "knee_valgus": _assert_knee_valgus_check,
}


def _assert_check_matches(check: FormCheck, raw_check: dict[str, Any]) -> None:
    check_type = raw_check.get("type", "joint_angle")
    assert isinstance(check.joint, tuple)
    assert isinstance(check.phases, tuple)
    assert check.check_type == check_type
    assert check.mistake_code == raw_check["mistake_code"]
    assert check.phases == tuple(raw_check["phases"])
    assert check.severity == raw_check["severity"]
    _CHECK_TYPE_ASSERTS[check_type](check, raw_check)


def _assert_exercise_mode_matches(rule: ExerciseRule, raw: dict[str, Any]) -> None:
    mode = raw.get("mode", "reps")
    assert rule.mode == mode
    if mode == "isometric":
        assert rule.rep is None
        assert rule.hold_joint == tuple(raw["hold_joint"])
    else:
        assert rule.rep is not None
        assert rule.hold_joint is None
        _assert_rep_matches(rule.rep, raw["rep"])


@pytest.mark.tc("AVW-01")
@pytest.mark.parametrize("slug", REAL_SLUGS)
def test_load_pose_rules_each_slug_matches_raw_json(slug: str) -> None:
    raw = json.loads(POSE_RULES_PATH.read_text("utf-8"))["exercises"][slug]
    rule = load_pose_rules().exercises[slug]

    assert rule.source == raw["source"]
    assert rule.view == raw["view"]
    _assert_exercise_mode_matches(rule, raw)
    assert isinstance(rule.checks, tuple)
    assert len(rule.checks) == len(raw["checks"])
    for check, raw_check in zip(rule.checks, raw["checks"], strict=True):
        _assert_check_matches(check, raw_check)


@pytest.mark.tc("AVW-01")
def test_load_pose_rules_broken_json_raises_pose_rules_error_at_root(tmp_path: Path) -> None:
    broken = tmp_path / "x.json"
    broken.write_text("{khong-json", encoding="utf-8")

    with pytest.raises(PoseRulesError) as caught:
        load_pose_rules(broken)

    assert caught.value.path == ""


@pytest.mark.tc("AVW-01")
def test_load_pose_rules_nan_constant_raises_pose_rules_error_at_root(tmp_path: Path) -> None:
    # JSON chuẩn (và JSON.parse của frontend) không có NaN; `json` của Python mặc định lại nhận.
    nan_file = tmp_path / "nan.json"
    nan_file.write_text('{"version": 1, "min_visibility": 0.5, "exercises": {}, "note": NaN}', encoding="utf-8")

    with pytest.raises(PoseRulesError) as caught:
        load_pose_rules(nan_file)

    assert caught.value.path == ""


@pytest.mark.tc("AVW-01")
def test_load_pose_rules_missing_file_raises_file_not_found(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        load_pose_rules(tmp_path / "khong-co.json")


# --- AVW-02: dữ liệu sai ----------------------------------------------------------------------------------------

VALID_FIXTURE: dict[str, Any] = {
    "version": 1,
    "min_visibility": 0.5,
    "note": "key lạ ở gốc",
    "exercises": {
        "push-up": {
            "source": "dữ liệu test",
            "view": "side",
            "extra": {"key": "lạ"},
            "rep": {
                "joint": ["shoulder", "elbow", "wrist"],
                "start": "extended",
                "first_phase": "eccentric",
                "extended_deg": 160,
                "flexed_deg": 90,
                "partial_deg": 120,
                "partial_mistake_code": "PUSHUP_PARTIAL_ROM",
                "comment": "key lạ trong rep",
            },
            "checks": [
                {
                    "mistake_code": "PUSHUP_HIP_SAG",
                    "joint": ["shoulder", "hip", "ankle"],
                    "min_deg": 160,
                    "max_deg": None,
                    "phases": ["eccentric", "bottom", "concentric", "top"],
                    "severity": "warning",
                    "hint": "key lạ trong check",
                },
            ],
        },
    },
}
EX = "exercises.push-up"
Mutation = Callable[[dict[str, Any]], object]


def _push_up(raw: dict[str, Any]) -> dict[str, Any]:
    exercise: dict[str, Any] = raw["exercises"]["push-up"]
    return exercise


def _set_rep(field: str, value: object) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        _push_up(raw)["rep"][field] = value
        return raw

    return mutate


def _set_check(**fields: object) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        _push_up(raw)["checks"][0].update(fields)
        return raw

    return mutate


def _set_exercise(field: str, value: object) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        _push_up(raw)[field] = value
        return raw

    return mutate


def _set_root(field: str, value: object) -> Mutation:
    def mutate(raw: dict[str, Any]) -> object:
        raw[field] = value
        return raw

    return mutate


def _rename_slug(raw: dict[str, Any]) -> object:
    raw["exercises"] = {"Push Up": _push_up(raw)}
    return raw


# Thứ tự và `path` chép từ spec ai-video-worker §5 AVW-02.
INVALID_CASES: list[tuple[str, Mutation, str]] = [
    ("goc-none", lambda raw: None, ""),
    ("goc-mang", lambda raw: [], ""),
    ("version-2", _set_root("version", 2), "version"),
    ("version-true", _set_root("version", True), "version"),
    ("min-visibility-0", _set_root("min_visibility", 0), "min_visibility"),
    ("min-visibility-true", _set_root("min_visibility", True), "min_visibility"),
    ("slug-push-up-hoa", _rename_slug, "exercises.Push Up"),
    ("source-dau-cach", _set_exercise("source", "  "), f"{EX}.source"),
    ("view-top", _set_exercise("view", "top"), f"{EX}.view"),
    ("rep-joint-hand", _set_rep("joint", ["shoulder", "hand", "wrist"]), f"{EX}.rep.joint"),
    ("rep-joint-dai-2", _set_rep("joint", ["shoulder", "elbow"]), f"{EX}.rep.joint"),
    ("flexed-bang-extended", _set_rep("flexed_deg", 160), f"{EX}.rep.flexed_deg"),
    ("partial-bang-flexed", _set_rep("partial_deg", 90), f"{EX}.rep.partial_deg"),
    ("extended-181", _set_rep("extended_deg", 181), f"{EX}.rep.extended_deg"),
    ("start-middle", _set_rep("start", "middle"), f"{EX}.rep.start"),
    ("first-phase-hold", _set_rep("first_phase", "hold"), f"{EX}.rep.first_phase"),
    ("partial-code-chu-thuong", _set_rep("partial_mistake_code", "pushup_partial"), f"{EX}.rep.partial_mistake_code"),
    ("check-min-max-none", _set_check(min_deg=None, max_deg=None), f"{EX}.checks.0"),
    ("check-min-lon-hon-max", _set_check(min_deg=120, max_deg=90), f"{EX}.checks.0.min_deg"),
    ("check-phases-rong", _set_check(phases=[]), f"{EX}.checks.0.phases"),
    ("check-severity-error", _set_check(severity="error"), f"{EX}.checks.0.severity"),
]

# Ca biên riêng của Python (spec §6 ý 2: bool không phải số) và field thiếu khác `null` như bản TypeScript.
EXTRA_INVALID_CASES: list[tuple[str, Mutation, str]] = [
    ("extended-true", _set_rep("extended_deg", True), f"{EX}.rep.extended_deg"),
    ("check-min-true", _set_check(min_deg=True), f"{EX}.checks.0.min_deg"),
    ("min-visibility-chuoi", _set_root("min_visibility", "0.5"), "min_visibility"),
    ("exercises-mang", _set_root("exercises", []), "exercises"),
    ("checks-khong-phai-mang", _set_exercise("checks", {}), f"{EX}.checks"),
    ("flexed-nan", _set_rep("flexed_deg", math.nan), f"{EX}.rep.flexed_deg"),
]


def _capture_error(build: Mutation) -> PoseRulesError:
    raw = build(copy.deepcopy(VALID_FIXTURE))
    with pytest.raises(PoseRulesError) as caught:
        validate_pose_rules(raw)
    return caught.value


@pytest.mark.tc("AVW-02")
@pytest.mark.parametrize(("build", "expected_path"), [case[1:] for case in INVALID_CASES],
                         ids=[case[0] for case in INVALID_CASES])
def test_validate_pose_rules_invalid_field_raises_error_at_path(build: Mutation, expected_path: str) -> None:
    error = _capture_error(build)

    assert isinstance(error, ValueError)
    assert error.path == expected_path
    assert error.path in str(error)


@pytest.mark.tc("AVW-02")
@pytest.mark.parametrize(("build", "expected_path"), [case[1:] for case in EXTRA_INVALID_CASES],
                         ids=[case[0] for case in EXTRA_INVALID_CASES])
def test_validate_pose_rules_extra_edge_case_raises_error_at_path(build: Mutation, expected_path: str) -> None:
    error = _capture_error(build)

    assert error.path == expected_path
    assert error.path in str(error)


@pytest.mark.tc("AVW-02")
def test_validate_pose_rules_missing_partial_code_differs_from_null() -> None:
    raw = copy.deepcopy(VALID_FIXTURE)
    del _push_up(raw)["rep"]["partial_mistake_code"]

    with pytest.raises(PoseRulesError) as caught:
        validate_pose_rules(raw)

    assert caught.value.path == f"{EX}.rep.partial_mistake_code"


@pytest.mark.tc("AVW-02")
def test_validate_pose_rules_valid_fixture_ignores_unknown_keys() -> None:
    rules = validate_pose_rules(copy.deepcopy(VALID_FIXTURE))

    assert rules.version == 1
    assert rules.min_visibility == 0.5
    assert list(rules.exercises) == ["push-up"]
    rule = rules.exercises["push-up"]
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


@pytest.mark.tc("AVW-02")
def test_pose_rules_error_keyword_path_is_kept_in_message() -> None:
    error = PoseRulesError("x", path="version")

    assert error.path == "version"
    assert "version" in str(error)
    assert isinstance(error, ValueError)


# --- AVW-03: hình học -------------------------------------------------------------------------------------------

ORIGIN = (0.0, 0.0)
A = (1.0, 0.0)


@pytest.mark.tc("AVW-03")
@pytest.mark.parametrize(("c", "expected"), [
    ((0.0, 1.0), 90),
    ((1.0, 1.0), 45),
    ((-1.0, 0.0), 180),
    ((2.0, 0.0), 0),
    ((0.1, 1.0), 84.29),
])
def test_angle_deg_known_points_returns_exact_degree(c: tuple[float, float], expected: float) -> None:
    assert angle_deg(A, ORIGIN, c) == expected


@pytest.mark.tc("AVW-03")
def test_angle_deg_swapped_endpoints_returns_same_angle() -> None:
    assert angle_deg((0.0, 1.0), ORIGIN, A) == 90


@pytest.mark.tc("AVW-03")
@pytest.mark.parametrize(("a", "c"), [
    ((0.0, 0.0), (1.0, 1.0)),
    ((math.nan, 1.0), (1.0, 0.0)),
    ((1.0, 1.0), (1.0, math.inf)),
], ids=["a-trung-b", "nan", "inf"])
def test_angle_deg_degenerate_points_returns_none(a: tuple[float, float], c: tuple[float, float]) -> None:
    assert angle_deg(a, ORIGIN, c) is None


@pytest.mark.tc("AVW-03")
def test_angle_deg_nearly_collinear_returns_exact_180() -> None:
    value = angle_deg((0.1, 0.2), (0.2, 0.4), (0.3, 0.6))

    assert value == 180
    assert value is not None and not math.isnan(value)


@pytest.mark.tc("AVW-03")
def test_round_half_up_matches_js_math_round() -> None:
    # 2.675 * 100 ra đúng 267.5 trong float64 nên công thức floor(x * 100 + 0.5) / 100 cho 2.68, như Math.round.
    assert round_half_up(2.675, 2) == 2.68
    assert round_half_up(1000.5) == 1001
    assert round_half_up(0.5) == 1
    assert round_half_up(-0.5) == 0


@pytest.mark.tc("AVW-03")
def test_coco_keypoint_index_has_left_right_of_six_joints() -> None:
    as_pairs = {joint: (sides["left"], sides["right"]) for joint, sides in COCO_KEYPOINT_INDEX.items()}

    assert as_pairs == {
        "shoulder": (5, 6),
        "elbow": (7, 8),
        "wrist": (9, 10),
        "hip": (11, 12),
        "knee": (13, 14),
        "ankle": (15, 16),
    }


def _legs(left_conf: float, right_conf: float) -> np.ndarray:
    """Pose có hai chân ở toạ độ khác nhau để đo được góc; độ tin cậy mỗi bên như tham số."""
    pose = np.zeros((17, 3), dtype=np.float64)
    for offset, (side, conf) in enumerate((("left", left_conf), ("right", right_conf))):
        for row, name in enumerate(LEG):
            pose[COCO_KEYPOINT_INDEX[name][side]] = [10.0 * row + offset, 20.0 * row * row, conf]
    return pose


def _pose_left_knee_04() -> np.ndarray:
    pose = _legs(0.9, 0.6)
    pose[COCO_KEYPOINT_INDEX["knee"]["left"], 2] = 0.4
    return pose


def _pose_right_knee_nan() -> np.ndarray:
    pose = _legs(0.8, 0.9)
    pose[COCO_KEYPOINT_INDEX["knee"]["right"], 0] = math.nan
    return pose


@pytest.mark.tc("AVW-03")
@pytest.mark.parametrize(("build", "expected"), [
    (lambda: _legs(0.9, 0.3), "left"),
    (_pose_left_knee_04, "right"),
    (lambda: _legs(0.49, 0.49), None),
    (lambda: _legs(0.5, 0.5), "left"),
    (lambda: np.full((10, 3), 0.9), None),
    (_pose_right_knee_nan, "left"),
], ids=["a-trai-ro", "b-trai-mot-diem-mo", "c-hai-ben-duoi-nguong", "d-bang-nguong", "e-sai-shape", "f-phai-nan"])
def test_pick_side_visibility_cases_returns_expected_side(build: Callable[[], np.ndarray], expected: str | None) -> None:
    assert pick_side(build(), LEG, 0.5) == expected


@pytest.mark.tc("AVW-03")
def test_measure_joint_kp_90_returns_left_side_angle() -> None:
    measure = measure_joint(KP(90.0), LEG, 0.5)

    assert isinstance(measure, JointMeasure)
    assert measure.side == "left"
    assert measure.angle_deg == pytest.approx(90, abs=0.01)


@pytest.mark.tc("AVW-03")
def test_measure_joint_kp_trunk_angle_matches_parameter() -> None:
    measure = measure_joint(KP(120.0, trunk_deg=30.0), ("shoulder", "hip", "knee"), 0.5)

    assert measure is not None
    assert measure.angle_deg == pytest.approx(30, abs=0.01)


@pytest.mark.tc("AVW-03")
def test_measure_joint_low_confidence_or_no_pose_returns_none() -> None:
    assert measure_joint(KP(90.0, conf=0.3), LEG, 0.5) is None
    assert measure_joint(None, LEG, 0.5) is None

"""Unit test cho danh mục phép đo góc, đo cùng bên, đồng thuận góc và chịu lật (PKEV-06, PKEV-07, PKEV-15)."""

import math
from typing import Any

import numpy as np
import pytest

from app.eval.pose_accuracy.agreement import (
    AngleAgreement,
    agreement_stats,
    score_angles,
)
from app.eval.pose_accuracy.angles import (
    AngleContext,
    Measurement,
    catalog_from_rules,
    mask_other_side,
    measure,
    measure_frame,
    measurement_id,
    unsupported_checks,
)
from app.eval.pose_accuracy.keypoint_frames import gt_array
from app.eval.pose_accuracy.metrics_keypoint import ScoreOptions, score_keypoints
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import SW12, flip_lr, sw12_to_coco17
from app.eval.pose_data.records import GtRecord
from app.video_worker.geometry import (
    COCO_KEYPOINT_INDEX,
    measure_segment_tilt,
    measure_x_alignment,
)
from app.video_worker.rules import PoseRules, load_pose_rules, validate_pose_rules
from tests.pose_accuracy_fixtures import (
    GtJoint,
    PredJoint,
    make_gt,
    make_pred,
    pred_joints_from_gt,
    torso_100_gt_joints,
)
from tests.test_video_worker_rules import KP

FAST_OPTIONS = ScoreOptions(include_occluded=False, n_boot=50, seed=0)

C7_ANGLE_KEYS = [
    "measurement",
    "exercises",
    "view",
    "n",
    "mae",
    "rmse",
    "bias",
    "sd",
    "loa",
    "mae_ci95",
    "coverage",
    "fit",
    "insufficient",
]


def _synthetic_valgus_rules() -> PoseRules:
    raw: dict[str, Any] = {
        "version": 1,
        "min_visibility": 0.5,
        "exercises": {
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
                    }
                ],
            }
        },
    }
    return validate_pose_rules(raw)


def _assert_rule_items_in_catalog(rules: PoseRules, catalog: dict[str, Measurement]) -> None:
    for slug, rule in rules.exercises.items():
        items: list[Any] = [c for c in rule.checks if c.check_type != "knee_valgus"]
        if rule.rep is not None:
            items.append(rule.rep)
        if rule.hold_joint is not None:
            items.append(rule.hold_joint)
        for item in items:
            mid = measurement_id(item)
            assert mid in catalog
            assert slug in catalog[mid].exercises


def _flip_gt_joints(joints: list[GtJoint]) -> list[GtJoint]:
    flipped = flip_lr(np.asarray(joints, dtype=np.float64))
    return [(float(row[0]), float(row[1]), int(row[2])) for row in flipped]


def _side_pose_near_90_far_120() -> tuple[list[GtJoint], list[PredJoint]]:
    # Chân gần (right trong pred) góc gối 90°; chân xa (left trong pred) góc gối 120°.
    rad120 = math.radians(120.0)
    far_hip = (220.0 + 100.0 * math.sin(rad120), 300.0 + 100.0 * math.cos(rad120))
    coords: dict[str, tuple[float, float]] = {
        "right_shoulder": (420.0, 200.0),
        "right_hip": (420.0, 300.0),
        "right_knee": (320.0, 300.0),
        "right_ankle": (320.0, 400.0),
        "left_shoulder": (far_hip[0], far_hip[1] - 100.0),
        "left_hip": far_hip,
        "left_knee": (220.0, 300.0),
        "left_ankle": (220.0, 400.0),
    }
    true_gt: list[GtJoint] = [
        (*coords[name], 2) if name in coords else (0.0, 0.0, 0) for name in SW12
    ]
    scores = {name: (0.9 if name.startswith("right_") else 0.6) for name in coords}
    pred_joints = pred_joints_from_gt(true_gt, scores=scores, default_score=0.0)
    flipped_gt = _flip_gt_joints(true_gt)
    return flipped_gt, pred_joints


def _make_coco_gt(image_id: int, ann_id: int, joints: list[GtJoint]) -> GtRecord:
    return make_gt(
        joints,
        dataset="coco_val2017",
        sample_id=f"coco:{image_id}:{ann_id}",
        video_id=None,
        frame_idx=None,
        t_ms=None,
        image_path=f"extracted/coco_val2017/val2017/{image_id:012d}.jpg",
        action="coco_person",
        exercise_slug=None,
        view=None,
        split="val",
    )


def _squat_joints_for_knee_angle(knee_deg: float) -> list[GtJoint]:
    pose17 = KP(knee_deg)
    rows = pose17[5:17]
    return [
        (float(r[0]), float(r[1]), 2) if float(r[2]) > 0 else (0.0, 0.0, 0) for r in rows
    ]


# --- PKEV-06: danh mục phép đo lấy từ luật thật và đo góc trên KP ------------------------------------------------


@pytest.mark.tc("PKEV-06")
def test_catalog_from_rules_real_rules_covers_all_supported_items() -> None:
    rules = load_pose_rules()
    catalog = catalog_from_rules(rules)

    assert list(catalog) == sorted(catalog)
    _assert_rule_items_in_catalog(rules, catalog)
    expected_ids = {
        "angle:hip-knee-ankle",
        "angle:shoulder-elbow-wrist",
        "tilt:hip-shoulder:vertical",
        "xalign:wrist-ankle",
    }
    assert expected_ids <= set(catalog)
    assert "barbell-back-squat" in catalog["angle:hip-knee-ankle"].exercises
    assert unsupported_checks(rules) == ()


@pytest.mark.tc("PKEV-06")
def test_measure_kp_ninety_degrees_matches_geometry_for_angle_tilt_xalign() -> None:
    rules = load_pose_rules()
    catalog = catalog_from_rules(rules)
    pose = KP(90.0)
    pose_with_wrist = pose.copy()
    pose_with_wrist[COCO_KEYPOINT_INDEX["wrist"]["left"]] = [350.0, 200.0, 0.9]

    knee = measure(pose, catalog["angle:hip-knee-ankle"], rules.min_visibility)
    tilt = measure(pose, catalog["tilt:hip-shoulder:vertical"], rules.min_visibility)
    xalign = measure(pose_with_wrist, catalog["xalign:wrist-ankle"], rules.min_visibility)
    expected_tilt = measure_segment_tilt(pose, ("hip", "shoulder"), "vertical", rules.min_visibility)
    expected_xalign = measure_x_alignment(pose_with_wrist, ("wrist", "ankle"), rules.min_visibility)

    assert knee is not None and knee.side == "left"
    assert knee.value == pytest.approx(90.0, abs=0.01)
    assert tilt is not None and expected_tilt is not None
    assert tilt.value == pytest.approx(expected_tilt.angle_deg)
    assert xalign is not None and expected_xalign is not None
    assert xalign.value == pytest.approx(expected_xalign.angle_deg)


@pytest.mark.tc("PKEV-06")
def test_catalog_from_rules_knee_valgus_skips_and_raises_on_measurement_id() -> None:
    rules = _synthetic_valgus_rules()
    catalog = catalog_from_rules(rules)
    valgus_check = rules.exercises["goblet-squat"].checks[0]

    assert list(catalog) == ["angle:hip-knee-ankle"]
    assert unsupported_checks(rules) == ("goblet-squat/SQUAT_KNEE_VALGUS",)
    with pytest.raises(EvalConfigError):
        measurement_id(valgus_check)


# --- PKEV-07: mức đồng thuận góc và hồi quy OLS ------------------------------------------------------------------


@pytest.mark.tc("PKEV-07")
def test_agreement_stats_known_diffs_matches_mae_rmse_bias_loa() -> None:
    gt = [10.0, 20.0, 30.0, 40.0]
    pred = [8.0, 20.0, 32.0, 44.0]
    clusters = ["v1", "v2", "v3", "v4"]

    stats = agreement_stats(pred, gt, clusters, FAST_OPTIONS)

    assert (stats.n, stats.insufficient) == (4, False)
    assert (stats.mae, stats.bias) == pytest.approx((2.0, 1.0))
    assert (stats.rmse, stats.sd) == pytest.approx((2.449, 2.582), abs=1e-3)
    assert stats.loa is not None
    assert (round(stats.loa[0], 2), round(stats.loa[1], 2)) == (-4.06, 6.06)
    assert stats.mae_ci95 is not None
    assert stats.mae is not None
    assert stats.mae_ci95[0] <= stats.mae <= stats.mae_ci95[1]


@pytest.mark.tc("PKEV-07")
def test_agreement_stats_linear_data_matches_ols_fit() -> None:
    gt = [20.0, 40.0, 60.0, 80.0, 100.0]
    pred = [0.9 * value + 5.0 for value in gt]
    clusters = ["v1", "v2", "v3", "v4", "v5"]

    stats = agreement_stats(pred, gt, clusters, FAST_OPTIONS)

    assert stats.fit.slope == pytest.approx(0.9)
    assert stats.fit.intercept == pytest.approx(5.0)
    assert stats.fit.r2 == pytest.approx(1.0)
    assert stats.fit.resid_sd == pytest.approx(0.0, abs=1e-12)


def test_agreement_stats_too_few_pairs_returns_insufficient() -> None:
    stats = agreement_stats([10.0, 20.0], [11.0, 19.0], ["v1", "v2"], FAST_OPTIONS)

    assert (stats.n, stats.insufficient) == (2, True)
    assert (stats.mae, stats.rmse, stats.bias, stats.sd) == (None, None, None, None)
    assert (stats.loa, stats.mae_ci95) == (None, None)
    assert (stats.fit.slope, stats.fit.intercept, stats.fit.r2, stats.fit.resid_sd) == (None, None, None, None)
    with pytest.raises(EvalConfigError):
        agreement_stats([1.0], [1.0, 2.0], ["v1"], FAST_OPTIONS)


def test_angle_agreement_to_json_dict_matches_c7_key_order() -> None:
    stats = agreement_stats([10.0, 20.0], [11.0, 19.0], ["v1", "v2"], FAST_OPTIONS)
    item = AngleAgreement(
        measurement="angle:hip-knee-ankle",
        exercises=("barbell-back-squat",),
        view="side",
        coverage=0.5,
        stats=stats,
    )
    payload = item.to_json_dict()

    assert list(payload) == C7_ANGLE_KEYS
    assert payload["exercises"] == ["barbell-back-squat"]
    assert (payload["loa"], payload["mae_ci95"]) == (None, None)
    assert list(payload["fit"]) == ["slope", "intercept", "r2", "resid_sd"]


def test_agreement_stats_constant_inputs_handles_degenerate_fit() -> None:
    const_gt = agreement_stats([10.0, 12.0, 14.0], [50.0, 50.0, 50.0], ["v1", "v1", "v1"], FAST_OPTIONS)
    const_pred = agreement_stats([50.0, 50.0, 50.0], [10.0, 20.0, 30.0], ["v1", "v2", "v3"], FAST_OPTIONS)

    assert const_gt.mae_ci95 is None
    assert const_gt.fit.slope is None and const_gt.fit.r2 is None
    assert const_pred.fit.slope == pytest.approx(0.0)
    assert const_pred.fit.intercept == pytest.approx(50.0)
    assert const_pred.fit.r2 is None


# --- PKEV-15: chịu lật PCK, đối chứng COCO và đo góc cùng chi vật lý ---------------------------------------------


@pytest.mark.tc("PKEV-15")
def test_score_keypoints_flipped_frame_and_coco_control_matches_fliptol() -> None:
    true_joints = torso_100_gt_joints({"left_knee": (100.0, 260.0, 2), "right_knee": (160.0, 260.0, 2)})
    gt1 = make_gt(_flip_gt_joints(true_joints), video_id="v1", frame_idx=0)
    pred1 = make_pred(gt1, pred_joints_from_gt(true_joints))
    gt2 = make_gt(true_joints, video_id="v2", frame_idx=0)
    pred2 = make_pred(gt2, pred_joints_from_gt(true_joints))

    strict_one = score_keypoints([(gt1, pred1)], FAST_OPTIONS)
    both = score_keypoints([(gt1, pred1), (gt2, pred2)], FAST_OPTIONS)

    assert strict_one.pck["torso"]["0.2"].value == pytest.approx(0.0)
    assert both.pck_fliptol["torso"]["0.2"].value == pytest.approx(1.0)
    assert both.n_flipped_frames == 1

    coco_pairs = [
        (
            gt := _make_coco_gt(101 + idx, 1 + idx, true_joints),
            make_pred(gt, pred_joints_from_gt(true_joints, offsets={"left_shoulder": (2.0, 0.0)})),
        )
        for idx in range(2)
    ]
    coco = score_keypoints(coco_pairs, FAST_OPTIONS)

    assert coco.n_flipped_frames == 0
    for norm in ("torso", "bbox"):
        for key in ("0.05", "0.1", "0.2"):
            assert coco.pck[norm][key].value == pytest.approx(coco.pck_fliptol[norm][key].value)


@pytest.mark.tc("PKEV-15")
def test_measure_frame_flipped_side_pose_measures_same_physical_limb() -> None:
    rules = load_pose_rules()
    knee_measurement = catalog_from_rules(rules)["angle:hip-knee-ankle"]
    flipped_gt_joints, pred_joints = _side_pose_near_90_far_120()
    gt = make_gt(flipped_gt_joints, exercise_slug="barbell-back-squat", view="side")
    pred = make_pred(gt, pred_joints)

    sample = measure_frame(gt, pred, knee_measurement, AngleContext(rules.min_visibility))

    # Đối chứng: nếu không định hướng GT trước khi che bên kia, bên right của GT đang là chân xa 120°.
    raw_gt12 = gt_array(gt)
    raw_gt12[:, 2] = (raw_gt12[:, 2] == 2).astype(np.float64)
    unoriented_right = measure(mask_other_side(sw12_to_coco17(raw_gt12), "right"), knee_measurement, 0.5)

    assert unoriented_right is not None
    assert unoriented_right.value == pytest.approx(120.0, abs=0.01)
    assert sample.pred_value == pytest.approx(90.0, abs=0.01)
    assert sample.gt_value == pytest.approx(90.0, abs=0.01)
    assert sample.is_gt_measurable is True


# --- Test phụ: score_angles, coverage, khung không slug và mask_other_side ----------------------------------------


def _make_squat_pairs() -> list[tuple[GtRecord, Any]]:
    specs: list[tuple[str, float, float | None]] = [
        ("v1", 90.0, 92.0),
        ("v1", 110.0, 108.0),
        ("v2", 130.0, 133.0),
        ("v2", 150.0, None),
    ]
    pairs: list[tuple[GtRecord, Any]] = []
    for idx, (vid, gt_deg, pred_deg) in enumerate(specs):
        gt_joints = _squat_joints_for_knee_angle(gt_deg)
        gt = make_gt(gt_joints, video_id=vid, frame_idx=idx, exercise_slug="barbell-back-squat", view="side")
        pred_joints = None if pred_deg is None else pred_joints_from_gt(_squat_joints_for_knee_angle(pred_deg))
        pairs.append((gt, make_pred(gt, pred_joints)))
    return pairs


def test_score_angles_squat_two_videos_computes_coverage_and_json() -> None:
    rules = load_pose_rules()
    results = score_angles(_make_squat_pairs(), rules, FAST_OPTIONS)
    knee = {item.measurement: item for item in results}["angle:hip-knee-ankle"]
    payload = knee.to_json_dict()

    assert (knee.view, knee.stats.n, knee.stats.insufficient) == ("side", 3, False)
    assert knee.coverage == pytest.approx(3 / 4)
    assert isinstance(payload["loa"], list)
    assert len(payload["loa"]) == 2
    assert isinstance(payload["mae_ci95"], list)
    assert len(payload["mae_ci95"]) == 2


def test_score_angles_coco_and_unknown_slug_returns_empty() -> None:
    rules = load_pose_rules()
    joints = _squat_joints_for_knee_angle(90.0)
    coco_gt = _make_coco_gt(201, 1, joints)
    unknown_gt = make_gt(joints, video_id="v9", frame_idx=0, exercise_slug="jumping-jack", view="front")
    pairs = [
        (coco_gt, make_pred(coco_gt, pred_joints_from_gt(joints))),
        (unknown_gt, make_pred(unknown_gt, pred_joints_from_gt(joints))),
    ]

    assert score_angles(pairs, rules, FAST_OPTIONS) == ()


def test_mask_other_side_zeroes_only_opposite_side_confidence() -> None:
    pose = np.arange(17 * 3, dtype=np.float64).reshape(17, 3) + 1.0
    snapshot = pose.copy()

    masked = mask_other_side(pose, "right")
    left_indices = [pair["left"] for pair in COCO_KEYPOINT_INDEX.values()]
    right_indices = [pair["right"] for pair in COCO_KEYPOINT_INDEX.values()]

    assert np.array_equal(pose, snapshot)
    assert np.all(masked[left_indices, 2] == 0.0)
    assert np.array_equal(masked[left_indices, :2], snapshot[left_indices, :2])
    assert np.array_equal(masked[right_indices], snapshot[right_indices])
    assert np.array_equal(masked[:5], snapshot[:5])

"""Unit test cho độ chính xác khớp: `keypoint_frames` và `metrics_keypoint` (PKEV-01..03)."""

import numpy as np
import pytest

from app.eval.pose_accuracy.keypoint_frames import (
    bbox_norm,
    evaluate_frame,
    gt_array,
    orient_gt_to_pred,
    torso_norm,
)
from app.eval.pose_accuracy.metrics_keypoint import (
    ScoreOptions,
    pair_with_gt,
    score_keypoints,
)
from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_accuracy.stats import CI
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import SW12, flip_lr
from app.eval.pose_data.records import GtRecord
from tests.pose_accuracy_fixtures import (
    GtJoint,
    PredJoint,
    make_gt,
    make_pred,
    pred_joints_from_gt,
    torso_100_gt_joints,
)

FAST_OPTIONS = ScoreOptions(include_occluded=False, n_boot=50, seed=0)

PKEV01_TORSO_OFFSETS: dict[str, tuple[float, float]] = {
    "left_shoulder": (3.0, 0.0),
    "right_shoulder": (7.0, 0.0),
    "left_hip": (9.0, 12.0),
    "right_hip": (15.0, 20.0),
}


def _pkev01_full_joints() -> tuple[list[GtJoint], list[PredJoint]]:
    gt_joints = torso_100_gt_joints(
        {
            "left_elbow": (80.0, 140.0, 2),
            "left_wrist": (0.0, 0.0, 0),
            "left_knee": (100.0, 260.0, 1),
            "right_knee": (160.0, 260.0, 1),
        }
    )
    offsets = {
        **PKEV01_TORSO_OFFSETS,
        "left_elbow": (6.0, 8.0),
        "left_wrist": (500.0, 500.0),
        "left_knee": (3.0, 4.0),
        "right_knee": (3.0, 4.0),
    }
    scores = {"left_knee": 0.3, "right_knee": 0.8}
    return gt_joints, pred_joints_from_gt(gt_joints, offsets=offsets, scores=scores)


# --- PKEV-01: PCK theo thân, ranh giới ngưỡng, v = 0, PDJ ---------------------------------------------------------


@pytest.mark.tc("PKEV-01")
def test_score_keypoints_four_visible_joints_matches_exact_pck_thresholds() -> None:
    gt_joints = torso_100_gt_joints()
    pred_joints = pred_joints_from_gt(gt_joints, offsets=PKEV01_TORSO_OFFSETS)
    gt = make_gt(gt_joints)
    pred = make_pred(gt, pred_joints)

    metrics = score_keypoints([(gt, pred)], FAST_OPTIONS)

    assert torso_norm(gt) == pytest.approx(100.0)
    # 4 khớp có sai số 3, 7, 15, 25 px với thân 100 px -> ngưỡng 5, 10, 20 px đúng 1, 2, 3 khớp.
    assert metrics.pck["torso"]["0.05"].value == pytest.approx(0.25)
    assert metrics.pck["torso"]["0.1"].value == pytest.approx(0.5)
    assert metrics.pck["torso"]["0.2"].value == pytest.approx(0.75)
    per_joint = metrics.pck_per_joint["torso"]["0.2"]
    assert per_joint["left_shoulder"] == pytest.approx(1.0)
    assert per_joint["right_shoulder"] == pytest.approx(1.0)
    assert per_joint["left_hip"] == pytest.approx(1.0)
    assert per_joint["right_hip"] == pytest.approx(0.0)
    assert per_joint["left_elbow"] is None


@pytest.mark.tc("PKEV-01")
def test_score_keypoints_boundary_visibility_and_pdj_matches_rules() -> None:
    gt_joints, pred_joints = _pkev01_full_joints()
    gt = make_gt(gt_joints)
    pred = make_pred(gt, pred_joints)

    frame = evaluate_frame(gt, pred, include_occluded=False)
    metrics = score_keypoints([(gt, pred)], FAST_OPTIONS)

    # 5 khớp v = 2 (sai số 3, 7, 15, 25, 10 px); v = 0 và hai khớp gối v = 1 không vào mẫu số PCK.
    assert metrics.pck["torso"]["0.05"].value == pytest.approx(1 / 5)
    assert metrics.pck["torso"]["0.1"].value == pytest.approx(3 / 5)
    assert metrics.pck["torso"]["0.2"].value == pytest.approx(4 / 5)
    # PDJ chấm 7 khớp v >= 1: 3 khớp thân đúng, right_hip sai, khuỷu đúng, gối 0.3 đúng, gối 0.8 sai -> 5/7.
    assert metrics.pdj.value == pytest.approx(5 / 7)
    assert bool(frame.pdj_mask[SW12.index("left_wrist")]) is False
    assert bool(frame.pdj_correct[SW12.index("left_knee")]) is True
    assert bool(frame.pdj_correct[SW12.index("right_knee")]) is False

    occluded_opts = ScoreOptions(include_occluded=True, n_boot=50, seed=0)
    metrics_occ = score_keypoints([(gt, pred)], occluded_opts)
    # Khi bật include_occluded: thêm 2 gối lỗi 5 px (<= 5 px) -> 3/7 ở @0.05.
    assert metrics_occ.pck["torso"]["0.05"].value == pytest.approx(3 / 7)


# --- PKEV-02: Thiếu khớp thân GT và chuẩn bbox -------------------------------------------------------------------


@pytest.mark.tc("PKEV-02")
def test_score_keypoints_missing_torso_joint_and_bbox_norm_handles_exclusion() -> None:
    gt1_joints = torso_100_gt_joints({"right_hip": (0.0, 0.0, 0)})
    gt1 = make_gt(gt1_joints, video_id="v1", frame_idx=0, bbox_xyxy=[0.0, 0.0, 100.0, 100.0])
    pred1 = make_pred(gt1, pred_joints_from_gt(gt1_joints))

    gt2_joints = torso_100_gt_joints()
    gt2 = make_gt(gt2_joints, video_id="v2", frame_idx=0, bbox_xyxy=[10.0, 20.0, 210.0, 420.0])
    pred2 = make_pred(
        gt2,
        pred_joints_from_gt(gt2_joints, offsets={"right_hip": (25.0, 0.0)}),
    )
    gt_no_bbox = make_gt(gt2_joints, video_id="v3", frame_idx=0, bbox_xyxy=None)

    metrics = score_keypoints([(gt1, pred1), (gt2, pred2)], FAST_OPTIONS)

    assert torso_norm(gt1) is None
    assert bbox_norm(gt2) == pytest.approx(400.0)
    assert bbox_norm(gt_no_bbox) is None
    assert metrics.n_excluded_torso == 1
    # Chỉ khung 2 vào PCK theo thân (3/4 đúng ở @0.2); cả hai khung vào PCK theo bbox (3 + 4 = 7/7 đúng ở @0.2).
    assert metrics.pck["torso"]["0.2"].value == pytest.approx(3 / 4)
    assert metrics.pck["bbox"]["0.2"].value == pytest.approx(1.0)


# --- PKEV-03: 3 video có khung không phát hiện, khớp số tính tay --------------------------------------------------


def _pkev03_fixture() -> list[tuple[GtRecord, PredRecord]]:
    base = torso_100_gt_joints()
    specs: list[tuple[str, int, dict[str, tuple[float, float]] | None]] = [
        ("v1", 0, {}),
        ("v1", 1, {"left_shoulder": (10.0, 0.0), "right_shoulder": (10.0, 0.0), "left_hip": (10.0, 0.0), "right_hip": (30.0, 0.0)}),
        ("v2", 0, None),
        ("v2", 1, {"left_shoulder": (10.0, 0.0), "right_shoulder": (10.0, 0.0), "left_hip": (30.0, 0.0), "right_hip": (30.0, 0.0)}),
        ("v3", 0, {"right_shoulder": (10.0, 0.0), "left_hip": (10.0, 0.0), "right_hip": (20.0, 0.0)}),
    ]
    pairs: list[tuple[GtRecord, PredRecord]] = []
    for vid, fidx, offsets in specs:
        gt = make_gt(base, video_id=vid, frame_idx=fidx)
        pred_joints = None if offsets is None else pred_joints_from_gt(base, offsets=offsets)
        pairs.append((gt, make_pred(gt, pred_joints)))
    return pairs


def _assert_ci_brackets_value(ci: CI) -> None:
    assert ci.insufficient is False
    assert ci.lo is not None
    assert ci.hi is not None
    assert ci.value is not None
    assert ci.lo <= ci.value <= ci.hi


@pytest.mark.tc("PKEV-03")
def test_score_keypoints_three_videos_with_undetected_frame_matches_hand_calc() -> None:
    metrics = score_keypoints(_pkev03_fixture(), FAST_OPTIONS)

    # Tính tay trên 3 video (5 khung, 4 khung phát hiện, mỗi khung 4 khớp thân chuẩn 100 px):
    # - detection_rate = 4 / 5 = 0.8
    # - PCK@0.2 chặt = (4 + 3 + 0 + 2 + 4) / 20 = 13 / 20 = 0.65
    # - PCK@0.2 khi đã phát hiện = (4 + 3 + 2 + 4) / 16 = 13 / 16 = 0.8125
    # - NME theo thân = (0.0 + 0.6 + 0.8 + 0.4) / 16 = 1.8 / 16 = 0.1125
    assert (metrics.n_videos, metrics.n_frames, metrics.n_excluded_torso) == (3, 5, 0)
    computed = {
        "det": metrics.detection_rate.value,
        "pck": metrics.pck["torso"]["0.2"].value,
        "pck_det": metrics.pck_detected["torso"]["0.2"].value,
        "nme": metrics.nme["torso"].value,
        "nme_ls": metrics.nme_per_joint["torso"]["left_shoulder"],
        "nme_rh": metrics.nme_per_joint["torso"]["right_hip"],
    }
    assert computed == pytest.approx(
        {"det": 0.8, "pck": 0.65, "pck_det": 0.8125, "nme": 0.1125, "nme_ls": 0.05, "nme_rh": 0.2}
    )
    for ci in (
        metrics.detection_rate,
        metrics.pck["torso"]["0.2"],
        metrics.pck_detected["torso"]["0.2"],
        metrics.nme["torso"],
    ):
        _assert_ci_brackets_value(ci)


# --- Chịu lật, ghép cặp, phân tầng, JSON contract, rỗng -----------------------------------------------------------


def test_orient_gt_and_fliptol_flipped_frame_recovers_full_pck() -> None:
    true_joints = torso_100_gt_joints({"left_elbow": (70.0, 140.0, 2), "right_elbow": (190.0, 140.0, 2)})
    true_arr = np.asarray(true_joints, dtype=np.float64)
    flipped_arr = flip_lr(true_arr)
    flipped_joints: list[GtJoint] = [(float(x), float(y), int(v)) for x, y, v in flipped_arr]

    gt_flipped = make_gt(flipped_joints, video_id="v1", frame_idx=0)
    pred_on_true = make_pred(gt_flipped, pred_joints_from_gt(true_joints))
    gt_normal = make_gt(true_joints, video_id="v2", frame_idx=0)
    pred_normal = make_pred(gt_normal, pred_joints_from_gt(true_joints))

    metrics = score_keypoints([(gt_flipped, pred_on_true), (gt_normal, pred_normal)], FAST_OPTIONS)

    # Khung 1 bị lật hoàn toàn (sai số 60–120 px > 20 px) -> PCK chặt = 0/6, khung 2 = 6/6 -> tổng 0.5.
    assert metrics.pck["torso"]["0.2"].value == pytest.approx(0.5)
    assert metrics.pck_fliptol["torso"]["0.2"].value == pytest.approx(1.0)
    assert metrics.n_flipped_frames == 1

    oriented_none, is_flipped_none = orient_gt_to_pred(gt_array(gt_flipped), None)
    assert is_flipped_none is False
    assert np.array_equal(oriented_none, gt_array(gt_flipped))

    # Trường hợp lỗi hai hướng bằng nhau (dự đoán ở trục đối xứng x = 130) phải giữ GT gốc.
    sym_pred = np.asarray([(130.0, float(y), 0.9) for _, y, _ in true_joints], dtype=np.float64)
    _, is_flipped_tie = orient_gt_to_pred(true_arr, sym_pred)
    assert is_flipped_tie is False


def test_pair_with_gt_preserves_order_skips_unpredicted_and_rejects_errors() -> None:
    joints = torso_100_gt_joints()
    gt1 = make_gt(joints, video_id="v1", frame_idx=0)
    gt2 = make_gt(joints, video_id="v1", frame_idx=1)
    gt3 = make_gt(joints, video_id="v1", frame_idx=2)
    p3 = make_pred(gt3, pred_joints_from_gt(joints), is_warmup=True)
    p1 = make_pred(gt1, pred_joints_from_gt(joints))

    paired = pair_with_gt([gt1, gt2, gt3], [p3, p1])
    assert [gt.sample_id for gt, _ in paired] == [gt3.sample_id, gt1.sample_id]
    assert score_keypoints(paired, FAST_OPTIONS).n_frames == 2

    unknown_pred = make_pred(gt1, pred_joints_from_gt(joints), sample_id="penn:9999:000000")
    with pytest.raises(EvalConfigError, match="penn:9999:000000"):
        pair_with_gt([gt1], [unknown_pred])

    with pytest.raises(EvalConfigError, match=gt1.sample_id):
        pair_with_gt([gt1], [p1, p1])


def test_score_keypoints_strata_and_to_json_dict_match_contract_order() -> None:
    joints = torso_100_gt_joints()
    gt_p1 = make_gt(joints, video_id="vp1", frame_idx=0, action="pushup", view="side")
    gt_s1 = make_gt(joints, video_id="vs1", frame_idx=0, action="squat", view="side")
    gt_s2 = make_gt(joints, video_id="vs2", frame_idx=0, action="squat", view="side")
    pairs = [
        (gt_s1, make_pred(gt_s1, pred_joints_from_gt(joints))),
        (gt_p1, make_pred(gt_p1, pred_joints_from_gt(joints, offsets={"right_hip": (25.0, 0.0)}))),
        (gt_s2, make_pred(gt_s2, pred_joints_from_gt(joints))),
    ]

    metrics = score_keypoints(pairs, FAST_OPTIONS)
    payload = metrics.to_json_dict()

    assert list(payload.keys()) == [
        "n_videos",
        "n_frames",
        "n_excluded_torso",
        "detection_rate",
        "pck",
        "pck_detected",
        "pck_fliptol",
        "n_flipped_frames",
        "pdj",
        "pck_per_joint",
        "nme",
        "nme_per_joint",
        "strata",
    ]
    assert list(payload["pck"]["torso"].keys()) == ["0.05", "0.1", "0.2"]
    assert list(payload["pck_per_joint"]["torso"]["0.2"].keys()) == list(SW12)
    assert list(payload["nme_per_joint"].keys()) == ["torso"]
    assert list(payload["nme_per_joint"]["torso"].keys()) == list(SW12)
    assert payload["strata"] == [
        {"action": "pushup", "view": "side", "n_videos": 1, "pck_torso_02": 0.75, "insufficient": True},
        {"action": "squat", "view": "side", "n_videos": 2, "pck_torso_02": 1.0, "insufficient": False},
    ]


def test_score_keypoints_empty_pairs_returns_zero_counts_and_null_cis() -> None:
    metrics = score_keypoints([], FAST_OPTIONS)
    payload = metrics.to_json_dict()
    null_ci = CI(value=None, lo=None, hi=None, insufficient=True)
    null_ci_json = {"value": None, "lo": None, "hi": None}
    null_joints = dict.fromkeys(SW12, None)

    assert (metrics.n_videos, metrics.n_frames, metrics.n_excluded_torso, metrics.n_flipped_frames) == (0, 0, 0, 0)
    assert (metrics.detection_rate, metrics.pdj, metrics.strata) == (null_ci, null_ci, ())
    assert (payload["detection_rate"], payload["pck"]["torso"]["0.2"], payload["nme"]["bbox"]) == (
        null_ci_json,
        null_ci_json,
        null_ci_json,
    )
    assert payload["pck_per_joint"]["torso"]["0.2"] == null_joints
    assert payload["nme_per_joint"]["torso"] == null_joints

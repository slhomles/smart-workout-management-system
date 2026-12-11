"""Unit test cho adapter Penn Action, COCO val2017 và lấy mẫu (PEDA-04..PEDA-08)."""

import math
import sys
import types
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_data.coco import (
    COCO_MIN_AREA,
    COCO_MIN_LABELED_JOINTS,
    COCO_PERSON_CATEGORY_ID,
    coco_to_records,
)
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, EvalDependencyError
from app.eval.pose_data.joints import COCO17_IDX, PENN13_IDX
from app.eval.pose_data.penn import (
    FITNESS_ACTIONS,
    PENN_ACTION_TO_SLUG,
    PENN_ASSUMED_FPS,
    PENN_MAT_KEYS,
    PENN_VIEW_MAP,
    load_penn_mat,
    penn_to_records,
)
from app.eval.pose_data.sampling import sample_frames, split_videos
from tests.pose_eval_fixtures import (
    PENN_HEAD_SENTINEL,
    make_coco_keypoints,
    make_coco_mini,
    make_gt_record,
    make_penn_mat,
)


# --- PEDA-04: penn_to_records cơ bản, ánh xạ khớp, visibility, image_size, 1 khung ------------------------------


@pytest.mark.tc("PEDA-04")
def test_penn_constants_match_spec() -> None:
    assert PENN_ASSUMED_FPS == 30
    assert FITNESS_ACTIONS == (
        "squat",
        "pushup",
        "pullup",
        "bench_press",
        "clean_and_jerk",
        "jumping_jacks",
        "situp",
    )
    assert PENN_ACTION_TO_SLUG == {
        "squat": "barbell-back-squat",
        "pushup": "push-up",
        "pullup": "pull-up",
        "bench_press": "barbell-bench-press",
    }
    assert PENN_VIEW_MAP == {
        "left": "side",
        "right": "side",
        "front": "front",
        "back": "back",
    }


@pytest.mark.tc("PEDA-04")
def test_penn_to_records_maps_metadata_timestamps_and_image_paths() -> None:
    mat = make_penn_mat(nframes=3, action="squat", pose="left", train=-1)
    records = penn_to_records("0042", mat)
    assert len(records) == 3

    first = records[0]
    assert (first.dataset, first.split, first.view, first.exercise_slug, first.action) == (
        "penn_action",
        "test",
        "side",
        "barbell-back-squat",
        "squat",
    )
    assert (first.width, first.height, first.subject_id) == (481, 270, None)
    assert first.image_path == "extracted/penn_action/Penn_Action/frames/0042/000001.jpg"
    assert first.bbox_xyxy == (50.0, 30.0, 350.0, 250.0)
    assert [(r.frame_idx, r.t_ms, r.sample_id) for r in records] == [
        (0, 0, "penn:0042:000000"),
        (1, 33, "penn:0042:000001"),
        (2, 67, "penn:0042:000002"),
    ]


@pytest.mark.tc("PEDA-04")
def test_penn_to_records_classifies_visibility_and_strict_image_bounds() -> None:
    mat = make_penn_mat(nframes=3, action="squat", pose="left", train=-1)
    # Khớp Penn 2 -> SW12[0] (v=2); Penn 1 -> SW12[1] (che trong ảnh, v=1); Penn 4 -> SW12[2] (ngoài/biên, v=0).
    mat["visibility"][:, 1] = 0
    mat["visibility"][:, 4] = 0
    mat["x"][0, 4], mat["y"][0, 4] = 500.0, 100.0
    mat["x"][1, 4], mat["y"][1, 4] = 0.0, 100.0
    mat["x"][2, 4], mat["y"][2, 4] = 100.0, 270.0

    records = penn_to_records("0042", mat)
    assert [r.joints[0][2] for r in records] == [2, 2, 2]
    assert [r.joints[1][2] for r in records] == [1, 1, 1]
    assert [r.joints[2] for r in records] == [(0.0, 0.0, 0), (0.0, 0.0, 0), (0.0, 0.0, 0)]


@pytest.mark.tc("PEDA-04")
def test_penn_to_records_follows_penn13_idx_drops_head_and_handles_nan() -> None:
    mat = make_penn_mat(nframes=3, action="squat", pose="left", train=-1)
    mat["visibility"][0, 1] = 0
    mat["visibility"][0, 4] = 0
    mat["x"][0, 4], mat["y"][0, 4] = -5.0, 100.0
    # Quyết định D10: toạ độ không hữu hạn -> v = 0, x = y = 0 dù visibility = 1.
    mat["x"][0, 3] = math.nan

    records = penn_to_records("0042", mat)
    joints = records[0].joints
    # SW12[0] <- Penn[2] (v=2); SW12[1] <- Penn[1] (v=1); SW12[2] <- Penn[4] (v=0); SW12[3] <- Penn[3] (NaN -> v=0).
    assert joints[0] == (float(mat["x"][0, PENN13_IDX[0]]), float(mat["y"][0, PENN13_IDX[0]]), 2)
    assert joints[1] == (float(mat["x"][0, PENN13_IDX[1]]), float(mat["y"][0, PENN13_IDX[1]]), 1)
    assert joints[2] == (0.0, 0.0, 0)
    assert joints[3] == (0.0, 0.0, 0)
    assert all((jx, jy) != PENN_HEAD_SENTINEL for jx, jy, _ in joints)


@pytest.mark.tc("PEDA-04")
def test_penn_to_records_prefers_image_size_and_supports_single_frame_squeezed() -> None:
    mat = make_penn_mat(nframes=3, action="squat", pose="left", train=-1)
    resized = penn_to_records("0042", mat, image_size=(480, 270))
    assert [(r.width, r.height) for r in resized] == [(480, 270), (480, 270), (480, 270)]

    # Ảnh 1 khung bị `squeeze_me=True` nén thành mảng 1 chiều.
    single_mat = make_penn_mat(nframes=1, action="pushup", pose="front", train=1)
    assert single_mat["x"].ndim == 1
    assert single_mat["bbox"].ndim == 1
    single_records = penn_to_records("0099", single_mat)
    assert len(single_records) == 1
    assert (single_records[0].split, single_records[0].view, single_records[0].exercise_slug) == (
        "train",
        "front",
        "push-up",
    )


# --- PEDA-05: action/pose lạ, bbox fallback từ khớp nới 10% + kẹp, lỗi contract ---------------------------------


@pytest.mark.tc("PEDA-05")
def test_penn_to_records_unknown_action_pose_and_zero_bbox_falls_back_clamped() -> None:
    mat = make_penn_mat(nframes=2, action="yoga", pose="diagonal", train=1)
    # Khung 1 có bbox toàn 0; đặt khớp từ x in [5, 475], y in [4, 266] để cả hai biên đều bị kẹp khi nới 10%.
    mat["bbox"][1] = [0.0, 0.0, 0.0, 0.0]
    mat["x"][1, 1:] = np.linspace(5.0, 475.0, 12)
    mat["y"][1, 1:] = np.linspace(4.0, 266.0, 12)

    records = penn_to_records("0100", mat, image_size=(480, 270))
    assert records[0].exercise_slug is None
    assert records[0].view == "other"
    assert records[0].action == "yoga"
    # Khung 0 giữ bbox gốc; khung 1: xmin=5 - 47 -> kẹp 0, xmax=475 + 47 -> kẹp 480; ymin/ymax kẹp 0/270.
    assert records[0].bbox_xyxy == (50.0, 30.0, 350.0, 250.0)
    assert records[1].bbox_xyxy == pytest.approx((0.0, 0.0, 480.0, 270.0))


@pytest.mark.tc("PEDA-05")
def test_penn_to_records_bbox_fallback_exact_margin_and_degenerate_cases() -> None:
    mat = make_penn_mat(nframes=2, action="yoga", pose="diagonal", train=1)
    # Khung 0: khớp trong [100..200] x [50..150] -> nới 10% thành [90, 40, 210, 160], không chạm biên.
    mat["bbox"][0] = [math.nan, 0.0, 0.0, 0.0]
    mat["x"][0, 1:] = np.linspace(100.0, 200.0, 12)
    mat["y"][0, 1:] = np.linspace(50.0, 150.0, 12)
    # Khung 1: chỉ đúng 1 khớp thấy rõ -> x1 == x2 -> bbox = None (quyết định D9).
    mat["bbox"][1] = [0.0, 0.0, 0.0, 0.0]
    mat["visibility"][1, :] = 0
    mat["x"][1, :] = -10.0
    mat["y"][1, :] = -10.0
    mat["visibility"][1, 2] = 1
    mat["x"][1, 2], mat["y"][1, 2] = 150.0, 120.0

    records = penn_to_records("0101", mat, image_size=(480, 270))
    assert records[0].bbox_xyxy == pytest.approx((90.0, 40.0, 210.0, 160.0))
    assert records[1].bbox_xyxy is None


@pytest.mark.tc("PEDA-05")
def test_penn_to_records_short_bbox_rows_fall_back_to_joints_and_long_rows_fail() -> None:
    # Như video 1154 và 1865 của Penn Action: `bbox` thiếu đúng dòng cuối so với `nframes`.
    mat = make_penn_mat(nframes=3, action="yoga", pose="diagonal", train=1)
    mat["bbox"] = mat["bbox"][:2]
    mat["x"][2, 1:] = np.linspace(100.0, 200.0, 12)
    mat["y"][2, 1:] = np.linspace(50.0, 150.0, 12)

    records = penn_to_records("1154", mat, image_size=(480, 270))
    assert len(records) == 3
    assert records[0].bbox_xyxy == (50.0, 30.0, 350.0, 250.0)
    assert records[2].bbox_xyxy == pytest.approx((90.0, 40.0, 210.0, 160.0))

    too_long = make_penn_mat(nframes=2)
    too_long["bbox"] = np.vstack([too_long["bbox"], too_long["bbox"][:1]])
    with pytest.raises(EvalContractError) as exc_long:
        penn_to_records("1155", too_long)
    assert exc_long.value.path == "bbox"


@pytest.mark.tc("PEDA-05")
def test_penn_to_records_invalid_train_or_shape_raises_contract_error() -> None:
    bad_train = make_penn_mat(nframes=2, train=0)
    with pytest.raises(EvalContractError) as exc_train:
        penn_to_records("0102", bad_train)
    assert exc_train.value.path == "train"

    bad_x = make_penn_mat(nframes=2)
    bad_x["x"] = np.zeros((2, 12), dtype=np.float64)
    with pytest.raises(EvalContractError) as exc_x:
        penn_to_records("0102", bad_x)
    assert exc_x.value.path == "x"

    missing_key = make_penn_mat(nframes=2)
    del missing_key["bbox"]
    with pytest.raises(EvalContractError) as exc_missing:
        penn_to_records("0102", missing_key)
    assert exc_missing.value.path == "bbox"


# --- PEDA-06: load_penn_mat với scipy giả và khi thiếu scipy ----------------------------------------------------


@pytest.mark.tc("PEDA-06")
def test_load_penn_mat_with_fake_scipy_strips_matlab_headers_and_unknown_keys(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls: list[tuple[Path, dict[str, Any]]] = []
    raw_payload = make_penn_mat(nframes=2)
    raw_payload["__header__"] = b"MATLAB 5.0 MAT-file"
    raw_payload["__version__"] = "1.0"
    raw_payload["__globals__"] = []
    raw_payload["unexpected_field"] = 999

    def fake_loadmat(path: Path, **kwargs: Any) -> dict[str, Any]:
        calls.append((path, kwargs))
        return raw_payload

    fake_scipy = types.ModuleType("scipy")
    fake_scipy_io = types.ModuleType("scipy.io")
    setattr(fake_scipy_io, "loadmat", fake_loadmat)
    setattr(fake_scipy, "io", fake_scipy_io)
    monkeypatch.setitem(sys.modules, "scipy", fake_scipy)
    monkeypatch.setitem(sys.modules, "scipy.io", fake_scipy_io)

    mat_path = tmp_path / "0001.mat"
    result = load_penn_mat(mat_path)
    assert set(result.keys()) == set(PENN_MAT_KEYS)
    assert "__header__" not in result
    assert "unexpected_field" not in result
    assert calls == [(mat_path, {"squeeze_me": True})]


@pytest.mark.tc("PEDA-06")
def test_load_penn_mat_missing_scipy_raises_dependency_error(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setitem(sys.modules, "scipy", None)
    monkeypatch.setitem(sys.modules, "scipy.io", None)

    with pytest.raises(EvalDependencyError) as exc_info:
        load_penn_mat(tmp_path / "0001.mat")
    assert "requirements-ml.txt" in str(exc_info.value)


# --- PEDA-07: coco_to_records lọc, đổi bbox, ánh xạ khớp và báo lỗi contract ------------------------------------


@pytest.mark.tc("PEDA-07")
def test_coco_to_records_filters_invalid_people_and_converts_valid_person() -> None:
    assert (COCO_PERSON_CATEGORY_ID, COCO_MIN_AREA, COCO_MIN_LABELED_JOINTS) == (1, 96 * 96, 8)
    mini = make_coco_mini()
    records = coco_to_records(mini)

    assert len(records) == 1
    rec = records[0]
    assert (rec.dataset, rec.sample_id, rec.action, rec.split) == (
        "coco_val2017",
        "coco:200:7",
        "coco_person",
        "val",
    )
    assert (rec.video_id, rec.frame_idx, rec.t_ms, rec.view, rec.exercise_slug, rec.subject_id) == (
        None,
        None,
        None,
        None,
        None,
        None,
    )
    assert (rec.width, rec.height) == (800, 600)
    assert rec.image_path == "extracted/coco_val2017/val2017/000000000200.jpg"
    assert rec.bbox_xyxy == (40.5, 50.0, 160.5, 230.0)


@pytest.mark.tc("PEDA-07")
def test_coco_to_records_maps_coco17_joints_zeroes_unlabeled_and_accepts_exact_threshold() -> None:
    mini = make_coco_mini()
    rec = coco_to_records(mini)[0]
    # Khớp đầu (COCO17_IDX[0] = 5): v=2; khớp thứ 9 (COCO17_IDX[9] = 14): v=1; khớp 10, 11: v=0 -> x=y=0.
    assert rec.joints[0] == (100.0 + COCO17_IDX[0] * 10.0, 200.0 + COCO17_IDX[0] * 5.0, 2)
    assert rec.joints[9] == (100.0 + COCO17_IDX[9] * 10.0, 200.0 + COCO17_IDX[9] * 5.0, 1)
    assert rec.joints[10] == (0.0, 0.0, 0)
    assert rec.joints[11] == (0.0, 0.0, 0)

    # Đúng ngưỡng diện tích 96x96 và đúng 8/12 khớp -> phải được giữ.
    boundary = {
        "images": [{"id": 10, "file_name": "a.jpg", "width": 320, "height": 240}],
        "annotations": [
            {
                "id": 88,
                "image_id": 10,
                "category_id": 1,
                "iscrowd": 0,
                "bbox": [1.0, 2.0, 96.0, 96.0],
                "keypoints": make_coco_keypoints(8, include_face=False),
            }
        ],
    }
    kept = coco_to_records(boundary)
    assert len(kept) == 1
    assert kept[0].sample_id == "coco:10:88"


@pytest.mark.tc("PEDA-07")
def test_coco_to_records_invalid_structure_raises_contract_error_with_path() -> None:
    missing_img = {
        "images": [{"id": 1, "file_name": "a.jpg", "width": 320, "height": 240}],
        "annotations": [
            {
                "id": 9,
                "image_id": 999,
                "category_id": 1,
                "iscrowd": 0,
                "bbox": [0.0, 0.0, 120.0, 120.0],
                "keypoints": make_coco_keypoints(10),
            }
        ],
    }
    with pytest.raises(EvalContractError) as exc_img:
        coco_to_records(missing_img)
    assert exc_img.value.path == "annotations[0].image_id"

    bad_kp = {
        "images": [{"id": 1, "file_name": "a.jpg", "width": 320, "height": 240}],
        "annotations": [
            {
                "id": 9,
                "image_id": 1,
                "category_id": 1,
                "iscrowd": 0,
                "bbox": [0.0, 0.0, 120.0, 120.0],
                "keypoints": [0] * 48,
            }
        ],
    }
    with pytest.raises(EvalContractError) as exc_kp:
        coco_to_records(bad_kp)
    assert exc_kp.value.path == "annotations[0].keypoints"


# --- PEDA-08: sample_frames và split_videos ---------------------------------------------------------------------


def _ten_video_records() -> tuple[list[str], list[Any]]:
    video_ids = [f"v{idx:02d}" for idx in range(10)]
    records = [make_gt_record(vid, frame_idx) for vid in video_ids for frame_idx in range(9)]
    return video_ids, records


@pytest.mark.tc("PEDA-08")
def test_sample_frames_applies_stride_and_max_per_video_in_order() -> None:
    video_ids, video_records = _ten_video_records()

    sampled = sample_frames(video_records, stride=3, max_per_video=2)
    assert [(r.video_id, r.frame_idx) for r in sampled] == [
        (vid, idx) for vid in video_ids for idx in (0, 3)
    ]

    unlimited = sample_frames(video_records, stride=3, max_per_video=None)
    assert [(r.video_id, r.frame_idx) for r in unlimited] == [
        (vid, idx) for vid in video_ids for idx in (0, 3, 6)
    ]


@pytest.mark.tc("PEDA-08")
def test_sample_frames_preserves_null_video_and_frame_records() -> None:
    _, video_records = _ten_video_records()
    # Bản ghi COCO (video_id=None, frame_idx=None) không bị lọc bởi stride hay max_per_video (D5).
    coco_records = [
        make_gt_record(None, None, dataset="coco_val2017", split="val") for _ in range(4)
    ]
    mixed = sample_frames(coco_records + video_records[:9], stride=3, max_per_video=1)
    assert [r.video_id for r in mixed] == [None, None, None, None, "v00"]


@pytest.mark.tc("PEDA-08")
def test_split_videos_is_deterministic_disjoint_and_validates_config() -> None:
    video_ids = [f"v{idx:02d}" for idx in range(10)]
    train_a, val_a = split_videos(video_ids, 0.2, seed=7)
    train_b, val_b = split_videos(reversed(video_ids), 0.2, seed=7)

    assert (train_a, val_a) == (train_b, val_b)
    assert len(val_a) == 2
    assert train_a & val_a == frozenset()
    assert train_a | val_a == frozenset(video_ids)

    with pytest.raises(EvalConfigError):
        sample_frames([], stride=0, max_per_video=2)
    with pytest.raises(EvalConfigError):
        sample_frames([], stride=1, max_per_video=0)
    with pytest.raises(EvalConfigError):
        split_videos(video_ids, 1.5, seed=7)

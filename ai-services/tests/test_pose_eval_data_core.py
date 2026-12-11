"""Unit test cho nền tảng `app.eval.pose_data`: errors, checks, joints (C1), records (C2)."""

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import (
    BLAZEPOSE33_IDX,
    COCO17_IDX,
    FLIP_PAIRS,
    LAYOUTS,
    PENN13_IDX,
    SW12,
    flip_lr,
    sw12_to_blazepose33,
    sw12_to_coco17,
    to_sw12,
)
from app.eval.pose_data.records import (
    GT_SCHEMA,
    GtRecord,
    parse_gt_record,
    read_jsonl,
    write_jsonl,
)
from app.video_worker.geometry import COCO_KEYPOINT_INDEX, measure_joint

EXPECTED_FIELD_ORDER = [
    "schema",
    "dataset",
    "sample_id",
    "video_id",
    "frame_idx",
    "t_ms",
    "image_path",
    "width",
    "height",
    "joints",
    "bbox_xyxy",
    "action",
    "exercise_slug",
    "view",
    "split",
    "subject_id",
]


def _indexed_rows(count: int, cols: int) -> np.ndarray:
    """Mỗi hàng i mang giá trị `[i, i + 0.1, ...]` để kiểm chính xác thứ tự ánh xạ."""
    base = np.arange(count, dtype=np.float64)[:, None]
    offsets = np.arange(cols, dtype=np.float64)[None, :] * 0.1
    return base + offsets


def _sample_record_dict(**overrides: Any) -> dict[str, Any]:
    joints = [[float(i * 10 + 5), float(i * 10 + 8), 2] for i in range(12)]
    record: dict[str, Any] = {
        "schema": GT_SCHEMA,
        "dataset": "penn_action",
        "sample_id": "penn:0001:000000",
        "video_id": "0001",
        "frame_idx": 0,
        "t_ms": 0,
        "image_path": "extracted/penn_action/Penn_Action/frames/0001/000001.jpg",
        "width": 480,
        "height": 270,
        "joints": joints,
        "bbox_xyxy": [10.0, 20.0, 210.0, 250.0],
        "action": "squat",
        "exercise_slug": "barbell-back-squat",
        "view": "side",
        "split": "train",
        "subject_id": None,
    }
    record.update(overrides)
    return record


# --- PEDA-01: hằng SW12, to_sw12, flip_lr -----------------------------------------------------------------------


@pytest.mark.tc("PEDA-01")
def test_joints_constants_match_spec_and_geometry_index() -> None:
    assert SW12 == (
        "left_shoulder",
        "right_shoulder",
        "left_elbow",
        "right_elbow",
        "left_wrist",
        "right_wrist",
        "left_hip",
        "right_hip",
        "left_knee",
        "right_knee",
        "left_ankle",
        "right_ankle",
    )
    assert FLIP_PAIRS == ((0, 1), (2, 3), (4, 5), (6, 7), (8, 9), (10, 11))
    assert COCO17_IDX == (5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)
    assert BLAZEPOSE33_IDX == (11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28)
    assert PENN13_IDX == (2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11)
    assert LAYOUTS == {
        "coco17": COCO17_IDX,
        "blazepose33": BLAZEPOSE33_IDX,
        "penn13": PENN13_IDX,
    }

    from_geometry = tuple(
        COCO_KEYPOINT_INDEX[name.split("_", maxsplit=1)[1]][name.split("_", maxsplit=1)[0]]
        for name in SW12
    )
    assert COCO17_IDX == from_geometry


@pytest.mark.tc("PEDA-01")
def test_to_sw12_all_layouts_and_sequence_preserves_row_order() -> None:
    coco = _indexed_rows(17, 3)
    coco_sw12 = to_sw12(coco, "coco17")
    assert coco_sw12.shape == (12, 3)
    np.testing.assert_array_equal(coco_sw12[:, 0], np.array(COCO17_IDX, dtype=np.float64))

    blaze = _indexed_rows(33, 4)
    blaze_sw12 = to_sw12(blaze, "blazepose33")
    assert blaze_sw12.shape == (12, 4)
    np.testing.assert_array_equal(blaze_sw12[:, 0], np.array(BLAZEPOSE33_IDX, dtype=np.float64))

    penn = _indexed_rows(13, 3)
    penn_sw12 = to_sw12(penn, "penn13")
    assert penn_sw12.shape == (12, 3)
    # Hàng 0 của SW12 là left_shoulder, lấy từ hàng 2 của Penn (đảo trái/phải theo spec §6 ý 2).
    np.testing.assert_array_equal(penn_sw12[0], penn[2])
    np.testing.assert_array_equal(penn_sw12[:, 0], np.array(PENN13_IDX, dtype=np.float64))

    seq = np.stack([coco, coco + 100.0], axis=0)
    seq_sw12 = to_sw12(seq, "coco17")
    assert seq_sw12.shape == (2, 12, 3)
    np.testing.assert_array_equal(seq_sw12[0], coco_sw12)
    np.testing.assert_array_equal(seq_sw12[1], coco_sw12 + 100.0)


@pytest.mark.tc("PEDA-01")
def test_flip_lr_single_and_sequence_swaps_six_pairs_without_mutating_input() -> None:
    single = _indexed_rows(12, 3)
    snapshot = single.copy()
    flipped = flip_lr(single)

    np.testing.assert_array_equal(single, snapshot)
    assert flipped.shape == (12, 3)
    for left_idx, right_idx in FLIP_PAIRS:
        np.testing.assert_array_equal(flipped[left_idx], single[right_idx])
        np.testing.assert_array_equal(flipped[right_idx], single[left_idx])
    np.testing.assert_array_equal(flip_lr(flipped), single)

    seq = np.stack([single, single + 50.0], axis=0)
    seq_flipped = flip_lr(seq)
    assert seq_flipped.shape == (2, 12, 3)
    np.testing.assert_array_equal(seq_flipped[0], flipped)
    np.testing.assert_array_equal(seq_flipped[1], flipped + 50.0)
    np.testing.assert_array_equal(flip_lr(seq_flipped), seq)


@pytest.mark.tc("PEDA-01")
def test_to_sw12_invalid_layout_or_shape_raises_expected_errors() -> None:
    with pytest.raises(EvalConfigError):
        to_sw12(np.zeros((17, 3)), "body25")

    with pytest.raises(EvalContractError) as exc_info:
        to_sw12(np.zeros((16, 3)), "coco17")
    assert exc_info.value.path == "points"

    with pytest.raises(EvalContractError) as exc_ndim:
        to_sw12(np.zeros((17,)), "coco17")
    assert exc_ndim.value.path == "points"


# --- PEDA-02: sw12_to_coco17, sw12_to_blazepose33 ---------------------------------------------------------------


@pytest.mark.tc("PEDA-02")
def test_sw12_to_coco17_and_blazepose33_preserve_knee_angle_and_layout() -> None:
    sw12 = np.zeros((12, 3), dtype=np.float64)
    knee_x, knee_y = 320.0, 300.0
    segment = 100.0
    # Gối→cổ chân hướng xuống (+y), gối→hông hướng ngang (+x): góc gối chính xác 90°.
    sw12[SW12.index("left_hip")] = [knee_x + segment, knee_y, 1.0]
    sw12[SW12.index("left_knee")] = [knee_x, knee_y, 1.0]
    sw12[SW12.index("left_ankle")] = [knee_x, knee_y + segment, 1.0]

    coco17 = sw12_to_coco17(sw12)
    assert coco17.shape == (17, 3)
    np.testing.assert_array_equal(coco17[:5], np.zeros((5, 3)))
    measured = measure_joint(coco17, ("hip", "knee", "ankle"), 0.5)
    assert measured is not None
    assert measured.side == "left"
    assert measured.angle_deg == pytest.approx(90.0, abs=0.01)

    width, height = 640, 480
    bp33 = sw12_to_blazepose33(sw12, width, height)
    assert bp33.shape == (33, 4)
    sw12_rows = set(BLAZEPOSE33_IDX)
    for idx, bp_idx in enumerate(BLAZEPOSE33_IDX):
        expected = [sw12[idx, 0] / width, sw12[idx, 1] / height, 0.0, sw12[idx, 2]]
        np.testing.assert_allclose(bp33[bp_idx], expected, atol=1e-12)
    for row_idx in range(33):
        if row_idx not in sw12_rows:
            np.testing.assert_array_equal(bp33[row_idx], np.zeros(4))


@pytest.mark.tc("PEDA-02")
def test_sw12_converters_invalid_inputs_raise_contract_error() -> None:
    with pytest.raises(EvalContractError) as exc_coco:
        sw12_to_coco17(np.zeros((11, 3)))
    assert exc_coco.value.path == "sw12"

    with pytest.raises(EvalContractError) as exc_bp:
        sw12_to_blazepose33(np.zeros((12, 4)), 640, 480)
    assert exc_bp.value.path == "sw12"

    with pytest.raises(EvalContractError) as exc_width:
        sw12_to_blazepose33(np.zeros((12, 3)), 0, 480)
    assert exc_width.value.path == "width"


# --- PEDA-03: parse_gt_record, read_jsonl, write_jsonl ----------------------------------------------------------


def _three_valid_records() -> list[GtRecord]:
    rec1 = parse_gt_record(_sample_record_dict(extra_ignored_key="ok"))
    rec2 = parse_gt_record(
        _sample_record_dict(
            sample_id="penn:0002:000001",
            video_id="0002",
            frame_idx=1,
            t_ms=33,
            bbox_xyxy=None,
            exercise_slug=None,
            view="other",
            split="test",
            subject_id="subj-1",
            joints=[[0.0, 0.0, 0]] + [[float(i * 5), float(i * 6), 1] for i in range(1, 12)],
        )
    )
    rec3 = parse_gt_record(
        _sample_record_dict(
            dataset="coco_val2017",
            sample_id="coco:42:99",
            video_id=None,
            frame_idx=None,
            t_ms=None,
            image_path="extracted/coco_val2017/val2017/000000000042.jpg",
            action="coco_person",
            exercise_slug=None,
            view=None,
            split="val",
            subject_id=None,
        )
    )
    return [rec1, rec2, rec3]


@pytest.mark.tc("PEDA-03")
def test_jsonl_roundtrip_three_valid_records_preserves_data_and_key_order(tmp_path: Path) -> None:
    expected = _three_valid_records()
    out_path = tmp_path / "nested" / "gt.jsonl"

    write_jsonl(out_path, expected)
    loaded = read_jsonl(out_path, parse_gt_record)
    assert loaded == expected
    assert isinstance(loaded[0], GtRecord)

    lines = out_path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 3
    for line in lines:
        assert list(json.loads(line).keys()) == EXPECTED_FIELD_ORDER


def _set_joint(index: int, value: list[Any]) -> dict[str, Any]:
    payload = _sample_record_dict()
    payload["joints"][index] = value
    return payload


def _set_joint_coord(index: int, coord: int, value: Any) -> dict[str, Any]:
    payload = _sample_record_dict()
    payload["joints"][index][coord] = value
    return payload


def _drop_key(key: str) -> dict[str, Any]:
    payload = _sample_record_dict()
    del payload[key]
    return payload


INVALID_RECORD_CASES: list[tuple[str, dict[str, Any], str]] = [
    ("eleven_joints", _sample_record_dict(joints=_sample_record_dict()["joints"][:11]), "joints"),
    ("invalid_v", _set_joint_coord(0, 2, 3), "joints[0][2]"),
    ("nan_x", _set_joint_coord(2, 0, math.nan), "joints[2][0]"),
    ("invalid_split", _sample_record_dict(split="dev"), "split"),
    ("inverted_bbox", _sample_record_dict(bbox_xyxy=[100.0, 20.0, 50.0, 200.0]), "bbox_xyxy"),
    ("wrong_schema", _sample_record_dict(schema="sw-gt/v2"), "schema"),
    ("nonzero_x_when_v0", _set_joint(1, [12.5, 0.0, 0]), "joints[1][0]"),
    ("nonzero_y_when_v0", _set_joint(1, [0.0, 3.0, 0]), "joints[1][1]"),
    ("bool_width", _sample_record_dict(width=True), "width"),
    ("bool_visibility", _set_joint_coord(0, 2, True), "joints[0][2]"),
    ("absolute_image_path", _sample_record_dict(image_path="/abs/path.jpg"), "image_path"),
    ("backslash_image_path", _sample_record_dict(image_path=r"extracted\penn\000001.jpg"), "image_path"),
    ("drive_image_path", _sample_record_dict(image_path="C:frames/000001.jpg"), "image_path"),
    ("missing_split", _drop_key("split"), "split"),
]


@pytest.mark.tc("PEDA-03")
@pytest.mark.parametrize(("case_name", "payload", "expected_path"), INVALID_RECORD_CASES)
def test_parse_gt_record_invalid_cases_raise_with_exact_path(
    case_name: str, payload: dict[str, Any], expected_path: str
) -> None:
    assert case_name
    with pytest.raises(EvalContractError) as exc_info:
        parse_gt_record(payload)
    assert exc_info.value.path == expected_path


@pytest.mark.tc("PEDA-03")
def test_read_jsonl_skips_blank_lines_and_prefixes_line_number_on_error(tmp_path: Path) -> None:
    valid_line = json.dumps(_sample_record_dict(), ensure_ascii=False, separators=(",", ":"))
    bad_record = _sample_record_dict(split="dev")
    bad_line = json.dumps(bad_record, ensure_ascii=False, separators=(",", ":"))

    good_with_blanks = tmp_path / "blanks.jsonl"
    good_with_blanks.write_text(f"\n{valid_line}\n   \n", encoding="utf-8")
    assert len(read_jsonl(good_with_blanks, parse_gt_record)) == 1

    contract_err_path = tmp_path / "bad_line2.jsonl"
    contract_err_path.write_text(f"{valid_line}\n{bad_line}\n", encoding="utf-8")
    with pytest.raises(EvalContractError) as exc_line:
        read_jsonl(contract_err_path, parse_gt_record)
    assert exc_line.value.path == "line 2: split"

    json_err_path = tmp_path / "broken_json.jsonl"
    json_err_path.write_text(f"{valid_line}\n{{broken\n", encoding="utf-8")
    with pytest.raises(EvalContractError) as exc_json:
        read_jsonl(json_err_path, parse_gt_record)
    assert exc_json.value.path.startswith("line 2")

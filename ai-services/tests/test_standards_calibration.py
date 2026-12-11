"""Unit test cho E6 calibration_v3: ROM, ROC, ánh xạ C7, proposals và cập nhật provenance (PSTD-10)."""

from __future__ import annotations

import copy
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

import app.eval.calibrate as calibrate
from app.eval.pose_accuracy.metrics_schema import METRICS_SCHEMA, parse_metrics
from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import SW12
from app.eval.pose_data.records import GT_SCHEMA, GtRecord, parse_gt_record
from app.eval.standards.calibration_roc import ROC_TASKS, UNCOVERED_EC3D_LABELS
from app.eval.standards.calibration_v3 import CalibrationInputs, build_proposals
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.proposals import (
    PROPOSALS_SCHEMA,
    apply_proposals_to_provenance,
    parse_proposals,
    write_proposals,
)
from app.eval.standards.provenance import parse_provenance
from app.eval.standards.provenance_init import ProvenanceInputs, init_provenance
from app.video_worker.geometry import round_half_up
from app.video_worker.rules import POSE_RULES_PATH, PoseRules, load_pose_rules

_DEFAULT_MODEL_ID = "blazepose-full@0.10.30+5134a3aad27a"
_RUN_ID = "20261211-e6-test"


def _make_knee_gt_joints(knee_angle_deg: float) -> list[list[float | int]]:
    """Dựng 12 khớp SW12 2D có góc `angle:hip-knee-ankle` chính xác bằng `knee_angle_deg`."""
    rad = math.radians(knee_angle_deg)
    hip_x, hip_y = 200.0, 150.0
    knee_x, knee_y = 200.0, 250.0
    ankle_x = knee_x + 100.0 * math.sin(rad)
    ankle_y = knee_y - 100.0 * math.cos(rad)
    by_name: dict[str, list[float | int]] = {
        "left_shoulder": [200.0, 60.0, 2],
        "right_shoulder": [210.0, 60.0, 2],
        "left_elbow": [200.0, 110.0, 2],
        "right_elbow": [210.0, 110.0, 2],
        "left_wrist": [200.0, 145.0, 2],
        "right_wrist": [210.0, 145.0, 2],
        "left_hip": [hip_x, hip_y, 2],
        "right_hip": [hip_x + 10.0, hip_y, 2],
        "left_knee": [knee_x, knee_y, 2],
        "right_knee": [knee_x + 10.0, knee_y, 2],
        "left_ankle": [ankle_x, ankle_y, 2],
        "right_ankle": [ankle_x + 10.0, ankle_y, 2],
    }
    return [by_name[name] for name in SW12]


def _make_penn_record(
    video_id: str,
    frame_idx: int,
    knee_deg: float,
    split_view: tuple[str, str] = ("train", "side"),
) -> GtRecord:
    split, view = split_view
    return parse_gt_record({
        "schema": GT_SCHEMA,
        "dataset": "penn_action",
        "sample_id": f"penn:{video_id}:{frame_idx:06d}",
        "video_id": video_id,
        "frame_idx": frame_idx,
        "t_ms": frame_idx * 33,
        "image_path": f"extracted/penn_action/{video_id}/{frame_idx + 1:06d}.jpg",
        "width": 640,
        "height": 480,
        "joints": _make_knee_gt_joints(knee_deg),
        "bbox_xyxy": [120.0, 40.0, 340.0, 400.0],
        "action": "squat",
        "exercise_slug": "barbell-back-squat",
        "view": view,
        "split": split,
        "subject_id": None,
    })


def _build_penn_fixture() -> tuple[list[GtRecord], list[float], list[float]]:
    """Tạo 2 video squat side train (12 khung/video) cộng 1 video test và 1 video front bị loại."""
    angles_v1 = [170.0, 160.0, 150.0, 135.0, 120.0, 100.0, 85.0, 95.0, 115.0, 140.0, 160.0, 172.0]
    angles_v2 = [168.0, 155.0, 140.0, 125.0, 105.0, 88.0, 80.0, 92.0, 118.0, 142.0, 158.0, 170.0]
    records: list[GtRecord] = []
    # Đưa v2 trước v1 và đảo khung để kiểm tra sắp xếp theo (video_id, frame_idx).
    for idx in reversed(range(len(angles_v2))):
        records.append(_make_penn_record("vid_02", idx, angles_v2[idx]))
    for idx in reversed(range(len(angles_v1))):
        records.append(_make_penn_record("vid_01", idx, angles_v1[idx]))
    for idx in range(12):
        records.append(_make_penn_record("vid_test", idx, 15.0, ("test", "side")))
        records.append(_make_penn_record("vid_front", idx, 20.0, ("train", "front")))
    return records, angles_v1, angles_v2


def _squat_frame_3d(knee_deg: float, torso_tilt_deg: float) -> np.ndarray:
    """Dựng 1 khung SW12 3D trong mặt phẳng sagittal (z hướng lên, trái phía +x)."""
    knee_y, knee_z = 0.0, 0.50
    hip_y, hip_z = 0.0, 0.94
    knee_rad = math.radians(knee_deg)
    ankle_y = knee_y + 0.44 * math.sin(knee_rad)
    ankle_z = knee_z + 0.44 * math.cos(knee_rad)
    tilt_rad = math.radians(torso_tilt_deg)
    shoulder_y = hip_y + 0.50 * math.sin(tilt_rad)
    shoulder_z = hip_z + 0.50 * math.cos(tilt_rad)
    joints_yz = (
        (0.18, shoulder_y, shoulder_z),
        (0.20, shoulder_y + 0.10, shoulder_z - 0.22),
        (0.18, shoulder_y + 0.22, shoulder_z - 0.16),
        (0.12, hip_y, hip_z),
        (0.12, knee_y, knee_z),
        (0.12, ankle_y, ankle_z),
    )
    rows = [[sign * hx, yv, zv] for hx, yv, zv in joints_yz for sign in (1.0, -1.0)]
    return np.asarray(rows, dtype=np.float64)


def _plank_frame_3d(hip_angle_deg: float, torso_horiz_deg: float) -> np.ndarray:
    """Dựng 1 khung plank SW12 3D với góc vai-hông-cổ chân và độ nghiêng vai-hông theo ngang."""
    hip_y, hip_z = 0.0, 0.50
    torso_rad = math.radians(torso_horiz_deg)
    shoulder_y = hip_y + 0.50 * math.cos(torso_rad)
    shoulder_z = hip_z - 0.50 * math.sin(torso_rad)
    ankle_theta = -torso_rad - math.radians(hip_angle_deg)
    ankle_y = hip_y + 0.85 * math.cos(ankle_theta)
    ankle_z = hip_z + 0.85 * math.sin(ankle_theta)
    knee_y, knee_z = 0.5 * (hip_y + ankle_y), 0.5 * (hip_z + ankle_z)
    joints_yz = (
        (0.18, shoulder_y, shoulder_z),
        (0.18, shoulder_y, shoulder_z - 0.25),
        (0.18, shoulder_y + 0.20, shoulder_z - 0.25),
        (0.12, hip_y, hip_z),
        (0.12, knee_y, knee_z),
        (0.12, ankle_y, ankle_z),
    )
    rows = [[sign * hx, yv, zv] for hx, yv, zv in joints_yz for sign in (1.0, -1.0)]
    return np.asarray(rows, dtype=np.float64)


def _lunge_frame_3d(left_knee_deg: float, right_knee_deg: float) -> np.ndarray:
    """Dựng 1 khung lunge 3D với hai góc gối trái/phải khác nhau."""
    combined = _squat_frame_3d(left_knee_deg, 10.0).copy()
    combined[1::2] = _squat_frame_3d(right_knee_deg, 10.0)[1::2]
    return combined


def _make_seq3d(
    seq_id: str, meta: tuple[str, str, str, str, str], frames: list[np.ndarray]
) -> Sequence3D:
    act, slug, subject, label_name, split = meta
    return Sequence3D(
        sequence_id=seq_id,
        act=act,
        exercise_slug=slug,
        subject_id=subject,
        label="1" if label_name == "correct" else "4",
        label_name=label_name,
        split=split,
        fps=30.0,
        joints3d=np.stack(frames, axis=0),
    )


def _squat_train_for_subject(sub: str, idx: int) -> list[Sequence3D]:
    return [
        _make_seq3d(
            f"ec3d:SQUAT:{sub}:1:{idx}",
            ("SQUAT", "barbell-back-squat", sub, "correct", "train"),
            [_squat_frame_3d(165.0, 15.0), _squat_frame_3d(82.0 + 2.0 * idx, 20.0 + idx)],
        ),
        _make_seq3d(
            f"ec3d:SQUAT:{sub}:4:{idx}",
            ("SQUAT", "barbell-back-squat", sub, "not_low_enough", "train"),
            [_squat_frame_3d(165.0, 15.0), _squat_frame_3d(128.0 + 3.0 * idx, 20.0)],
        ),
        _make_seq3d(
            f"ec3d:SQUAT:{sub}:5:{idx}",
            ("SQUAT", "barbell-back-squat", sub, "front_bent", "train"),
            [_squat_frame_3d(165.0, 15.0), _squat_frame_3d(90.0, 58.0 + 3.0 * idx)],
        ),
    ]


def _lunge_and_plank_for_subject(sub: str, idx: int) -> list[Sequence3D]:
    return [
        _make_seq3d(
            f"ec3d:Lunges:{sub}:1:{idx}",
            ("Lunges", "walking-lunge", sub, "correct", "train"),
            [_lunge_frame_3d(160.0, 155.0), _lunge_frame_3d(140.0, 88.0 + 2.0 * idx)],
        ),
        _make_seq3d(
            f"ec3d:Lunges:{sub}:4:{idx}",
            ("Lunges", "walking-lunge", sub, "not_low_enough", "train"),
            [_lunge_frame_3d(160.0, 155.0), _lunge_frame_3d(150.0, 132.0 + 2.0 * idx)],
        ),
        _make_seq3d(
            f"ec3d:Plank:{sub}:1:{idx}",
            ("Plank", "plank", sub, "correct", "train"),
            [_plank_frame_3d(176.0, 6.0 + idx)],
        ),
        _make_seq3d(
            f"ec3d:Plank:{sub}:7:{idx}",
            ("Plank", "plank", sub, "arched_back", "train"),
            [_plank_frame_3d(142.0 + 2.0 * idx, 8.0)],
        ),
        _make_seq3d(
            f"ec3d:Plank:{sub}:8:{idx}",
            ("Plank", "plank", sub, "hunch_back", "train"),
            [_plank_frame_3d(152.0, 32.0 + 2.0 * idx)],
        ),
    ]


def _build_ec3d_train_sequences() -> list[Sequence3D]:
    seqs: list[Sequence3D] = []
    for idx, sub in enumerate(("Hugues", "Isinsu", "Sena")):
        seqs.extend(_squat_train_for_subject(sub, idx))
        seqs.extend(_lunge_and_plank_for_subject(sub, idx))
    return seqs


def _build_vidit_test_sequences() -> list[Sequence3D]:
    return [
        _make_seq3d(
            "ec3d:SQUAT:Vidit:1:0",
            ("SQUAT", "barbell-back-squat", "Vidit", "correct", "test"),
            [_squat_frame_3d(178.0, 85.0)],
        ),
        _make_seq3d(
            "ec3d:SQUAT:Vidit:4:0",
            ("SQUAT", "barbell-back-squat", "Vidit", "not_low_enough", "test"),
            [_squat_frame_3d(25.0, 5.0)],
        ),
        _make_seq3d(
            "ec3d:SQUAT:Vidit:5:0",
            ("SQUAT", "barbell-back-squat", "Vidit", "front_bent", "test"),
            [_squat_frame_3d(90.0, 2.0)],
        ),
    ]


def _fake_c7_angles() -> list[dict[str, Any]]:
    return [
        {
            "measurement": "angle:hip-knee-ankle",
            "exercises": ["barbell-back-squat", "goblet-squat", "walking-lunge"],
            "view": "side",
            "n": 40,
            "mae": 4.6,
            "rmse": 5.1,
            "bias": 0.4,
            "sd": 3.0,
            "loa": [-5.48, 6.28],
            "mae_ci95": [3.5, 5.7],
            "coverage": 0.95,
            "fit": {"slope": 0.9, "intercept": 5.0, "r2": 0.97, "resid_sd": 1.8},
            "insufficient": False,
        },
        {
            "measurement": "angle:shoulder-hip-knee",
            "exercises": ["barbell-back-squat"],
            "view": "side",
            "n": 2,
            "mae": None,
            "rmse": None,
            "bias": None,
            "sd": None,
            "loa": None,
            "mae_ci95": None,
            "coverage": None,
            "fit": {"slope": None, "intercept": None, "r2": None, "resid_sd": None},
            "insufficient": True,
        },
    ]


def _make_fake_c7_metrics(*, condition: str = "clean") -> dict[str, Any]:
    ci_ok = {"value": 0.9, "lo": 0.85, "hi": 0.95}
    pck_norm = {"0.05": ci_ok, "0.1": ci_ok, "0.2": ci_ok}
    per_joint = {joint: 0.9 for joint in SW12}
    nme_per_joint = {joint: 0.05 for joint in SW12}
    nme_ci = {"value": 0.05, "lo": 0.04, "hi": 0.06}
    return parse_metrics({
        "schema": METRICS_SCHEMA,
        "model_id": _DEFAULT_MODEL_ID,
        "dataset": "penn_action",
        "split": "test",
        "condition": condition,
        "protocol": "full_frame",
        "n_videos": 4,
        "n_frames": 40,
        "n_excluded_torso": 0,
        "detection_rate": ci_ok,
        "pck": {"torso": pck_norm, "bbox": pck_norm},
        "pck_detected": {"torso": pck_norm, "bbox": pck_norm},
        "pck_fliptol": {"torso": pck_norm, "bbox": pck_norm},
        "n_flipped_frames": 0,
        "pdj": ci_ok,
        "pck_per_joint": {"torso": {"0.2": per_joint}, "bbox": {"0.2": per_joint}},
        "nme": {"torso": nme_ci, "bbox": nme_ci},
        "nme_per_joint": {"torso": nme_per_joint},
        "strata": [],
        "angles": _fake_c7_angles(),
        "latency_ms": {"p50": 10.0, "p95": 15.0, "mean": 11.0, "n": 30, "warmup_excluded": 10},
    })


def _find_item(proposals: dict[str, Any], slug: str, item_key: str, field: str) -> dict[str, Any]:
    matches = [
        item
        for item in proposals["items"]
        if item["exercise_slug"] == slug and item["item_key"] == item_key and item["field"] == field
    ]
    assert len(matches) == 1
    return matches[0]


def _load_real_rules() -> tuple[PoseRules, bytes]:
    return load_pose_rules(), POSE_RULES_PATH.read_bytes()


def _sample_proposals() -> tuple[PoseRules, bytes, dict[str, Any]]:
    rules, rules_bytes = _load_real_rules()
    penn_records, _, _ = _build_penn_fixture()
    proposals = build_proposals(CalibrationInputs(
        rules=rules,
        rules_bytes=rules_bytes,
        penn_records=penn_records,
        ec3d_sequences=_build_ec3d_train_sequences(),
        metrics=_make_fake_c7_metrics(),
        run_id=_RUN_ID,
    ))
    return rules, rules_bytes, proposals


@pytest.mark.tc("PSTD-10")
def test_build_proposals_penn_rom_calls_suggest_rep_thresholds_per_video(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rules, rules_bytes = _load_real_rules()
    penn_records, angles_v1, angles_v2 = _build_penn_fixture()
    calls: list[tuple[list[list[float]], Any, float]] = []
    real_fn = calibrate.suggest_rep_thresholds

    def _spy(series_list: Any, rule: Any, margin_deg: float = calibrate.DEFAULT_MARGIN_DEG) -> Any:
        calls.append(([list(series) for series in series_list], rule, margin_deg))
        return real_fn(series_list, rule, margin_deg)

    monkeypatch.setattr(calibrate, "suggest_rep_thresholds", _spy)
    proposals = build_proposals(CalibrationInputs(
        rules=rules,
        rules_bytes=rules_bytes,
        penn_records=penn_records,
        ec3d_sequences=_build_ec3d_train_sequences(),
        metrics=_make_fake_c7_metrics(),
        run_id=_RUN_ID,
    ))

    assert len(calls) == 1
    captured_series, captured_rule, captured_margin = calls[0]
    assert captured_rule == rules.exercises["barbell-back-squat"].rep
    assert captured_margin == calibrate.DEFAULT_MARGIN_DEG
    assert [len(captured_series), captured_series[0], captured_series[1]] == [
        2,
        pytest.approx(angles_v1, abs=1e-6),
        pytest.approx(angles_v2, abs=1e-6),
    ]
    rom = _find_item(proposals, "barbell-back-squat", "rep", "flexed_deg")["rom"]
    assert rom is not None
    assert (rom["n_videos"], rom["n_samples"]) == (2, len(angles_v1) + len(angles_v2))


@pytest.mark.tc("PSTD-10")
def test_build_proposals_c7_mapping_and_margin_exact() -> None:
    _, _, proposals = _sample_proposals()
    shallow = _find_item(proposals, "barbell-back-squat", "SQUAT_SHALLOW_DEPTH", "partial_deg")
    assert shallow["roc"] is not None
    expected_true = shallow["roc"]["youden"]["threshold"]
    assert expected_true == pytest.approx(128.0)
    assert shallow["true_value_suggested"] == pytest.approx(expected_true)
    # 0.9 * 128.0 + 5.0 = 120.2 -> round_half_up = 120.0; round_half_up(4.6) = 5.
    assert shallow["mapped_measured"] == round_half_up(0.9 * expected_true + 5.0)
    assert shallow["mapped_measured"] == 120.0
    assert shallow["margin_deg_suggested"] == 5
    assert "unmapped" not in shallow["notes"]


@pytest.mark.tc("PSTD-10")
def test_build_proposals_missing_fit_marks_unmapped() -> None:
    _, _, proposals = _sample_proposals()
    rounding = _find_item(proposals, "barbell-back-squat", "SQUAT_BACK_ROUNDING", "min_deg")
    assert rounding["roc"] is not None
    assert rounding["mapped_measured"] is None
    assert "unmapped" in rounding["notes"]


@pytest.mark.tc("PSTD-10")
def test_build_proposals_excludes_ec3d_test_split_vidit() -> None:
    rules, rules_bytes = _load_real_rules()
    train_seqs = _build_ec3d_train_sequences()
    metrics = _make_fake_c7_metrics()

    proposals_train = build_proposals(CalibrationInputs(
        rules=rules, rules_bytes=rules_bytes, penn_records=[],
        ec3d_sequences=train_seqs, metrics=metrics, run_id=_RUN_ID,
    ))
    proposals_with_test = build_proposals(CalibrationInputs(
        rules=rules, rules_bytes=rules_bytes, penn_records=[],
        ec3d_sequences=[*train_seqs, *_build_vidit_test_sequences()],
        metrics=metrics, run_id=_RUN_ID,
    ))

    assert proposals_with_test == proposals_train
    roc_data = _find_item(proposals_with_test, "barbell-back-squat", "SQUAT_SHALLOW_DEPTH", "partial_deg")["roc"]
    assert roc_data is not None
    assert "Vidit" not in roc_data["subjects"]
    assert roc_data["subjects"] == ["Hugues", "Isinsu", "Sena"]
    assert (roc_data["n_pos"], roc_data["n_neg"], roc_data["auc"]) == (3, 3, 1.0)


@pytest.mark.tc("PSTD-10")
def test_build_proposals_roc_tasks_and_approximate_plank_note() -> None:
    assert len(ROC_TASKS) == 6
    approx_tasks = [task for task in ROC_TASKS if task.approximate]
    assert [(t.item_key, t.positive_label) for t in approx_tasks] == [("PLANK_HIP_PIKE", "hunch_back")]

    _, _, proposals = _sample_proposals()
    pike = _find_item(proposals, "plank", "PLANK_HIP_PIKE", "max_deg")
    assert pike["roc"] is not None
    assert "gần đúng: hunch_back ↔ PLANK_HIP_PIKE" in pike["notes"]


@pytest.mark.tc("PSTD-10")
def test_build_proposals_lunge_rep_threshold_and_uncovered_labels() -> None:
    _, _, proposals = _sample_proposals()
    lunge_flex = _find_item(proposals, "walking-lunge", "rep", "flexed_deg")
    assert "walking-lunge chỉ hiệu chỉnh ngưỡng rep" in lunge_flex["notes"]
    assert lunge_flex["roc"]["youden"]["threshold"] == pytest.approx(132.0)
    expected_uncovered = [{"act": act, "label": label} for act, label in sorted(UNCOVERED_EC3D_LABELS)]
    assert proposals["uncovered"] == expected_uncovered


@pytest.mark.tc("PSTD-10")
def test_build_proposals_non_clean_condition_raises_config_error() -> None:
    rules, rules_bytes = _load_real_rules()
    with pytest.raises(EvalConfigError):
        build_proposals(CalibrationInputs(
            rules=rules, rules_bytes=rules_bytes, penn_records=[],
            ec3d_sequences=[], metrics=_make_fake_c7_metrics(condition="low_light"), run_id=_RUN_ID,
        ))


@pytest.mark.tc("PSTD-10")
def test_build_proposals_insufficient_rom_adds_note() -> None:
    rules, rules_bytes = _load_real_rules()
    short_penn = [_make_penn_record("vid_short", idx, 100.0 + idx) for idx in range(5)]
    proposals = build_proposals(CalibrationInputs(
        rules=rules, rules_bytes=rules_bytes, penn_records=short_penn,
        ec3d_sequences=[], metrics=_make_fake_c7_metrics(), run_id=_RUN_ID,
    ))
    rep_item = _find_item(proposals, "barbell-back-squat", "rep", "flexed_deg")
    assert rep_item["rom"] is None
    assert "rom: insufficient" in rep_item["notes"]


@pytest.mark.tc("PSTD-10")
def test_proposals_write_determinism(tmp_path: Path) -> None:
    _, _, proposals = _sample_proposals()
    assert proposals["schema"] == PROPOSALS_SCHEMA
    assert parse_proposals(proposals) == proposals

    dir_a, dir_b = tmp_path / "run_a", tmp_path / "run_b"
    paths_a = write_proposals(proposals, dir_a)
    paths_b = write_proposals(proposals, dir_b)
    assert [p.name for p in paths_a] == ["proposals.json", "proposals.md"]
    assert [p.name for p in paths_b] == ["proposals.json", "proposals.md"]
    assert (dir_a / "proposals.json").read_bytes() == (dir_b / "proposals.json").read_bytes()
    assert (dir_a / "proposals.md").read_bytes() == (dir_b / "proposals.md").read_bytes()


@pytest.mark.tc("PSTD-10")
def test_proposals_written_json_valid_and_markdown_sections(tmp_path: Path) -> None:
    _, _, proposals = _sample_proposals()
    write_proposals(proposals, tmp_path)
    reloaded = json.loads((tmp_path / "proposals.json").read_text(encoding="utf-8"))
    assert parse_proposals(reloaded) == proposals
    md_text = (tmp_path / "proposals.md").read_text(encoding="utf-8")
    assert "Nhãn chưa bao phủ" in md_text
    assert "chưa có số liệu" in md_text


@pytest.mark.tc("PSTD-10")
def test_parse_proposals_invalid_fields_raise_contract_error_with_path() -> None:
    _, _, proposals = _sample_proposals()
    bad_margin = copy.deepcopy(proposals)
    bad_margin["items"][0]["margin_deg_suggested"] = 25.0
    with pytest.raises(EvalContractError) as exc_margin:
        parse_proposals(bad_margin)
    assert exc_margin.value.path == "items[0].margin_deg_suggested"

    bad_level = copy.deepcopy(proposals)
    bad_level["items"][0]["evidence_level_suggested"] = "D"
    with pytest.raises(EvalContractError) as exc_level:
        parse_proposals(bad_level)
    assert exc_level.value.path == "items[0].evidence_level_suggested"


@pytest.mark.tc("PSTD-10")
def test_apply_proposals_to_provenance_and_pose_rules_bytes_unchanged(tmp_path: Path) -> None:
    rules, rules_bytes_before, proposals = _sample_proposals()
    write_proposals(proposals, tmp_path / "out")

    base_prov = init_provenance(ProvenanceInputs(
        rules=rules, rules_bytes=rules_bytes_before,
        literature=None, existing=None, accessed="2026-12-11",
    ))
    base_prov["exercises"]["barbell-back-squat"]["items"]["SQUAT_SHALLOW_DEPTH"]["status"] = "reviewed"
    snapshot = copy.deepcopy(base_prov)

    updated = apply_proposals_to_provenance(base_prov, proposals)
    assert base_prov == snapshot
    parsed = parse_provenance(updated, rules)

    shallow = parsed.exercises["barbell-back-squat"].items["SQUAT_SHALLOW_DEPTH"]
    assert shallow.calibration is not None and shallow.calibration.method == "roc_youden"
    assert (shallow.evidence_level, shallow.status, shallow.margin_deg_suggested) == ("A", "reviewed", 5.0)

    squat_rep = parsed.exercises["barbell-back-squat"].items["rep"]
    assert squat_rep.calibration is not None and squat_rep.calibration.method == "rom_percentile"
    assert (squat_rep.evidence_level, squat_rep.status) == ("B", "draft")
    assert POSE_RULES_PATH.read_bytes() == rules_bytes_before

"""Integration/unit test cho CLI `python -m app.eval.standards`, provenance thật và quét AST (PSTD-03, PSTD-12)."""

from __future__ import annotations

import ast
import hashlib
import json
import os
import pickle
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_accuracy.metrics_schema import METRICS_SCHEMA, parse_metrics
from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import SW12
from app.eval.pose_data.records import GT_SCHEMA, parse_gt_record, write_jsonl
from app.eval.standards.cli import (
    DEFAULT_PROVENANCE_PATH,
    EXIT_CHECK_FAILED,
    EXIT_CONFIG_ERROR,
    EXIT_OK,
    main,
)
from app.eval.standards.cli_io import (
    parse_int_csv,
    parse_positive_float_csv,
    parse_yaw_spec,
    read_sequences_jsonl,
    write_sequences_jsonl,
)
from app.eval.standards.ec3d import Sequence3D, load_ec3d, load_ec3d_map
from app.eval.standards.provenance import check_coverage, parse_provenance
from app.eval.standards.yaw_sim import synthetic_squat_sequences
from app.video_worker.rules import POSE_RULES_PATH, load_pose_rules

_FORBIDDEN_MODULE_IMPORTS = frozenset({
    "cv2",
    "ultralytics",
    "torch",
    "mediapipe",
    "matplotlib",
    "scipy",
})
_STANDARDS_PKG_DIR = Path(__file__).resolve().parents[1] / "app" / "eval" / "standards"


class _MaliciousPickle:
    """Payload pickle độc gọi `os.system` để kiểm CLI chặn trước khi nạp."""

    def __init__(self, command: str) -> None:
        self.command = command

    def __reduce__(self) -> tuple[object, tuple[str]]:
        return (os.system, (self.command,))


def _make_pose_frame(base: float) -> np.ndarray:
    joint_ids = np.arange(25, dtype=np.float64)
    return np.vstack([base + joint_ids, base + joint_ids + 0.1, base + joint_ids + 0.2])


def _write_synthetic_ec3d_pickle(path: Path) -> Path:
    rows = [
        (["SQUAT", "Hugues", "1", "1", "2"], 200.0),
        (["SQUAT", "Hugues", "1", "1", "1"], 100.0),
        (["SQUAT", "Hugues", "10", "1", "0"], 900.0),
        (["Lunges", "Isinsu", "4", "2", "0"], 400.0),
        (["Plank", "Sena", "7", "1", "0"], 500.0),
        (["SQUAT", "Vidit", "5", "3", "0"], 600.0),
    ]
    labels = np.array([row[0] for row in rows], dtype="<U16")
    poses = np.stack([_make_pose_frame(row[1]) for row in rows], axis=0)
    with path.open("wb") as handle:
        pickle.dump({"labels": labels, "poses": poses}, handle)
    return path


def _make_knee_gt_joints(knee_deg: float) -> list[list[float | int]]:
    rad = float(np.radians(knee_deg))
    hip_x, hip_y = 200.0, 150.0
    knee_x, knee_y = 200.0, 250.0
    ankle_x = knee_x + 100.0 * float(np.sin(rad))
    ankle_y = knee_y - 100.0 * float(np.cos(rad))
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


def _write_fake_penn_jsonl(path: Path) -> Path:
    angles = [170.0, 150.0, 120.0, 90.0, 125.0, 168.0]
    records = []
    for vid in ("vid_01", "vid_02"):
        for idx, deg in enumerate(angles):
            records.append(
                parse_gt_record({
                    "schema": GT_SCHEMA,
                    "dataset": "penn_action",
                    "sample_id": f"penn:{vid}:{idx:06d}",
                    "video_id": vid,
                    "frame_idx": idx,
                    "t_ms": idx * 33,
                    "image_path": f"extracted/penn_action/{vid}/{idx + 1:06d}.jpg",
                    "width": 640,
                    "height": 480,
                    "joints": _make_knee_gt_joints(deg),
                    "bbox_xyxy": [120.0, 40.0, 340.0, 400.0],
                    "action": "squat",
                    "exercise_slug": "barbell-back-squat",
                    "view": "side",
                    "split": "train",
                    "subject_id": None,
                })
            )
    write_jsonl(path, records)
    return path


def _fake_c7_angle_entry() -> dict[str, Any]:
    return {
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
    }


def _write_fake_c7_metrics(path: Path) -> Path:
    ci_ok = {"value": 0.9, "lo": 0.85, "hi": 0.95}
    pck_norm = {"0.05": ci_ok, "0.1": ci_ok, "0.2": ci_ok}
    per_joint = {joint: 0.9 for joint in SW12}
    nme_per_joint = {joint: 0.05 for joint in SW12}
    nme_ci = {"value": 0.05, "lo": 0.04, "hi": 0.06}
    payload = parse_metrics({
        "schema": METRICS_SCHEMA,
        "model_id": "blazepose-full@0.10.30+5134a3aad27a",
        "dataset": "penn_action",
        "split": "test",
        "condition": "clean",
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
        "angles": [_fake_c7_angle_entry()],
        "latency_ms": {"p50": 10.0, "p95": 15.0, "mean": 11.0, "n": 30, "warmup_excluded": 10},
    })
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def _iter_child_stmt_blocks(stmt: ast.stmt) -> list[list[ast.stmt]]:
    blocks: list[list[ast.stmt]] = []
    for attr in ("body", "orelse", "finalbody"):
        child = getattr(stmt, attr, None)
        if isinstance(child, list):
            blocks.append(child)
    for handler in getattr(stmt, "handlers", ()):
        blocks.append(handler.body)
    for case in getattr(stmt, "cases", ()):
        blocks.append(case.body)
    return blocks


def _collect_module_level_imports(tree: ast.Module) -> list[tuple[str, int]]:
    """Thu thập mọi import ở cấp module (kể cả trong if/try cấp module, bỏ thân hàm/lớp)."""
    found: list[tuple[str, int]] = []
    stack: list[list[ast.stmt]] = [tree.body]
    while stack:
        for stmt in stack.pop():
            if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                continue
            if isinstance(stmt, ast.Import):
                found.extend((alias.name.split(".")[0], stmt.lineno) for alias in stmt.names)
            elif isinstance(stmt, ast.ImportFrom) and stmt.module:
                found.append((stmt.module.split(".")[0], stmt.lineno))
            else:
                stack.extend(_iter_child_stmt_blocks(stmt))
    return found


def _expected_item_keys(rule: Any) -> set[str]:
    keys = {"hold"} if rule.mode == "isometric" else {"rep"}
    keys.update(check.mistake_code for check in rule.checks)
    if rule.rep is not None and rule.rep.partial_mistake_code is not None:
        keys.add(rule.rep.partial_mistake_code)
    return keys


@pytest.mark.tc("PSTD-03")
def test_real_provenance_file_valid_and_covers_all_pose_rules(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """File provenance thật hợp lệ, phủ đủ 15 bài, không item thừa và khớp SHA-256 bytes thô."""
    assert DEFAULT_PROVENANCE_PATH.is_file()
    rules = load_pose_rules(POSE_RULES_PATH)
    rules_bytes = POSE_RULES_PATH.read_bytes()
    raw_prov: dict[str, Any] = json.loads(DEFAULT_PROVENANCE_PATH.read_text(encoding="utf-8"))

    prov = parse_provenance(raw_prov, rules)
    actual_by_slug = {slug: set(prov.exercises[slug].items.keys()) for slug in rules.exercises}
    expected_by_slug = {slug: _expected_item_keys(rule) for slug, rule in rules.exercises.items()}

    assert len(prov.exercises) == 15
    assert prov.rules_sha256 == hashlib.sha256(rules_bytes).hexdigest()
    assert check_coverage(prov, rules, rules_bytes) == []
    assert actual_by_slug == expected_by_slug
    assert main(["check"]) == EXIT_OK
    assert "OK" in capsys.readouterr().out


@pytest.mark.tc("PSTD-12")
def test_cli_check_missing_item_returns_1_and_lists_missing(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """`check` trên provenance thiếu 1 item trả mã thoát 1 và in rõ tên item bị thiếu."""
    raw_prov: dict[str, Any] = json.loads(DEFAULT_PROVENANCE_PATH.read_text(encoding="utf-8"))
    del raw_prov["exercises"]["barbell-back-squat"]["items"]["SQUAT_BACK_ROUNDING"]
    bad_path = tmp_path / "missing-item.json"
    bad_path.write_text(json.dumps(raw_prov, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    exit_code = main(["check", "--provenance", str(bad_path)])
    output = capsys.readouterr().out

    assert exit_code == EXIT_CHECK_FAILED
    assert "barbell-back-squat.SQUAT_BACK_ROUNDING" in output


@pytest.mark.tc("PSTD-12")
def test_cli_check_contract_error_returns_1_and_missing_file_returns_2(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """`check` gặp lỗi contract trả exit 1; thiếu file provenance trả exit 2."""
    bad_contract = tmp_path / "bad-contract.json"
    bad_contract.write_text('{"version": 999}\n', encoding="utf-8")

    assert main(["check", "--provenance", str(bad_contract)]) == EXIT_CHECK_FAILED
    assert "version" in capsys.readouterr().out
    assert main(["check", "--provenance", str(tmp_path / "does-not-exist.json")]) == EXIT_CONFIG_ERROR


@pytest.mark.tc("PSTD-12")
def test_standards_package_ast_has_no_heavy_module_level_imports() -> None:
    """Quét AST mọi file `app/eval/standards/*.py`: không import gói nặng ở cấp module."""
    py_files = sorted(_STANDARDS_PKG_DIR.glob("*.py"))
    names = {path.name for path in py_files}
    assert {"__main__.py", "cli.py", "cli_io.py"}.issubset(names)

    violations: list[str] = []
    for path in py_files:
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for module_name, lineno in _collect_module_level_imports(tree):
            if module_name in _FORBIDDEN_MODULE_IMPORTS:
                violations.append(f"{path.name}:{lineno} imports {module_name}")

    assert violations == []


@pytest.mark.tc("PSTD-12")
def test_cli_inspect_ec3d_safe_and_malicious_pickles(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """`inspect-ec3d` in global và thống kê khi an toàn (exit 0); chặn pickle độc không thực thi (exit 2)."""
    safe_pkl = _write_synthetic_ec3d_pickle(tmp_path / "safe.pkl")
    assert main(["inspect-ec3d", "--raw", str(safe_pkl)]) == EXIT_OK
    safe_out = capsys.readouterr().out
    assert "numpy.ndarray" in safe_out
    assert "SQUAT" in safe_out
    assert "Hugues" in safe_out
    assert "1:correct" in safe_out

    sentinel = tmp_path / "pwned.txt"
    bad_pkl = tmp_path / "evil.pkl"
    with bad_pkl.open("wb") as handle:
        pickle.dump(_MaliciousPickle(f"touch {sentinel}"), handle)

    assert main(["inspect-ec3d", "--raw", str(bad_pkl)]) == EXIT_CONFIG_ERROR
    bad_out = capsys.readouterr().out
    assert "system" in bad_out
    assert not sentinel.exists()


def _sequence_meta(seq: Sequence3D) -> tuple[object, ...]:
    return (
        seq.sequence_id,
        seq.act,
        seq.exercise_slug,
        seq.subject_id,
        seq.label,
        seq.label_name,
        seq.split,
        seq.fps,
    )


@pytest.mark.tc("PSTD-12")
def test_cli_convert_ec3d_writes_jsonl_outside_repo_and_roundtrips(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """`convert-ec3d` ghi `gt/ec3d/sequences.jsonl` vào thư mục ngoài repo và đọc lại khớp nguyên vẹn."""
    raw_pkl = _write_synthetic_ec3d_pickle(tmp_path / "data_3D.pickle")
    data_dir = tmp_path / "public_data"
    data_dir.mkdir()

    assert main(["convert-ec3d", "--raw", str(raw_pkl), "--data-dir", str(data_dir)]) == EXIT_OK
    jsonl_path = data_dir / "gt" / "ec3d" / "sequences.jsonl"
    assert jsonl_path.is_file()
    assert str(jsonl_path) in capsys.readouterr().out

    expected = load_ec3d(raw_pkl, load_ec3d_map())
    loaded = read_sequences_jsonl(jsonl_path)
    assert [_sequence_meta(s) for s in loaded] == [_sequence_meta(s) for s in expected]
    assert all(np.allclose(a.joints3d, b.joints3d) for a, b in zip(loaded, expected, strict=True))


@pytest.mark.tc("PSTD-12")
def test_read_sequences_jsonl_raises_on_missing_and_invalid_line(tmp_path: Path) -> None:
    """Đọc JSONL `Sequence3D` thiếu file báo `EvalConfigError`, lỗi dòng báo `EvalContractError`."""
    with pytest.raises(EvalConfigError):
        read_sequences_jsonl(tmp_path / "missing.jsonl")

    bad_jsonl = tmp_path / "bad.jsonl"
    bad_jsonl.write_text('{"sequence_id": "x"}\n', encoding="utf-8")
    with pytest.raises(EvalContractError) as exc_info:
        read_sequences_jsonl(bad_jsonl)
    assert exc_info.value.path.startswith("line 1")


@pytest.mark.tc("PSTD-12")
def test_yaw_cli_argument_parsers_accept_valid_and_reject_invalid() -> None:
    """Kiểm parser `--yaw`, `--pitch`, `--max-err` với đầu vào hợp lệ và sai định dạng."""
    assert parse_yaw_spec("0:90:30") == (0, 30, 60, 90)
    assert parse_yaw_spec("0,15,45") == (0, 15, 45)
    assert parse_int_csv("0,15,30", "pitch") == (0, 15, 30)
    assert parse_positive_float_csv("5,10", "max-err") == (5.0, 10.0)

    for bad_yaw in ("90:0:5", "0:90:0", "0:90"):
        with pytest.raises(EvalConfigError):
            parse_yaw_spec(bad_yaw)
    with pytest.raises(EvalConfigError):
        parse_positive_float_csv("-5,10", "max-err")


@pytest.mark.tc("PSTD-12")
def test_cli_init_provenance_creates_valid_file_and_checks_missing_literature(
    tmp_path: Path,
) -> None:
    """`init-provenance` tạo file tạm hợp lệ và trả exit 2 khi `--literature` tường minh không tồn tại."""
    prov_out = tmp_path / "prov.json"
    assert main(["init-provenance", "--accessed", "2026-12-13", "--out", str(prov_out)]) == EXIT_OK
    assert prov_out.is_file()
    assert main(["check", "--provenance", str(prov_out)]) == EXIT_OK
    assert (
        main(["init-provenance", "--literature", str(tmp_path / "no-lit.json"), "--out", str(prov_out)])
        == EXIT_CONFIG_ERROR
    )


@pytest.mark.tc("PSTD-12")
def test_cli_yaw_sim_synthetic_and_sequences_filter(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """`yaw-sim --synthetic` tạo đủ 3 file CSV/MD; `--sequences` chỉ giữ nhãn `correct`."""
    yaw_dir = tmp_path / "yaw_out"
    code = main([
        "yaw-sim",
        "--synthetic",
        "--yaw",
        "0:90:30",
        "--pitch",
        "0,15",
        "--max-err",
        "5,10",
        "--out",
        str(yaw_dir),
    ])
    out_text = capsys.readouterr().out
    assert code == EXIT_OK
    assert (yaw_dir / "yaw_sim.csv").is_file()
    assert (yaw_dir / "ratio.csv").is_file()
    assert (yaw_dir / "yaw_sim.md").is_file()
    assert "max_yaw\t5\t0\t" in out_text

    bad_seq = Sequence3D(
        sequence_id="ec3d:SQUAT:Hugues:4:1",
        act="SQUAT",
        exercise_slug="barbell-back-squat",
        subject_id="Hugues",
        label="4",
        label_name="not_low_enough",
        split="train",
        fps=30.0,
        joints3d=synthetic_squat_sequences()[0].joints3d,
    )
    no_correct_jsonl = tmp_path / "no_correct.jsonl"
    write_sequences_jsonl(no_correct_jsonl, [bad_seq])
    assert main(["yaw-sim", "--sequences", str(no_correct_jsonl), "--out", str(yaw_dir)]) == EXIT_CONFIG_ERROR


@pytest.mark.tc("PSTD-12")
def test_cli_calibrate_updates_temp_provenance_without_touching_rules(tmp_path: Path) -> None:
    """`calibrate --update-provenance` xuất proposals, cập nhật provenance tạm và giữ nguyên `pose-rules.json`."""
    rules_before = POSE_RULES_PATH.read_bytes()
    prov_out = tmp_path / "prov.json"
    assert main(["init-provenance", "--accessed", "2026-12-13", "--out", str(prov_out)]) == EXIT_OK

    penn_jsonl = _write_fake_penn_jsonl(tmp_path / "penn_train.jsonl")
    ec3d_jsonl = tmp_path / "ec3d.jsonl"
    write_sequences_jsonl(ec3d_jsonl, synthetic_squat_sequences())
    metrics_json = _write_fake_c7_metrics(tmp_path / "metrics-clean.json")
    cal_dir = tmp_path / "cal_out"
    args = [
        "calibrate", "--penn-train", str(penn_jsonl), "--ec3d", str(ec3d_jsonl),
        "--metrics", str(metrics_json), "--out", str(cal_dir),
        "--update-provenance", "--provenance", str(prov_out),
    ]
    assert main(args) == EXIT_OK
    assert (cal_dir / "proposals.json").is_file()
    assert (cal_dir / "proposals.md").is_file()
    assert POSE_RULES_PATH.read_bytes() == rules_before
    assert main(["check", "--provenance", str(prov_out)]) == EXIT_OK


@pytest.mark.tc("PSTD-12")
def test_cli_cards_generates_markdown_file(tmp_path: Path) -> None:
    """`cards` sinh tài liệu thẻ luật Markdown chứa tiêu đề và các bài tập."""
    cards_md = tmp_path / "cards.md"
    assert main(["cards", "--out", str(cards_md)]) == EXIT_OK
    cards_text = cards_md.read_text(encoding="utf-8")
    assert "# Bộ tiêu chuẩn bài tập" in cards_text
    assert "### barbell-back-squat" in cards_text


@pytest.mark.tc("PSTD-12")
def test_module_entrypoint_check_exits_zero() -> None:
    """Gọi trực tiếp `python -m app.eval.standards check` trả mã thoát 0."""
    ai_services_dir = _STANDARDS_PKG_DIR.parents[2]
    completed = subprocess.run(
        [sys.executable, "-m", "app.eval.standards", "check"],
        cwd=ai_services_dir,
        capture_output=True,
        text=True,
        check=False,
    )
    assert completed.returncode == EXIT_OK
    assert "OK" in completed.stdout

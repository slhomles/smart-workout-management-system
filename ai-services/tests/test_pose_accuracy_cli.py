"""Test cho báo cáo JSON/CSV/Markdown/PNG, score/compare, CLI và kiểm AST/mạng (PKEV-11, PKEV-14)."""

import ast
import csv
import json
import sys
import types
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from PIL import Image

import app.eval.pose_accuracy as pose_accuracy_pkg
from app.eval.pose_accuracy import cli
from app.eval.pose_accuracy.manifest import GitState, ManifestEnv
from app.eval.pose_accuracy.metrics_keypoint import ScoreOptions
from app.eval.pose_accuracy.metrics_schema import COMPARE_METRICS, parse_compare, parse_metrics
from app.eval.pose_accuracy.predictions import pred_file_name, run_dir, write_predictions
from app.eval.pose_accuracy.report import metrics_file_name, round_floats
from app.eval.pose_accuracy.runners import RunnerOutput
from app.eval.pose_accuracy.scoring import ScoreRequest, score_run
from app.eval.pose_data.paths import dataset_dirs
from app.eval.pose_data.records import GtRecord, write_jsonl
from tests.pose_accuracy_fixtures import (
    make_gt,
    make_pred,
    pred_joints_from_gt,
    torso_100_gt_joints,
)

HEAVY_TOP_LEVEL_ROOTS: frozenset[str] = frozenset(
    {"mediapipe", "ultralytics", "torch", "cv2", "matplotlib", "scipy"}
)
MODEL_BLAZE = "blazepose-full@0.10.14+5134a3aad27a"
MODEL_YOLO = "yolov8n-pose@8.2.0+abcdef012345"
RUN_ID = "20261213-e1"
FIXED_TIME = datetime(2026, 12, 13, 8, 0, 0, tzinfo=timezone.utc)


def _squat_gt_joints(knee_dx: float) -> list[tuple[float, float, int]]:
    return torso_100_gt_joints(
        {
            "left_knee": (100.0 + knee_dx, 260.0, 2),
            "right_knee": (160.0 + knee_dx, 260.0, 2),
            "left_ankle": (100.0, 340.0, 2),
            "right_ankle": (160.0, 340.0, 2),
        }
    )


def _build_synthetic_gt(data_dir: Path, with_images: bool = False) -> list[GtRecord]:
    specs = [
        ("0001", 0, 0.0),
        ("0001", 1, 20.0),
        ("0002", 0, 40.0),
        ("0002", 1, 60.0),
    ]
    records = [
        make_gt(_squat_gt_joints(knee_dx), video_id=vid, frame_idx=idx)
        for vid, idx, knee_dx in specs
    ]
    gt_path = dataset_dirs(data_dir, "penn_action").gt_file("test")
    write_jsonl(gt_path, records)
    if with_images:
        _write_synthetic_images(data_dir, records)
    return records


def _write_synthetic_images(data_dir: Path, records: list[GtRecord]) -> None:
    for rec in records:
        img_path = data_dir / rec.image_path
        img_path.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (rec.width, rec.height), color=(90, 120, 150)).save(img_path, format="JPEG")


def _write_two_pred_files(data_dir: Path, records: list[GtRecord]) -> tuple[Path, Path]:
    preds_a = [
        make_pred(
            gt,
            pred_joints_from_gt(gt.joints, offsets={"left_knee": (2.0, 0.0)}),
            run_id=RUN_ID,
            model_id=MODEL_BLAZE,
            condition="clean",
            protocol="full_frame",
            latency_ms=12.0 + idx,
        )
        for idx, gt in enumerate(records)
    ]
    preds_b = [
        make_pred(
            gt,
            pred_joints_from_gt(gt.joints, offsets={"left_knee": (8.0, 4.0)}),
            run_id=RUN_ID,
            model_id=MODEL_YOLO,
            condition="low_light",
            protocol="full_frame",
            latency_ms=18.0 + idx,
        )
        for idx, gt in enumerate(records)
    ]
    rdir = run_dir(data_dir, RUN_ID)
    path_a = rdir / pred_file_name(MODEL_BLAZE, "clean", "full_frame")
    path_b = rdir / pred_file_name(MODEL_YOLO, "low_light", "full_frame")
    write_predictions(path_a, preds_a)
    write_predictions(path_b, preds_b)
    return path_a, path_b


def _fixed_env() -> ManifestEnv:
    return ManifestEnv(
        git_state=lambda: GitState(sha="0123456789abcdef", dirty=False),
        clock=lambda: FIXED_TIME,
    )


class _FakeAx:
    def plot(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def scatter(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def axhline(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def set_xlabel(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def set_ylabel(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def set_title(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def set_xticks(self, *_args: Any, **_kwargs: Any) -> None:
        pass

    def legend(self, *_args: Any, **_kwargs: Any) -> None:
        pass


class _FakeFig:
    def __init__(self, saved_paths: list[Path]) -> None:
        self._saved = saved_paths

    def tight_layout(self) -> None:
        pass

    def savefig(self, path: str | Path, **_kwargs: Any) -> None:
        target = Path(path)
        target.write_bytes(b"\x89PNG\r\n\x1a\nFAKE")
        self._saved.append(target)


def _install_fake_matplotlib(monkeypatch: pytest.MonkeyPatch) -> list[Path]:
    saved_paths: list[Path] = []
    mpl = types.ModuleType("matplotlib")
    pyplot = types.ModuleType("matplotlib.pyplot")
    setattr(mpl, "use", lambda _backend: None)
    setattr(pyplot, "subplots", lambda *_a, **_kw: (_FakeFig(saved_paths), _FakeAx()))
    setattr(pyplot, "close", lambda _fig: None)
    setattr(mpl, "pyplot", pyplot)
    monkeypatch.setitem(sys.modules, "matplotlib", mpl)
    monkeypatch.setitem(sys.modules, "matplotlib.pyplot", pyplot)
    return saved_paths


def _top_level_imports(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    found: list[str] = []

    def visit(node: ast.AST) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            if isinstance(child, ast.Import):
                found.extend(alias.name.split(".")[0] for alias in child.names)
            elif isinstance(child, ast.ImportFrom) and child.module:
                found.append(child.module.split(".")[0])
            visit(child)

    visit(tree)
    return found


class _FakeRunner:
    model_id = MODEL_BLAZE

    def __init__(self, joints: list[tuple[float, float, int]]) -> None:
        self._joints = np.array(
            [[x, y, 0.9 if v == 2 else 0.1] for x, y, v in joints],
            dtype=np.float64,
        )

    def start_video(self, _video_id: str) -> None:
        pass

    def predict(self, _image_rgb: np.ndarray, _t_ms: int | None) -> RunnerOutput:
        return RunnerOutput(joints=self._joints.copy(), latency_ms=5.0)


def _assert_score_outputs_valid(out_dir: Path) -> None:
    expected_metrics = [
        metrics_file_name(MODEL_BLAZE, "clean", "full_frame"),
        metrics_file_name(MODEL_YOLO, "low_light", "full_frame"),
    ]
    for name in expected_metrics:
        payload = json.loads((out_dir / name).read_text(encoding="utf-8"))
        assert parse_metrics(payload)["schema"] == "sw-metrics/v1"
    with (out_dir / "pck_per_joint.csv").open("r", encoding="utf-8") as handle:
        pck_rows = list(csv.reader(handle))
    with (out_dir / "angles.csv").open("r", encoding="utf-8") as handle:
        angle_rows = list(csv.reader(handle))
    assert pck_rows[0][0] == "model_id" and len(pck_rows) > 1
    assert angle_rows[0][0] == "model_id" and len(angle_rows) > 1
    assert (out_dir / "run-manifest.json").is_file()


def _assert_summary_tables_and_note(summary_text: str) -> None:
    required_headings = (
        "## Độ chính xác khớp",
        "## Sai số góc theo phép đo",
        "## Độ bền theo điều kiện",
        "## Độ trễ suy luận",
        "## Biểu đồ",
    )
    for heading in required_headings:
        assert heading in summary_text
    assert "matplotlib" in summary_text.lower()


@pytest.mark.tc("PKEV-11")
def test_score_run_without_matplotlib_is_deterministic_and_notes_missing_plots(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    records = _build_synthetic_gt(data_dir)
    _write_two_pred_files(data_dir, records)
    monkeypatch.setitem(sys.modules, "matplotlib", None)
    monkeypatch.setitem(sys.modules, "matplotlib.pyplot", None)

    options = ScoreOptions(n_boot=50, seed=0)
    out1, out2 = tmp_path / "out1", tmp_path / "out2"
    res1 = score_run(ScoreRequest(data_dir, RUN_ID, out1, options, ("score",), _fixed_env()))
    score_run(ScoreRequest(data_dir, RUN_ID, out2, options, ("score",), _fixed_env()))

    assert res1.plot_outcome.has_matplotlib is False
    assert list(out1.glob("*.png")) == []
    _assert_score_outputs_valid(out1)
    _assert_summary_tables_and_note((out1 / "summary.md").read_text(encoding="utf-8"))

    names1 = sorted(p.name for p in out1.iterdir())
    names2 = sorted(p.name for p in out2.iterdir())
    assert names1 == names2
    for name in names1:
        assert (out1 / name).read_bytes() == (out2 / name).read_bytes()


@pytest.mark.tc("PKEV-11")
def test_score_run_with_fake_matplotlib_renders_pck_and_bland_altman_pngs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    records = _build_synthetic_gt(data_dir)
    _write_two_pred_files(data_dir, records)
    _install_fake_matplotlib(monkeypatch)

    out_dir = tmp_path / "out_plots"
    result = score_run(
        ScoreRequest(data_dir, RUN_ID, out_dir, ScoreOptions(n_boot=30, seed=0), (), _fixed_env())
    )
    png_names = sorted(p.name for p in out_dir.glob("*.png"))
    summary_text = (out_dir / "summary.md").read_text(encoding="utf-8")

    assert result.plot_outcome.has_matplotlib is True
    assert "pck-curve.png" in png_names
    assert any(name.startswith("bland-altman-") for name in png_names)
    for png_name in png_names:
        assert png_name in summary_text


@pytest.mark.tc("PKEV-14")
def test_pose_accuracy_package_has_no_heavy_top_level_imports() -> None:
    pkg_dir = Path(pose_accuracy_pkg.__file__).parent
    py_files = sorted(pkg_dir.glob("*.py"))
    assert len(py_files) >= 15
    offenders = {
        path.name: [mod for mod in _top_level_imports(path) if mod in HEAVY_TOP_LEVEL_ROOTS]
        for path in py_files
    }
    assert {name: mods for name, mods in offenders.items() if mods} == {}


@pytest.mark.tc("PKEV-14")
def test_cli_predict_and_score_make_no_network_calls(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _forbid_network(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("cấm gọi mạng")

    monkeypatch.setattr(urllib.request, "urlopen", _forbid_network)
    monkeypatch.setattr(urllib.request, "urlretrieve", _forbid_network)
    monkeypatch.setitem(sys.modules, "matplotlib", None)
    monkeypatch.setitem(sys.modules, "matplotlib.pyplot", None)

    data_dir = tmp_path / "data"
    records = _build_synthetic_gt(data_dir, with_images=True)
    monkeypatch.setattr(cli, "build_runner", lambda _args: _FakeRunner(records[0].joints))

    predict_argv = [
        "predict", "--data-dir", str(data_dir), "--dataset", "penn_action",
        "--split", "test", "--runner", "blazepose", "--run-id", RUN_ID,
    ]
    out_dir = tmp_path / "report_out"
    score_argv = [
        "score", "--data-dir", str(data_dir), "--run-id", RUN_ID,
        "--out", str(out_dir), "--n-boot", "20",
    ]
    predict_rc = cli.main(predict_argv)
    score_rc = cli.main(score_argv)
    expected_pred = run_dir(data_dir, RUN_ID) / pred_file_name(MODEL_BLAZE, "clean", "full_frame")
    expected_metrics = out_dir / metrics_file_name(MODEL_BLAZE, "clean", "full_frame")

    assert predict_rc == cli.EXIT_OK
    assert score_rc == cli.EXIT_OK
    assert expected_pred.is_file()
    assert expected_metrics.is_file()


@pytest.mark.parametrize("metric", COMPARE_METRICS)
def test_cli_compare_writes_valid_schema_without_absolute_paths(
    tmp_path: Path, metric: str
) -> None:
    data_dir = tmp_path / "data"
    records = _build_synthetic_gt(data_dir)
    path_a, path_b = _write_two_pred_files(data_dir, records)
    out_json = tmp_path / f"compare-{metric.replace('@', '_')}.json"

    rc = cli.main(
        [
            "compare",
            "--data-dir",
            str(data_dir),
            "--a",
            str(path_a),
            "--b",
            str(path_b),
            "--metric",
            metric,
            "--out",
            str(out_json),
            "--n-boot",
            "30",
            "--seed",
            "0",
        ]
    )
    raw_text = out_json.read_text(encoding="utf-8")
    parsed = parse_compare(json.loads(raw_text))

    assert rc == cli.EXIT_OK
    assert parsed["metric"] == metric
    assert parsed["n_pairs"] == 2
    assert str(tmp_path) not in raw_text


def test_cli_returns_exit_code_2_on_config_error_and_1_on_contract_error(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    records = _build_synthetic_gt(data_dir)
    missing_task_rc = cli.main(
        [
            "predict",
            "--data-dir",
            str(data_dir),
            "--dataset",
            "penn_action",
            "--split",
            "test",
            "--runner",
            "blazepose",
            "--run-id",
            RUN_ID,
        ]
    )
    bad_file = run_dir(data_dir, RUN_ID) / "pred-broken-clean-full_frame.jsonl"
    bad_file.parent.mkdir(parents=True, exist_ok=True)
    bad_file.write_text('{"schema": "wrong"}\n', encoding="utf-8")
    contract_rc = cli.main(
        [
            "score",
            "--data-dir",
            str(data_dir),
            "--run-id",
            RUN_ID,
            "--out",
            str(tmp_path / "bad_out"),
        ]
    )

    assert records
    assert missing_task_rc == cli.EXIT_CONFIG_ERROR
    assert contract_rc == cli.EXIT_CONTRACT_ERROR


def test_round_floats_normalizes_negative_zero_and_preserves_int_and_bool() -> None:
    sample = {
        "neg_zero": -0.00001,
        "pi": 3.1415926,
        "flag": True,
        "count": 7,
        "nested": (1.23456, None, "ok"),
    }
    rounded = round_floats(sample)
    assert rounded["neg_zero"] == 0.0
    assert str(rounded["neg_zero"]) == "0.0"
    assert rounded["pi"] == 3.1416
    assert rounded["flag"] is True
    assert type(rounded["count"]) is int
    assert rounded["nested"] == [1.2346, None, "ok"]

"""Test CLI chấm điểm, báo cáo tất định, không gọi mạng và quét AST (PRFE-11)."""

from __future__ import annotations

import ast
import csv
import json
import socket
import subprocess
import sys
import urllib.request
from collections.abc import Iterable, Sequence
from pathlib import Path

import pytest

from app.eval.pose_data.replay import REPLAY_SCHEMA, RepEvent, ReplayPrediction
from app.eval.pose_data.sequences import (
    SEQUENCE_LAYOUT,
    SEQUENCE_SCHEMA,
    LandmarkSequence,
    SequenceFrame,
    SequenceLabels,
    SequenceOrigin,
    write_sequence,
)
from app.eval.rep_form.cli import EXIT_CHECK_FAILED, EXIT_CONFIG_ERROR, EXIT_OK, main
from app.eval.rep_form.ec3d_synth import CANVAS_HEIGHT, CANVAS_WIDTH, EC3D_REP_COUNT, SYNTH_SOURCE
from app.eval.rep_form.export import sequence_file_name
from app.eval.rep_form.repcount import RepCountRecord, write_records_jsonl
from app.eval.rep_form.replay_io import replay_file_name, write_replay
from app.video_worker.analyzer import frame_time_ms

FAKE_SHA256 = "d" * 64
SQUAT_SLUG = "barbell-back-squat"
FORBIDDEN_TOP_LEVEL_IMPORTS: frozenset[str] = frozenset({
    "cv2",
    "ultralytics",
    "torch",
    "mediapipe",
    "matplotlib",
    "scipy",
})

REP_CSV_HEADER = ["pred", "class", "n_videos", "mae", "nmae", "obo", "exact"]
PARITY_CSV_HEADER = [
    "sequence_id",
    "exercise_slug",
    "status",
    "missing_side",
    "rep_count_ts",
    "rep_count_py",
    "is_rep_count_match",
    "start_offset_diffs_ms",
    "codes_ts",
    "codes_py",
    "jaccard",
    "is_same_rules",
]
FORM_CSV_HEADER = ["act", "code", "support", "tp", "fp", "fn", "precision", "recall", "f1"]


def _make_form_sequence(sequence_id: str, label_name: str, n_frames: int = 30) -> LandmarkSequence:
    frames = tuple(SequenceFrame(t_ms=frame_time_ms(idx, 30.0), landmarks=None) for idx in range(n_frames))
    return LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=SQUAT_SLUG,
        source=SYNTH_SOURCE,
        fps=30.0,
        width=CANVAS_WIDTH,
        height=CANVAS_HEIGHT,
        layout=SEQUENCE_LAYOUT,
        model_id=None,
        frames=frames,
        labels=SequenceLabels(
            rep_count=EC3D_REP_COUNT,
            rep_bounds_ms=None,
            dataset_mistakes=(label_name,),
            expected_codes=(),
        ),
        origin=SequenceOrigin(sequence_id, 0.0, 0.0, 0),
    )


def _make_rep_event(rep_no: int, start_offset_ms: int) -> RepEvent:
    return RepEvent(
        rep_no=rep_no,
        start_offset_ms=start_offset_ms,
        eccentric_ms=500,
        pause_bottom_ms=100,
        concentric_ms=500,
        pause_top_ms=100,
        min_joint_angle_deg=90.0,
        max_joint_angle_deg=170.0,
        is_full_rom=True,
    )


def _make_pred(
    sequence_id: str,
    engine: str,
    starts_ms: Sequence[int],
    mistake_counts: Sequence[tuple[str, int]],
) -> ReplayPrediction:
    events = tuple(_make_rep_event(idx + 1, start) for idx, start in enumerate(starts_ms))
    is_ts = engine == "ts"
    return ReplayPrediction(
        schema=REPLAY_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=SQUAT_SLUG,
        engine=engine,
        engine_version="0.3.0+v3" if is_ts else "0.1.0+raw",
        rules_sha256=FAKE_SHA256,
        rep_count=len(events),
        rep_events=events,
        evaluated_frames=30,
        mistake_counts=tuple(mistake_counts),
        count_unit="issues" if is_ts else "frames",
        partial_reps=0,
        hold_ms=None,
    )


def _write_side(directory: Path, preds: Sequence[ReplayPrediction]) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for pred in preds:
        write_replay(directory / replay_file_name(pred.sequence_id, pred.engine), pred)


def _build_fixture_dirs(root: Path) -> tuple[Path, Path, Path]:
    seqs_dir = root / "seqs"
    py_dir = root / "py"
    ts_dir = root / "ts"

    sequences = [
        _make_form_sequence("sq_ok", "correct"),
        _make_form_sequence("sq_shallow", "not_low_enough"),
        _make_form_sequence("sq_bent", "front_bent"),
        _make_form_sequence("sq_wide", "feet_too_wide"),
    ]
    for seq in sequences:
        write_sequence(seqs_dir / sequence_file_name(seq.sequence_id), seq)

    py_preds = [
        _make_pred("sq_ok", "py", [100], [("SQUAT_SHALLOW_DEPTH", 3)]),
        _make_pred("sq_shallow", "py", [120], [("SQUAT_SHALLOW_DEPTH", 5)]),
        _make_pred("sq_bent", "py", [100, 1100], [("SQUAT_BACK_ROUNDING", 4)]),
        _make_pred("sq_wide", "py", [150], []),
    ]
    ts_preds = [
        _make_pred("sq_ok", "ts", [100], []),
        _make_pred("sq_shallow", "ts", [100], [("SQUAT_SHALLOW_DEPTH", 1)]),
        _make_pred("sq_bent", "ts", [100], [("SQUAT_BACK_ROUNDING", 1)]),
    ]
    _write_side(py_dir, py_preds)
    _write_side(ts_dir, ts_preds)
    return seqs_dir, ts_dir, py_dir


def _run_all_three(seqs_dir: Path, ts_dir: Path, py_dir: Path, out_root: Path) -> tuple[Path, Path, Path]:
    reps_out = out_root / "reps"
    parity_out = out_root / "parity"
    form_out = out_root / "form"
    assert main([
        "score-reps",
        "--pred", str(ts_dir),
        "--pred", str(py_dir),
        "--gt", str(seqs_dir),
        "--out", str(reps_out),
    ]) == EXIT_OK
    assert main([
        "parity",
        "--a", str(ts_dir),
        "--b", str(py_dir),
        "--out", str(parity_out),
    ]) == EXIT_OK
    assert main([
        "score-form",
        "--pred", str(py_dir),
        "--sequences", str(seqs_dir),
        "--out", str(form_out),
    ]) == EXIT_OK
    return reps_out, parity_out, form_out


def _read_csv_header(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return next(csv.reader(handle))


def _matching_forbidden_roots(names: Iterable[str]) -> list[str]:
    matched: list[str] = []
    for name in names:
        root = name.split(".", 1)[0]
        if root in FORBIDDEN_TOP_LEVEL_IMPORTS:
            matched.append(root)
    return matched


def _find_top_level_heavy_imports(source: str) -> list[str]:
    tree = ast.parse(source)
    found: list[str] = []
    stack: list[ast.AST] = list(tree.body)
    while stack:
        node = stack.pop()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if isinstance(node, ast.Import):
            found.extend(_matching_forbidden_roots(alias.name for alias in node.names))
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            found.extend(_matching_forbidden_roots((node.module,)))
        else:
            stack.extend(ast.iter_child_nodes(node))
    return sorted(found)


@pytest.mark.tc("PRFE-11")
def test_cli_scoring_two_runs_produce_byte_identical_outputs(tmp_path: Path) -> None:
    seqs_dir, ts_dir, py_dir = _build_fixture_dirs(tmp_path)
    out1 = _run_all_three(seqs_dir, ts_dir, py_dir, tmp_path / "out1")
    out2 = _run_all_three(seqs_dir, ts_dir, py_dir, tmp_path / "out2")

    expected_names = (
        {"rep_metrics.json", "rep_metrics.csv", "rep_metrics.md"},
        {"parity.json", "parity.csv", "parity.md"},
        {"form_metrics.json", "form_per_code.csv", "form_metrics.md"},
    )
    for dir1, dir2, names in zip(out1, out2, expected_names, strict=True):
        files1 = {path.name for path in dir1.iterdir() if path.is_file()}
        files2 = {path.name for path in dir2.iterdir() if path.is_file()}
        assert files1 == names
        assert files2 == names
        for name in sorted(names):
            assert (dir1 / name).read_bytes() == (dir2 / name).read_bytes()


def _assert_no_path_leak(dirs: Sequence[Path], forbidden_text: str) -> None:
    leaked = [
        path.name
        for directory in dirs
        for path in directory.iterdir()
        if forbidden_text in path.read_text(encoding="utf-8")
    ]
    assert leaked == []


@pytest.mark.tc("PRFE-11")
def test_cli_scoring_json_outputs_match_fixture_metrics(tmp_path: Path) -> None:
    seqs_dir, ts_dir, py_dir = _build_fixture_dirs(tmp_path)
    reps_out, parity_out, form_out = _run_all_three(seqs_dir, ts_dir, py_dir, tmp_path / "out")

    rep_data = json.loads((reps_out / "rep_metrics.json").read_text(encoding="utf-8"))
    ts_m, py_m = rep_data["runs"][0]["metrics"], rep_data["runs"][1]["metrics"]
    assert (
        rep_data["gt"],
        rep_data["gt_kind"],
        [run["pred"] for run in rep_data["runs"]],
        (ts_m["n_videos"], ts_m["n_missing"], ts_m["mae"], ts_m["exact"]),
        (py_m["n_videos"], py_m["n_missing"], py_m["mae"], py_m["exact"]),
    ) == ("seqs", "c4_sequences", ["ts", "py"], (3, 1, 0.0, 1.0), (4, 0, 0.25, 0.75))

    parity_data = json.loads((parity_out / "parity.json").read_text(encoding="utf-8"))
    assert (
        parity_data["a"],
        parity_data["b"],
        parity_data["n_sequences"],
        parity_data["n_compared"],
        parity_data["n_missing_ts"],
        len(parity_data["known_differences"]),
    ) == ("ts", "py", 4, 3, 1, 5)

    form_data = json.loads((form_out / "form_metrics.json").read_text(encoding="utf-8"))
    assert (form_data["n_scored"], form_data["uncovered"]) == (
        3,
        [{"act": "SQUAT", "label": "feet_too_wide", "n_sequences": 1}],
    )


@pytest.mark.tc("PRFE-11")
def test_cli_scoring_csv_md_headers_and_no_tmp_path_leak(tmp_path: Path) -> None:
    seqs_dir, ts_dir, py_dir = _build_fixture_dirs(tmp_path)
    reps_out, parity_out, form_out = _run_all_three(seqs_dir, ts_dir, py_dir, tmp_path / "out")

    assert (
        _read_csv_header(reps_out / "rep_metrics.csv"),
        _read_csv_header(parity_out / "parity.csv"),
        _read_csv_header(form_out / "form_per_code.csv"),
    ) == (REP_CSV_HEADER, PARITY_CSV_HEADER, FORM_CSV_HEADER)

    parity_md = (parity_out / "parity.md").read_text(encoding="utf-8")
    assert "## Khác biệt đã biết (hạn chế)" in parity_md
    assert "| start_offset_diff_mean_ms | 6.7 |" in parity_md

    form_md = (form_out / "form_metrics.md").read_text(encoding="utf-8")
    assert "## Ma trận nhầm lẫn — SQUAT" in form_md
    assert "## Báo nhầm mỗi phút" in form_md

    _assert_no_path_leak((reps_out, parity_out, form_out), str(tmp_path))


@pytest.mark.tc("PRFE-11")
def test_score_reps_repcount_jsonl_gt_returns_expected_metrics(tmp_path: Path) -> None:
    _, _, py_dir = _build_fixture_dirs(tmp_path)
    gt_file = tmp_path / "test.jsonl"
    records = [
        RepCountRecord(
            video_id="sq_ok",
            video_path="video/test/sq_ok.mp4",
            action_type="squat",
            exercise_slug=SQUAT_SLUG,
            count=1,
            cycles=((0, 20),),
            split="test",
            count_mismatch=False,
        ),
        RepCountRecord(
            video_id="sq_bent",
            video_path="video/test/sq_bent.mp4",
            action_type="squat",
            exercise_slug=SQUAT_SLUG,
            count=2,
            cycles=((0, 10), (12, 24)),
            split="test",
            count_mismatch=False,
        ),
    ]
    write_records_jsonl(gt_file, records)

    out_dir = tmp_path / "reps_jsonl"
    code = main(["score-reps", "--pred", str(py_dir), "--gt", str(gt_file), "--out", str(out_dir)])
    assert code == EXIT_OK

    payload = json.loads((out_dir / "rep_metrics.json").read_text(encoding="utf-8"))
    assert (payload["gt"], payload["gt_kind"]) == ("test.jsonl", "repcount_records")
    py_m = payload["runs"][0]["metrics"]
    assert (py_m["n_videos"], py_m["n_missing"], py_m["mae"], py_m["exact"]) == (2, 0, 0.0, 1.0)


@pytest.mark.tc("PRFE-11")
def test_cli_scoring_commands_make_no_network_calls(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seqs_dir, ts_dir, py_dir = _build_fixture_dirs(tmp_path)

    def _deny_network(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("không được gọi mạng trong lúc đánh giá")

    monkeypatch.setattr(urllib.request, "urlopen", _deny_network)
    monkeypatch.setattr(socket.socket, "connect", _deny_network)

    _run_all_three(seqs_dir, ts_dir, py_dir, tmp_path / "offline")


@pytest.mark.tc("PRFE-11")
def test_rep_form_modules_ast_have_no_top_level_heavy_imports() -> None:
    rep_form_dir = Path(__file__).resolve().parents[1] / "app" / "eval" / "rep_form"
    py_files = sorted(rep_form_dir.glob("*.py"))
    names = {path.name for path in py_files}
    assert len(py_files) >= 12
    assert {"cli.py", "report.py"} <= names

    violations: dict[str, list[str]] = {}
    for path in py_files:
        found = _find_top_level_heavy_imports(path.read_text(encoding="utf-8"))
        if found:
            violations[path.name] = found
    assert violations == {}

    top_level_sample = "import cv2\nif True:\n    from torch.nn import Module\n"
    assert _find_top_level_heavy_imports(top_level_sample) == ["cv2", "torch"]

    lazy_sample = "def load_model():\n    import cv2\nasync def run():\n    from scipy import io\n"
    assert _find_top_level_heavy_imports(lazy_sample) == []


@pytest.mark.tc("PRFE-11")
def test_cli_import_and_help_in_subprocess_stay_lightweight() -> None:
    ai_services_dir = Path(__file__).resolve().parents[1]
    check_script = (
        "import json, sys, app.eval.rep_form.cli; "
        "heavy = {'cv2', 'ultralytics', 'torch', 'mediapipe', 'matplotlib', 'scipy'}; "
        "loaded = sorted({name.split('.', 1)[0] for name in sys.modules if name.split('.', 1)[0] in heavy}); "
        "sys.stdout.write(json.dumps(loaded))"
    )
    import_proc = subprocess.run(
        [sys.executable, "-c", check_script],
        cwd=ai_services_dir,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert import_proc.returncode == 0, import_proc.stderr
    assert json.loads(import_proc.stdout) == []

    help_proc = subprocess.run(
        [sys.executable, "-m", "app.eval.rep_form", "--help"],
        cwd=ai_services_dir,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert help_proc.returncode == 0, help_proc.stderr
    assert "score-reps" in help_proc.stdout
    assert "parity" in help_proc.stdout
    assert "score-form" in help_proc.stdout


@pytest.mark.tc("PRFE-11")
def test_cli_invalid_config_and_swapped_parity_return_expected_exit_codes(tmp_path: Path) -> None:
    seqs_dir, ts_dir, py_dir = _build_fixture_dirs(tmp_path)

    missing_pred = main([
        "score-reps", "--pred", str(tmp_path / "no_pred"), "--gt", str(seqs_dir), "--out", str(tmp_path / "o1"),
    ])
    assert missing_pred == EXIT_CONFIG_ERROR

    missing_gt = main([
        "score-reps", "--pred", str(py_dir), "--gt", str(tmp_path / "no_gt"), "--out", str(tmp_path / "o2"),
    ])
    assert missing_gt == EXIT_CONFIG_ERROR

    dup_a = tmp_path / "a" / "py"
    dup_b = tmp_path / "b" / "py"
    dup_a.mkdir(parents=True)
    dup_b.mkdir(parents=True)
    dup_pred = main([
        "score-reps",
        "--pred", str(dup_a),
        "--pred", str(dup_b),
        "--gt", str(seqs_dir),
        "--out", str(tmp_path / "o3"),
    ])
    assert dup_pred == EXIT_CONFIG_ERROR

    swapped_parity = main([
        "parity", "--a", str(py_dir), "--b", str(ts_dir), "--out", str(tmp_path / "o4"),
    ])
    assert swapped_parity == EXIT_CHECK_FAILED

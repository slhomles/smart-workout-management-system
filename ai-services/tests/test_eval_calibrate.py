"""Unit test cho hiệu chỉnh ngưỡng pose-rules và chỉ số độ chính xác rep (spec ai-pose-calibration)."""

from __future__ import annotations

import ast
import copy
import json
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
import pytest

import app.eval
from app.eval import calibrate
from app.eval.calibrate import (
    AngleStats,
    ExerciseCalibration,
    calibration_to_json_dict,
    compute_angle_stats,
    render_calibration_markdown,
    suggest_rep_thresholds,
)
from app.eval.report import (
    BenchmarkReport,
    ModeMetrics,
    VideoEvalRow,
    compute_rep_accuracy,
    render_markdown,
    to_json_dict,
)
from app.video_worker.rules import POSE_RULES_PATH, RepRule, load_pose_rules, validate_pose_rules
from tests.test_eval_utils import HEAVY_ROOTS, _top_level_imports
from tests.test_video_worker_rules import KP
from tests.test_video_worker_rules_v2 import V2_FIXTURE


def _metrics(reps: int) -> ModeMetrics:
    return ModeMetrics(
        reps=reps,
        full_rom_reps=reps,
        measured_frames=90,
        total_frames=100,
        correct_form_pct=85.0,
        overall_score=88.0,
        violations=(),
    )


def _row(sample_id: str, expected_reps: int | None, raw_reps: int, stab_reps: int) -> VideoEvalRow:
    return VideoEvalRow(
        sample_id=sample_id,
        exercise_slug="barbell-back-squat",
        condition="clean",
        fps=30.0,
        expected_reps=expected_reps,
        raw=_metrics(raw_reps),
        stabilized=_metrics(stab_reps),
        ms_per_frame=12.5,
    )


@pytest.mark.tc("ACAL-07")
def test_compute_rep_accuracy_with_labeled_rows_returns_mae_and_exact_match() -> None:
    rows = (
        _row("v1", 5, raw_reps=5, stab_reps=5),
        _row("v2", 5, raw_reps=5, stab_reps=5),
        _row("v3", 5, raw_reps=8, stab_reps=5),
        _row("v4", 5, raw_reps=2, stab_reps=6),
        _row("v_unlabeled", None, raw_reps=9, stab_reps=1),
    )

    result = compute_rep_accuracy(rows)

    assert result == {
        "labeled_cases": 4.0,
        "raw_mae": 1.5,
        "stabilized_mae": 0.25,
        "raw_exact_match_pct": 50.0,
        "stabilized_exact_match_pct": 75.0,
    }


@pytest.mark.tc("ACAL-08")
def test_compute_rep_accuracy_without_expected_reps_returns_zeros() -> None:
    expected_zero = {
        "labeled_cases": 0.0,
        "raw_mae": 0.0,
        "stabilized_mae": 0.0,
        "raw_exact_match_pct": 0.0,
        "stabilized_exact_match_pct": 0.0,
    }
    unlabeled_rows = (
        _row("v1", None, raw_reps=4, stab_reps=3),
        _row("v2", None, raw_reps=0, stab_reps=2),
    )

    assert compute_rep_accuracy(unlabeled_rows) == expected_zero
    assert compute_rep_accuracy(()) == expected_zero


@pytest.mark.tc("ACAL-09")
def test_render_markdown_and_to_json_dict_include_accuracy_when_labeled() -> None:
    labeled_rows = (
        _row("v1", 5, raw_reps=5, stab_reps=5),
        _row("v2", 5, raw_reps=7, stab_reps=6),
        _row("v3", None, raw_reps=9, stab_reps=1),
    )
    report = BenchmarkReport("yolov8n-pose.pt", None, True, labeled_rows, ())
    expected_accuracy = {
        "labeled_cases": 2.0,
        "raw_mae": 1.0,
        "stabilized_mae": 0.5,
        "raw_exact_match_pct": 50.0,
        "stabilized_exact_match_pct": 50.0,
    }

    md = render_markdown(report)
    payload = to_json_dict(report)
    unlabeled_report = BenchmarkReport("yolov8n-pose.pt", None, True, (_row("u1", None, 3, 3),), ())
    unlabeled_md = render_markdown(unlabeled_report)

    assert "| Video | Exercise |" in md
    assert "MAE Raw = `1.0` -> Stabilized = `0.5`" in md
    assert "Exact Match Raw = `50.0%` -> Stabilized = `50.0%`" in md
    assert payload["accuracy"] == compute_rep_accuracy(report.videos)
    assert json.loads(json.dumps(payload))["accuracy"] == expected_accuracy
    assert "Exact Match" not in unlabeled_md
    assert to_json_dict(unlabeled_report)["accuracy"]["labeled_cases"] == 0.0


def _rule(flexed: float, partial: float, extended: float) -> RepRule:
    return RepRule(
        joint=("shoulder", "elbow", "wrist"),
        start="extended",
        first_phase="eccentric",
        extended_deg=extended,
        flexed_deg=flexed,
        partial_deg=partial,
        partial_mistake_code=None,
    )


@pytest.mark.tc("ACAL-01")
def test_compute_angle_stats_with_outliers_filters_and_computes_percentiles() -> None:
    angles = [*np.linspace(75.0, 175.0, 100).tolist(), -5.0, 190.0, float("nan")]

    stats = compute_angle_stats(angles)

    assert stats == AngleStats(
        count=100,
        min_deg=75.0,
        p5=80.0,
        p10=85.0,
        p50=125.0,
        p90=165.0,
        p95=170.0,
        max_deg=175.0,
    )


@pytest.mark.tc("ACAL-02")
def test_compute_angle_stats_with_empty_or_non_finite_returns_none() -> None:
    assert compute_angle_stats([]) is None
    assert compute_angle_stats([float("nan"), float("nan")]) is None
    assert compute_angle_stats([float("inf"), float("-inf"), float("nan")]) is None
    assert compute_angle_stats([-1.0, 181.0]) is None


@pytest.mark.tc("ACAL-03")
def test_suggest_rep_thresholds_pushup_tight_rule_flags_adjustment() -> None:
    cycle = [*np.linspace(156.0, 72.0, 30).tolist(), *np.linspace(72.0, 156.0, 30).tolist()]
    series_list = [cycle, cycle]
    rule = _rule(flexed=90.0, partial=120.0, extended=160.0)

    suggestion = suggest_rep_thresholds(series_list, rule)

    assert suggestion is not None
    assert (
        suggestion.stats.count,
        suggestion.suggested_flexed,
        suggestion.suggested_partial,
        suggestion.suggested_extended,
    ) == (120, 85, 114, 143)
    assert suggestion.suggested_extended <= 155
    assert suggestion.suggested_flexed < suggestion.suggested_partial < suggestion.suggested_extended
    assert (suggestion.delta_flexed, suggestion.delta_extended) == (-5.0, -17.0)
    assert suggestion.needs_adjustment is True


@pytest.mark.tc("ACAL-04")
def test_suggest_rep_thresholds_squat_well_matched_rule_needs_no_adjustment() -> None:
    full = np.linspace(75.0, 175.0, 100).tolist()
    series_list = [full[:50], full[50:]]
    rule = _rule(flexed=90.0, partial=130.0, extended=160.0)

    suggestion = suggest_rep_thresholds(series_list, rule)

    assert suggestion is not None
    assert (
        suggestion.stats.count,
        suggestion.suggested_flexed,
        suggestion.suggested_partial,
        suggestion.suggested_extended,
    ) == (100, 90, 125, 160)
    assert (suggestion.delta_flexed, suggestion.delta_extended) == (0.0, 0.0)
    assert abs(suggestion.delta_flexed) < 5
    assert abs(suggestion.delta_extended) < 5
    assert suggestion.needs_adjustment is False


@pytest.mark.tc("ACAL-05")
def test_suggest_rep_thresholds_insufficient_samples_or_range_returns_none() -> None:
    rule = _rule(flexed=90.0, partial=120.0, extended=160.0)
    too_few_valid = [*np.linspace(60.0, 170.0, 14).tolist(), float("nan"), 200.0, -10.0]
    standing_still = np.linspace(165.0, 175.0, 60).tolist()

    assert suggest_rep_thresholds([too_few_valid], rule) is None
    assert suggest_rep_thresholds([standing_still], rule) is None
    assert suggest_rep_thresholds([], rule) is None


@pytest.mark.tc("ACAL-06")
def test_suggest_rep_thresholds_extreme_angles_clamps_safely_within_bounds() -> None:
    extreme_series = [[0.0] * 50 + [180.0] * 50]
    rule = _rule(flexed=90.0, partial=120.0, extended=160.0)

    zero_margin = suggest_rep_thresholds(extreme_series, rule, margin_deg=0.0)
    large_margin = suggest_rep_thresholds(extreme_series, rule, margin_deg=60.0)

    assert zero_margin is not None
    assert (
        zero_margin.suggested_flexed,
        zero_margin.suggested_partial,
        zero_margin.suggested_extended,
    ) == (5, 90, 175)
    assert 0 <= zero_margin.suggested_flexed < zero_margin.suggested_partial < zero_margin.suggested_extended <= 180

    assert large_margin is not None
    assert (
        large_margin.suggested_flexed,
        large_margin.suggested_partial,
        large_margin.suggested_extended,
    ) == (60, 90, 120)
    assert 0 <= large_margin.suggested_flexed < large_margin.suggested_partial < large_margin.suggested_extended <= 180

    assert suggest_rep_thresholds(extreme_series, rule, margin_deg=85.0) is None
    assert suggest_rep_thresholds(extreme_series, rule, margin_deg=200.0) is None


def _calibrations() -> list[ExerciseCalibration]:
    pushup_rule = _rule(flexed=90.0, partial=120.0, extended=150.0)
    pushup_cycle = [*np.linspace(156.0, 72.0, 30).tolist(), *np.linspace(72.0, 156.0, 30).tolist()]
    squat_rule = RepRule(
        joint=("hip", "knee", "ankle"),
        start="extended",
        first_phase="eccentric",
        extended_deg=160.0,
        flexed_deg=90.0,
        partial_deg=130.0,
        partial_mistake_code=None,
    )
    squat_angles = np.linspace(75.0, 175.0, 100).tolist()
    lunge_rule = RepRule(
        joint=("hip", "knee", "ankle"),
        start="extended",
        first_phase="eccentric",
        extended_deg=160.0,
        flexed_deg=100.0,
        partial_deg=130.0,
        partial_mistake_code=None,
    )
    lunge_angles = np.linspace(165.0, 175.0, 60).tolist()
    return [
        ExerciseCalibration(
            exercise_slug="push-up",
            rule=pushup_rule,
            suggestion=suggest_rep_thresholds([pushup_cycle, pushup_cycle], pushup_rule),
        ),
        ExerciseCalibration(
            exercise_slug="barbell-back-squat",
            rule=squat_rule,
            suggestion=suggest_rep_thresholds([squat_angles[:50], squat_angles[50:]], squat_rule),
        ),
        ExerciseCalibration(
            exercise_slug="walking-lunge",
            rule=lunge_rule,
            suggestion=suggest_rep_thresholds([lunge_angles], lunge_rule),
        ),
    ]


@pytest.mark.tc("ACAL-10")
def test_render_calibration_markdown_with_mixed_results_renders_table_and_status() -> None:
    results = _calibrations()
    assert results[0].suggestion is not None
    assert results[1].suggestion is not None
    assert (
        results[0].suggestion.needs_adjustment,
        results[1].suggestion.needs_adjustment,
        results[2].suggestion,
    ) == (True, False, None)

    markdown = render_calibration_markdown(results)

    expected_lines = [
        "# Smart Workout AI — Pose Threshold Calibration Report",
        "",
        "- **Margin:** `5.0°`",
        "- **Chế độ:** chỉ đọc & gợi ý, không tự sửa `shared/constants/pose-rules.json`",
        "",
        "| Exercise | Joint | Samples | p10 / p90 | Current F/P/E | Suggested F/P/E | ΔFlexed | ΔExtended | Status |",
        "|---|---|---:|---:|---|---|---:|---:|---|",
        "| `push-up` | `shoulder-elbow-wrist` | 120 | 80.4 / 147.6 | 90 / 120 / 150 | 85 / 114 / 143 | -5 | -7 | ADJUST |",
        "| `barbell-back-squat` | `hip-knee-ankle` | 100 | 85.0 / 165.0 | 90 / 130 / 160 | 90 / 125 / 160 | +0 | +0 | KEEP |",
        "| `walking-lunge` | `hip-knee-ankle` | - | - | 100 / 130 / 160 | - | - | - | INSUFFICIENT DATA |",
        "",
        "- **Tổng hợp:** 1 cần chỉnh, 1 giữ nguyên, 1 thiếu dữ liệu/biên độ",
    ]
    assert markdown.endswith("\n")
    assert markdown.splitlines() == expected_lines


@pytest.mark.tc("ACAL-10")
def test_calibration_to_json_dict_with_mixed_results_serializes_current_and_suggestion() -> None:
    results = _calibrations()

    payload = calibration_to_json_dict(results, margin_deg=5.0)
    exercises = payload["exercises"]
    pushup, squat, lunge = exercises

    assert payload["margin_deg"] == 5.0
    assert [e["exercise_slug"] for e in exercises] == [
        "push-up",
        "barbell-back-squat",
        "walking-lunge",
    ]
    assert pushup["joint"] == ["shoulder", "elbow", "wrist"]
    assert pushup["current"] == {"flexed_deg": 90.0, "partial_deg": 120.0, "extended_deg": 150.0}
    assert (
        pushup["suggestion"]["suggested_extended"],
        pushup["suggestion"]["needs_adjustment"],
        pushup["suggestion"]["stats"]["p90"],
    ) == (143, True, 147.6)
    assert (squat["suggestion"]["needs_adjustment"], lunge["suggestion"]) == (False, None)
    assert json.loads(json.dumps(payload)) == payload


@pytest.mark.tc("ACAL-10")
def test_render_calibration_markdown_with_empty_results_renders_empty_table_and_zero_summary() -> None:
    markdown = render_calibration_markdown([])
    lines = markdown.splitlines()

    assert markdown.endswith("\n")
    assert (
        "| Exercise | Joint | Samples | p10 / p90 | Current F/P/E | Suggested F/P/E | ΔFlexed | ΔExtended | Status |"
        in lines
    )
    assert "- **Tổng hợp:** 0 cần chỉnh, 0 giữ nguyên, 0 thiếu dữ liệu/biên độ" in lines


def _forbid_pose_model() -> Any:
    raise AssertionError("không được nạp YOLO")


def _cli_angle_series() -> dict[str, list[float]]:
    return {
        "push-up__a.mp4": [float(x) for x in np.linspace(72, 156, 30)],
        "push-up__b.mp4": [float(x) for x in np.linspace(75, 150, 20)],
        "barbell-back-squat__a.mp4": [float(x) for x in np.linspace(80, 170, 40)],
        "walking-lunge__a.mp4": [168.0 + (i % 3) for i in range(20)],
    }


def _write_cli_dataset(tmp_path: Path, videos: list[dict[str, Any]], skip_files: set[str] | None = None) -> Path:
    datasets = tmp_path / "datasets"
    pose_dir = datasets / "pose-references"
    pose_dir.mkdir(parents=True)
    (pose_dir / "manifest.json").write_text(json.dumps({"version": 1, "videos": videos}), encoding="utf-8")
    skipped = skip_files or set()
    for entry in videos:
        if entry["file"] not in skipped:
            (pose_dir / entry["file"]).write_bytes(b"mp4")
    return datasets


def _assert_cli_markdown(md: str, expected_md: str) -> None:
    lines = md.splitlines()
    rows = {line.split("`")[1]: line for line in lines if line.startswith("| `")}
    assert lines[0] == "# Smart Workout AI — Pose Threshold Calibration Report"
    assert "- **Margin:** `4.0°`" in lines
    assert (
        rows["push-up"].startswith("| `push-up` | `shoulder-elbow-wrist` | 50 | 80.5 / 146.2 |"),
        "| 85 / 114 / 142 |" in rows["push-up"],
        rows["barbell-back-squat"].startswith("| `barbell-back-squat` | `hip-knee-ankle` | 40 | 89.0 / 161.0 |"),
        "| 93 / 125 / 157 |" in rows["barbell-back-squat"],
        rows["walking-lunge"].endswith("| INSUFFICIENT DATA |"),
    ) == (True, True, True, True, True)
    assert md == expected_md


def _assert_cli_json(payload: dict[str, Any], expected_payload: dict[str, Any]) -> None:
    rules = load_pose_rules()
    exercises = {e["exercise_slug"]: e for e in payload["exercises"]}
    pu_s = exercises["push-up"]["suggestion"]
    sq_s = exercises["barbell-back-squat"]["suggestion"]
    slugs = ["push-up", "barbell-back-squat", "walking-lunge"]

    assert (payload["margin_deg"], [e["exercise_slug"] for e in payload["exercises"]]) == (4.0, slugs)
    assert (
        (pu_s["suggested_flexed"], pu_s["suggested_partial"], pu_s["suggested_extended"], pu_s["stats"]["count"]),
        (sq_s["suggested_flexed"], sq_s["suggested_partial"], sq_s["suggested_extended"], sq_s["stats"]["count"]),
        exercises["walking-lunge"]["suggestion"],
    ) == ((85, 114, 142, 50), (93, 125, 157, 40), None)
    expected_currents = {
        slug: {
            "flexed_deg": rules.exercises[slug].rep.flexed_deg,
            "partial_deg": rules.exercises[slug].rep.partial_deg,
            "extended_deg": rules.exercises[slug].rep.extended_deg,
        }
        for slug in slugs
    }
    assert {slug: exercises[slug]["current"] for slug in slugs} == expected_currents
    assert payload == expected_payload


def _cli_full_manifest() -> list[dict[str, Any]]:
    return [
        {"id": "pu1", "file": "push-up__a.mp4", "exercise_slug": "push-up", "expected_reps": 5},
        {"id": "sq1", "file": "barbell-back-squat__a.mp4", "exercise_slug": "barbell-back-squat"},
        {"id": "pu2", "file": "push-up__b.mp4", "exercise_slug": "push-up"},
        {"id": "gone", "file": "missing.mp4", "exercise_slug": "push-up"},
        {"id": "odd", "file": "unknown.mp4", "exercise_slug": "not-a-rule-slug"},
        {"id": "ln1", "file": "walking-lunge__a.mp4", "exercise_slug": "walking-lunge"},
    ]


def _expected_cli_calibrations(series_map: dict[str, list[float]]) -> list[ExerciseCalibration]:
    rules = load_pose_rules()
    grouped = (
        ("push-up", [series_map["push-up__a.mp4"], series_map["push-up__b.mp4"]]),
        ("barbell-back-squat", [series_map["barbell-back-squat__a.mp4"]]),
        ("walking-lunge", [series_map["walking-lunge__a.mp4"]]),
    )
    return [
        ExerciseCalibration(slug, rules.exercises[slug].rep, suggest_rep_thresholds(series, rules.exercises[slug].rep, 4.0))
        for slug, series in grouped
    ]


@pytest.mark.tc("ACAL-11")
def test_main_cli_with_output_files_writes_reports_without_modifying_pose_rules(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    datasets = _write_cli_dataset(tmp_path, _cli_full_manifest(), skip_files={"missing.mp4"})
    series_map = _cli_angle_series()
    calls: list[tuple[str, tuple[str, ...], float, int]] = []

    def fake_extract(video_path: Path, joint: tuple[str, ...], min_visibility: float, max_frames: int = 0) -> list[float]:
        calls.append((video_path.name, tuple(joint), min_visibility, max_frames))
        return series_map[video_path.name]

    monkeypatch.setattr(calibrate, "extract_rep_angles", fake_extract)
    monkeypatch.setattr(calibrate, "_pose_model", _forbid_pose_model)
    before = (POSE_RULES_PATH.read_bytes(), POSE_RULES_PATH.stat().st_mtime_ns)
    out_md, out_json = tmp_path / "out" / "calibration.md", tmp_path / "out" / "calibration.json"

    rc = calibrate.main([
        "--datasets-dir", str(datasets), "--margin-deg", "4.0", "--max-frames", "12",
        "--out-md", str(out_md), "--out-json", str(out_json),
    ])

    rules = load_pose_rules()
    expected_items = _expected_cli_calibrations(series_map)
    md, payload = out_md.read_text(encoding="utf-8"), json.loads(out_json.read_text(encoding="utf-8"))
    assert (rc, md) == (0, capsys.readouterr().out)
    assert calls == [
        ("push-up__a.mp4", rules.exercises["push-up"].rep.joint, rules.min_visibility, 12),
        ("barbell-back-squat__a.mp4", rules.exercises["barbell-back-squat"].rep.joint, rules.min_visibility, 12),
        ("push-up__b.mp4", rules.exercises["push-up"].rep.joint, rules.min_visibility, 12),
        ("walking-lunge__a.mp4", rules.exercises["walking-lunge"].rep.joint, rules.min_visibility, 12),
    ]
    _assert_cli_markdown(md, render_calibration_markdown(expected_items, 4.0))
    _assert_cli_json(payload, calibration_to_json_dict(expected_items, 4.0))
    assert (POSE_RULES_PATH.read_bytes(), POSE_RULES_PATH.stat().st_mtime_ns) == before


@pytest.mark.tc("ACAL-11")
def test_main_cli_without_output_flags_prints_default_margin_and_writes_no_files(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    videos = [{"id": "pu1", "file": "push-up__a.mp4", "exercise_slug": "push-up"}]
    datasets = _write_cli_dataset(tmp_path, videos)
    series_map = _cli_angle_series()

    def fake_extract(video_path: Path, joint: tuple[str, ...], min_visibility: float, max_frames: int = 0) -> list[float]:
        return series_map[video_path.name]

    monkeypatch.setattr(calibrate, "extract_rep_angles", fake_extract)
    monkeypatch.setattr(calibrate, "_pose_model", _forbid_pose_model)

    rc = calibrate.main(["--datasets-dir", str(datasets)])

    stdout = capsys.readouterr().out
    assert rc == 0
    assert "| `push-up` |" in stdout
    assert "- **Margin:** `5.0°`" in stdout
    assert sorted(p.name for p in tmp_path.rglob("*") if p.suffix in {".md", ".json"}) == ["manifest.json"]


def test_extract_rep_angles_skips_empty_and_low_confidence_frames(monkeypatch: pytest.MonkeyPatch) -> None:
    sentinel = object()
    box = np.array([[200.0, 240.0, 80.0, 160.0]])
    detections: list[tuple[np.ndarray, np.ndarray | None]] = [
        (np.stack([KP(90.0)]), box),
        (np.zeros((0, 17, 3)), None),
        (np.stack([KP(120.0, conf=0.2)]), box),
        (np.stack([KP(135.5)]), np.array([[202.0, 241.0, 80.0, 160.0]])),
    ]
    recorded: list[tuple[Any, Path, int]] = []

    def fake_extract(
        model: Any,
        video_path: Path,
        max_frames: int = 0,
    ) -> tuple[float, list[tuple[np.ndarray, np.ndarray | None]], float]:
        recorded.append((model, video_path, max_frames))
        return 30.0, detections, 1.0

    monkeypatch.setattr(calibrate, "_pose_model", lambda: sentinel)
    monkeypatch.setattr(calibrate, "_extract_detections", fake_extract)

    angles = calibrate.extract_rep_angles(Path("clip.mp4"), ("hip", "knee", "ankle"), 0.5, max_frames=7)

    assert angles == [90.0, 135.5]
    assert recorded == [(sentinel, Path("clip.mp4"), 7)]


@pytest.mark.tc("ACAL-12")
def test_eval_package_ast_contains_no_heavy_top_level_imports() -> None:
    files = sorted(Path(app.eval.__file__).parent.glob("*.py"))
    assert "calibrate.py" in {f.name for f in files}
    offenders = {f.name: [m for m in _top_level_imports(f) if m in HEAVY_ROOTS] for f in files}
    assert {k: v for k, v in offenders.items() if v} == {}


@pytest.mark.tc("ACAL-12")
def test_ast_scanner_detects_top_level_heavy_imports_and_lazy_ultralytics_in_pose_model(tmp_path: Path) -> None:
    heavy = tmp_path / "heavy.py"
    heavy.write_text(
        "import cv2\nfrom torch import nn\n\ndef load():\n    from ultralytics import YOLO\n    return YOLO\n",
        encoding="utf-8",
    )
    found = _top_level_imports(heavy)

    tree = ast.parse(Path(calibrate.__file__).read_text(encoding="utf-8"))
    ultralytics_funcs = [
        fn.name
        for fn in ast.walk(tree)
        if isinstance(fn, ast.FunctionDef)
        and any(isinstance(node, ast.ImportFrom) and node.module == "ultralytics" for node in ast.walk(fn))
    ]

    assert "cv2" in found and "torch" in found
    assert "ultralytics" not in found
    assert ultralytics_funcs == ["_pose_model"]


def test_run_calibration_with_isometric_rule_skips_exercise_without_rep(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    rules = validate_pose_rules(copy.deepcopy(V2_FIXTURE))
    pose_dir = tmp_path / "pose-references"
    pose_dir.mkdir(parents=True)
    (pose_dir / "plank.mp4").write_bytes(b"")
    (pose_dir / "push-up.mp4").write_bytes(b"")

    calls: list[tuple[str, tuple[str, ...]]] = []

    def fake_extract(
        video_path: Path,
        joint: Sequence[str],
        min_visibility: float,
        max_frames: int = 0,
    ) -> list[float]:
        calls.append((video_path.name, tuple(joint)))
        return [80.0, 160.0] * 10

    monkeypatch.setattr(calibrate, "load_pose_rules", lambda: rules)
    monkeypatch.setattr(
        calibrate,
        "_load_manifest",
        lambda path, key: [
            {"file": "plank.mp4", "exercise_slug": "plank"},
            {"file": "push-up.mp4", "exercise_slug": "push-up"},
        ],
    )
    monkeypatch.setattr(calibrate, "extract_rep_angles", fake_extract)

    results = calibrate.run_calibration(tmp_path)

    assert calls == [("push-up.mp4", ("shoulder", "elbow", "wrist"))]
    assert len(results) == 1
    assert results[0].exercise_slug == "push-up"
    assert results[0].rule == rules.exercises["push-up"].rep

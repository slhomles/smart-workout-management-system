"""Unit test cho hiệu chỉnh ngưỡng pose-rules và chỉ số độ chính xác rep (spec ai-pose-calibration)."""

from __future__ import annotations

import json

import pytest

from app.eval.report import (
    BenchmarkReport,
    ModeMetrics,
    VideoEvalRow,
    compute_rep_accuracy,
    render_markdown,
    to_json_dict,
)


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

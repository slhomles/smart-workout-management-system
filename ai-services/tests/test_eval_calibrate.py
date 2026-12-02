"""Unit test cho hiệu chỉnh ngưỡng pose-rules và chỉ số độ chính xác rep (spec ai-pose-calibration)."""

from __future__ import annotations

import json

import numpy as np
import pytest

from app.eval.calibrate import (
    AngleStats,
    compute_angle_stats,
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
from app.video_worker.rules import RepRule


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

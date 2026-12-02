"""Công cụ thống kê phân vị góc khớp và đề xuất ngưỡng đếm rep cho `pose-rules.json`."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import asdict, dataclass
from itertools import chain
from typing import Any

import numpy as np

from app.video_worker.rules import RepRule

MIN_ANGLE_DEG = 0.0
MAX_ANGLE_DEG = 180.0
MIN_SAMPLES = 15
MIN_RANGE_DEG = 20
FLEXED_BOUNDS = (5, 170)
EXTENDED_BOUNDS = (10, 175)
ADJUSTMENT_THRESHOLD_DEG = 5
DEFAULT_MARGIN_DEG = 5.0
STAT_DECIMALS = 2
PERCENTILE_LEVELS = (5, 10, 50, 90, 95)
STATUS_ADJUST = "ADJUST"
STATUS_KEEP = "KEEP"
STATUS_INSUFFICIENT = "INSUFFICIENT DATA"


@dataclass(frozen=True)
class AngleStats:
    """Thống kê phân vị góc khớp (độ) sau khi lọc giá trị hợp lệ trong [0, 180]."""

    count: int
    min_deg: float
    p5: float
    p10: float
    p50: float
    p90: float
    p95: float
    max_deg: float


@dataclass(frozen=True)
class ThresholdSuggestion:
    """Ngưỡng đếm rep đề xuất từ phân vị góc thực tế so với luật hiện hành."""

    stats: AngleStats
    suggested_flexed: int
    suggested_partial: int
    suggested_extended: int
    delta_flexed: float
    delta_extended: float
    needs_adjustment: bool


def _clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def compute_angle_stats(angles: Sequence[float]) -> AngleStats | None:
    """Lọc góc hữu hạn trong [0, 180] và tính các phân vị chính làm tròn 2 chữ số."""
    arr = np.asarray(angles, dtype=float)
    valid = arr[np.isfinite(arr) & (arr >= MIN_ANGLE_DEG) & (arr <= MAX_ANGLE_DEG)]
    if valid.size == 0:
        return None
    percentiles = np.percentile(valid, PERCENTILE_LEVELS)
    return AngleStats(
        count=int(valid.size),
        min_deg=round(float(np.min(valid)), STAT_DECIMALS),
        p5=round(float(percentiles[0]), STAT_DECIMALS),
        p10=round(float(percentiles[1]), STAT_DECIMALS),
        p50=round(float(percentiles[2]), STAT_DECIMALS),
        p90=round(float(percentiles[3]), STAT_DECIMALS),
        p95=round(float(percentiles[4]), STAT_DECIMALS),
        max_deg=round(float(np.max(valid)), STAT_DECIMALS),
    )


def _propose_thresholds(stats: AngleStats, margin_deg: float) -> tuple[int, int, int] | None:
    suggested_flexed = _clamp(round(stats.p10 + margin_deg), *FLEXED_BOUNDS)
    suggested_extended = _clamp(round(stats.p90 - margin_deg), *EXTENDED_BOUNDS)
    if suggested_extended - suggested_flexed < MIN_RANGE_DEG:
        return None
    suggested_partial = round((suggested_flexed + suggested_extended) / 2)
    # Bảo vệ bất biến thứ tự ngưỡng kể cả khi cấu hình biên bị đổi về sau.
    if not (MIN_ANGLE_DEG <= suggested_flexed < suggested_partial < suggested_extended <= MAX_ANGLE_DEG):
        return None
    return suggested_flexed, suggested_partial, suggested_extended


def suggest_rep_thresholds(
    series_list: Sequence[Sequence[float]],
    rule: RepRule,
    margin_deg: float = DEFAULT_MARGIN_DEG,
) -> ThresholdSuggestion | None:
    """Đề xuất ngưỡng flexed/partial/extended từ nhiều chuỗi góc và so sánh với `rule`."""
    all_angles = list(chain.from_iterable(series_list))
    stats = compute_angle_stats(all_angles)
    if stats is None or stats.count < MIN_SAMPLES:
        return None
    thresholds = _propose_thresholds(stats, margin_deg)
    if thresholds is None:
        return None
    suggested_flexed, suggested_partial, suggested_extended = thresholds
    delta_flexed = float(suggested_flexed - rule.flexed_deg)
    delta_extended = float(suggested_extended - rule.extended_deg)
    needs_adjustment = (
        abs(delta_flexed) >= ADJUSTMENT_THRESHOLD_DEG
        or abs(delta_extended) >= ADJUSTMENT_THRESHOLD_DEG
    )
    return ThresholdSuggestion(
        stats=stats,
        suggested_flexed=suggested_flexed,
        suggested_partial=suggested_partial,
        suggested_extended=suggested_extended,
        delta_flexed=delta_flexed,
        delta_extended=delta_extended,
        needs_adjustment=needs_adjustment,
    )


@dataclass(frozen=True)
class ExerciseCalibration:
    """Kết quả hiệu chỉnh của một bài: luật hiện hành và ngưỡng gợi ý (None nếu thiếu dữ liệu/biên độ)."""

    exercise_slug: str
    rule: RepRule
    suggestion: ThresholdSuggestion | None


def _status(suggestion: ThresholdSuggestion | None) -> str:
    if suggestion is None:
        return STATUS_INSUFFICIENT
    return STATUS_ADJUST if suggestion.needs_adjustment else STATUS_KEEP


def _fmt_triplet(flexed: float, partial: float, extended: float) -> str:
    return f"{flexed:g} / {partial:g} / {extended:g}"


def _render_row(item: ExerciseCalibration) -> str:
    joint = "-".join(item.rule.joint)
    current = _fmt_triplet(item.rule.flexed_deg, item.rule.partial_deg, item.rule.extended_deg)
    s = item.suggestion
    if s is None:
        return f"| `{item.exercise_slug}` | `{joint}` | - | - | {current} | - | - | - | {STATUS_INSUFFICIENT} |"
    suggested = _fmt_triplet(s.suggested_flexed, s.suggested_partial, s.suggested_extended)
    return (
        f"| `{item.exercise_slug}` | `{joint}` | {s.stats.count} | "
        f"{s.stats.p10:.1f} / {s.stats.p90:.1f} | {current} | {suggested} | "
        f"{s.delta_flexed:+.0f} | {s.delta_extended:+.0f} | {_status(s)} |"
    )


def _render_summary(results: Sequence[ExerciseCalibration]) -> str:
    statuses = [_status(item.suggestion) for item in results]
    return (
        f"- **Tổng hợp:** {statuses.count(STATUS_ADJUST)} cần chỉnh, "
        f"{statuses.count(STATUS_KEEP)} giữ nguyên, "
        f"{statuses.count(STATUS_INSUFFICIENT)} thiếu dữ liệu/biên độ"
    )


def render_calibration_markdown(
    results: Sequence[ExerciseCalibration],
    margin_deg: float = DEFAULT_MARGIN_DEG,
) -> str:
    """Xuất báo cáo Markdown so sánh ngưỡng hiện hành và ngưỡng gợi ý cho từng bài."""
    lines = [
        "# Smart Workout AI — Pose Threshold Calibration Report",
        "",
        f"- **Margin:** `{margin_deg:.1f}°`",
        "- **Chế độ:** chỉ đọc & gợi ý, không tự sửa `shared/constants/pose-rules.json`",
        "",
        "| Exercise | Joint | Samples | p10 / p90 | Current F/P/E | Suggested F/P/E | ΔFlexed | ΔExtended | Status |",
        "|---|---|---:|---:|---|---|---:|---:|---|",
        *(_render_row(item) for item in results),
        "",
        _render_summary(results),
    ]
    return "\n".join(lines) + "\n"


def _exercise_to_dict(item: ExerciseCalibration) -> dict[str, Any]:
    rule = item.rule
    return {
        "exercise_slug": item.exercise_slug,
        "joint": list(rule.joint),
        "current": {"flexed_deg": rule.flexed_deg, "partial_deg": rule.partial_deg, "extended_deg": rule.extended_deg},
        "suggestion": None if item.suggestion is None else asdict(item.suggestion),
    }


def calibration_to_json_dict(
    results: Sequence[ExerciseCalibration],
    margin_deg: float = DEFAULT_MARGIN_DEG,
) -> dict[str, Any]:
    """Chuyển kết quả hiệu chỉnh sang dict tuần tự hoá JSON."""
    return {"margin_deg": margin_deg, "exercises": [_exercise_to_dict(item) for item in results]}

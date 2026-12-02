"""Công cụ thống kê phân vị góc khớp và đề xuất ngưỡng đếm rep cho `pose-rules.json`."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from itertools import chain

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

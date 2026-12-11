"""Thống kê mức đồng thuận góc (MAE, RMSE, Bland–Altman, hồi quy OLS) và tổng hợp C7 (spec §2.6, §2.9)."""

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from app.eval.pose_accuracy.angles import (
    AngleContext,
    AngleSample,
    catalog_from_rules,
    collect_angle_samples,
)
from app.eval.pose_accuracy.metrics_keypoint import ScoreOptions
from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_accuracy.stats import bootstrap_ci
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.records import GtRecord
from app.video_worker.rules import PoseRules

MIN_AGREEMENT_PAIRS = 3
LOA_Z = 1.96


@dataclass(frozen=True)
class LinearFit:
    """Kết quả hồi quy tuyến tính OLS `pred = slope * gt + intercept` kèm `r2` và `resid_sd`."""

    slope: float | None
    intercept: float | None
    r2: float | None
    resid_sd: float | None

    def to_json_dict(self) -> dict[str, float | None]:
        """Xuất dict đúng thứ tự khoá của trường `fit` trong hợp đồng C7."""
        return {
            "slope": self.slope,
            "intercept": self.intercept,
            "r2": self.r2,
            "resid_sd": self.resid_sd,
        }


_EMPTY_FIT = LinearFit(slope=None, intercept=None, r2=None, resid_sd=None)


@dataclass(frozen=True)
class AgreementStats:
    """Chỉ số đồng thuận giữa góc dự đoán và góc GT trên tập cặp đo hợp lệ."""

    n: int
    mae: float | None
    rmse: float | None
    bias: float | None
    sd: float | None
    loa: tuple[float, float] | None
    mae_ci95: tuple[float, float] | None
    fit: LinearFit
    insufficient: bool


@dataclass(frozen=True)
class AngleAgreement:
    """Một mục trong mảng `angles` của hợp đồng C7 `sw-metrics/v1` cho cặp `(measurement, view)`."""

    measurement: str
    exercises: tuple[str, ...]
    view: str | None
    coverage: float | None
    stats: AgreementStats

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict đúng thứ tự khoá của một phần tử `angles[]` theo spec §2.9."""
        return {
            "measurement": self.measurement,
            "exercises": list(self.exercises),
            "view": self.view,
            "n": self.stats.n,
            "mae": self.stats.mae,
            "rmse": self.stats.rmse,
            "bias": self.stats.bias,
            "sd": self.stats.sd,
            "loa": None if self.stats.loa is None else list(self.stats.loa),
            "mae_ci95": None if self.stats.mae_ci95 is None else list(self.stats.mae_ci95),
            "coverage": self.coverage,
            "fit": self.stats.fit.to_json_dict(),
            "insufficient": self.stats.insufficient,
        }


def _mean(values: np.ndarray) -> float:
    return float(np.mean(values))


def _ols_fit(pred_arr: np.ndarray, gt_arr: np.ndarray) -> LinearFit:
    gt_mean = float(np.mean(gt_arr))
    dx = gt_arr - gt_mean
    sxx = float(np.dot(dx, dx))
    if sxx == 0.0:
        return _EMPTY_FIT
    pred_mean = float(np.mean(pred_arr))
    dy = pred_arr - pred_mean
    slope = float(np.dot(dx, dy) / sxx)
    intercept = float(pred_mean - slope * gt_mean)
    residuals = pred_arr - (slope * gt_arr + intercept)
    ss_res = float(np.dot(residuals, residuals))
    ss_tot = float(np.dot(dy, dy))
    r2 = None if ss_tot == 0.0 else float(1.0 - ss_res / ss_tot)
    resid_sd = float(np.sqrt(ss_res / (pred_arr.size - 2)))
    return LinearFit(slope=slope, intercept=intercept, r2=r2, resid_sd=resid_sd)


def _mae_bootstrap_ci(
    abs_diffs: np.ndarray,
    clusters: Sequence[str],
    options: ScoreOptions,
) -> tuple[float, float] | None:
    by_cluster: dict[str, list[float]] = defaultdict(list)
    for cluster, err in zip(clusters, abs_diffs.tolist(), strict=True):
        by_cluster[cluster].append(err)
    ci = bootstrap_ci(by_cluster, _mean, options.n_boot, options.seed)
    if ci.insufficient or ci.lo is None or ci.hi is None:
        return None
    return (ci.lo, ci.hi)


def agreement_stats(
    pred: Sequence[float],
    gt: Sequence[float],
    clusters: Sequence[str],
    options: ScoreOptions = ScoreOptions(),
) -> AgreementStats:
    """Tính MAE, RMSE, bias, SD, LoA Bland–Altman 95%, CI của MAE theo cụm và hồi quy OLS."""
    if not (len(pred) == len(gt) == len(clusters)):
        raise EvalConfigError("pred, gt và clusters phải có cùng độ dài")
    n = len(pred)
    if n < MIN_AGREEMENT_PAIRS:
        return AgreementStats(
            n=n,
            mae=None,
            rmse=None,
            bias=None,
            sd=None,
            loa=None,
            mae_ci95=None,
            fit=_EMPTY_FIT,
            insufficient=True,
        )

    pred_arr = np.asarray(pred, dtype=np.float64)
    gt_arr = np.asarray(gt, dtype=np.float64)
    diffs = pred_arr - gt_arr
    abs_diffs = np.abs(diffs)
    bias = float(np.mean(diffs))
    sd = float(np.std(diffs, ddof=1))
    return AgreementStats(
        n=n,
        mae=float(np.mean(abs_diffs)),
        rmse=float(np.sqrt(np.mean(diffs**2))),
        bias=bias,
        sd=sd,
        loa=(bias - LOA_Z * sd, bias + LOA_Z * sd),
        mae_ci95=_mae_bootstrap_ci(abs_diffs, clusters, options),
        fit=_ols_fit(pred_arr, gt_arr),
        insufficient=False,
    )


def _summarize_group(
    samples: Sequence[AngleSample],
    measurement_id: str,
    exercises: tuple[str, ...],
    options: ScoreOptions,
) -> AngleAgreement:
    view = samples[0].view
    pred_vals: list[float] = []
    gt_vals: list[float] = []
    clusters: list[str] = []
    gt_measurable_count = 0
    for sample in samples:
        if sample.is_gt_measurable:
            gt_measurable_count += 1
        if sample.pred_value is not None and sample.gt_value is not None:
            pred_vals.append(sample.pred_value)
            gt_vals.append(sample.gt_value)
            clusters.append(sample.cluster)

    coverage = None if gt_measurable_count == 0 else len(pred_vals) / gt_measurable_count
    return AngleAgreement(
        measurement=measurement_id,
        exercises=exercises,
        view=view,
        coverage=coverage,
        stats=agreement_stats(pred_vals, gt_vals, clusters, options),
    )


def score_angles(
    pairs: Sequence[tuple[GtRecord, PredRecord]],
    rules: PoseRules,
    options: ScoreOptions = ScoreOptions(),
) -> tuple[AngleAgreement, ...]:
    """Chấm mức đồng thuận góc cho mọi phép đo trong `rules`, gom theo `(measurement_id, view)`."""
    catalog = catalog_from_rules(rules)
    context = AngleContext(
        min_visibility=rules.min_visibility,
        include_occluded=options.include_occluded,
    )
    samples = collect_angle_samples(pairs, catalog, context)
    grouped: dict[tuple[str, str | None], list[AngleSample]] = defaultdict(list)
    for sample in samples:
        grouped[(sample.measurement_id, sample.view)].append(sample)

    ordered_keys = sorted(grouped, key=lambda key: (key[0], key[1] or ""))
    return tuple(
        _summarize_group(grouped[key], key[0], catalog[key[0]].exercises, options)
        for key in ordered_keys
    )

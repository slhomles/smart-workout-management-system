"""Vẽ biểu đồ PNG tuỳ chọn (đường PCK theo ngưỡng và Bland–Altman theo phép đo góc, spec §2.11)."""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.eval.pose_accuracy.angles import AngleSample
from app.eval.pose_accuracy.keypoint_frames import PCK_THRESHOLD_KEYS, PCK_THRESHOLDS
from app.eval.pose_accuracy.predictions import model_key

PCK_CURVE_FILE = "pck-curve.png"
LOA_Z = 1.96


@dataclass(frozen=True)
class PlotOutcome:
    """Kết quả bước vẽ biểu đồ PNG tuỳ chọn khi có hoặc thiếu `matplotlib`."""

    has_matplotlib: bool
    files: tuple[str, ...]


def _import_pyplot() -> Any | None:
    """Nạp `matplotlib` lười với backend `Agg`; trả `None` nếu môi trường không cài thư viện này."""
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return None
    return plt


def _pck_points(metrics: Mapping[str, Any]) -> tuple[list[float], list[float]]:
    xs: list[float] = []
    ys: list[float] = []
    pck = metrics["pck"]
    for key, threshold in zip(PCK_THRESHOLD_KEYS, PCK_THRESHOLDS, strict=True):
        val = pck["torso"][key]["value"]
        if val is None:
            val = pck["bbox"][key]["value"]
        if val is not None:
            xs.append(threshold)
            ys.append(float(val))
    return xs, ys


def _render_pck_curve(
    plt: Any,
    out_dir: Path,
    metrics_list: Sequence[Mapping[str, Any]],
) -> str | None:
    series: list[tuple[str, list[float], list[float]]] = []
    for metrics in metrics_list:
        xs, ys = _pck_points(metrics)
        if xs:
            label = f"{model_key(str(metrics['model_id']))} / {metrics['condition']} / {metrics['protocol']}"
            series.append((label, xs, ys))
    if not series:
        return None

    fig, ax = plt.subplots()
    for label, xs, ys in series:
        ax.plot(xs, ys, marker="o", label=label)
    ax.set_xlabel("Ngưỡng chuẩn hoá (alpha)")
    ax.set_ylabel("PCK")
    ax.set_title("Đường cong PCK theo ngưỡng")
    ax.set_xticks(list(PCK_THRESHOLDS))
    ax.legend()
    fig.tight_layout()
    fig.savefig(out_dir / PCK_CURVE_FILE)
    plt.close(fig)
    return PCK_CURVE_FILE


def _group_angle_pairs(angle_samples: Sequence[AngleSample]) -> dict[str, list[tuple[float, float]]]:
    grouped: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for sample in angle_samples:
        if sample.pred_value is not None and sample.gt_value is not None:
            grouped[sample.measurement_id].append((sample.pred_value, sample.gt_value))
    return grouped


def _render_bland_altman(
    plt: Any,
    out_dir: Path,
    measurement_id: str,
    pairs: Sequence[tuple[float, float]],
) -> str:
    means = [(gt + pred) / 2.0 for pred, gt in pairs]
    diffs = np.asarray([pred - gt for pred, gt in pairs], dtype=np.float64)
    bias = float(np.mean(diffs))

    fig, ax = plt.subplots()
    ax.scatter(means, diffs.tolist())
    ax.axhline(bias, linestyle="-", label=f"bias = {bias:.2f}")
    if diffs.size >= 2:
        sd = float(np.std(diffs, ddof=1))
        ax.axhline(bias + LOA_Z * sd, linestyle="--", label=f"+1.96 SD = {bias + LOA_Z * sd:.2f}")
        ax.axhline(bias - LOA_Z * sd, linestyle="--", label=f"-1.96 SD = {bias - LOA_Z * sd:.2f}")
    ax.set_xlabel("Trung bình (GT + Pred) / 2")
    ax.set_ylabel("Sai lệch (Pred - GT)")
    ax.set_title(f"Bland-Altman: {measurement_id}")
    ax.legend()
    fig.tight_layout()

    file_name = f"bland-altman-{measurement_id.replace(':', '_')}.png"
    fig.savefig(out_dir / file_name)
    plt.close(fig)
    return file_name


def try_render_plots(
    out_dir: Path,
    metrics_list: Sequence[Mapping[str, Any]],
    angle_samples: Sequence[AngleSample],
) -> PlotOutcome:
    """Vẽ `pck-curve.png` và các ảnh `bland-altman-*.png` khi có `matplotlib`; thiếu thì bỏ qua an toàn."""
    plt = _import_pyplot()
    if plt is None:
        return PlotOutcome(has_matplotlib=False, files=())

    out_dir.mkdir(parents=True, exist_ok=True)
    created: list[str] = []
    pck_file = _render_pck_curve(plt, out_dir, metrics_list)
    if pck_file is not None:
        created.append(pck_file)

    grouped = _group_angle_pairs(angle_samples)
    for measurement_id in sorted(grouped):
        created.append(_render_bland_altman(plt, out_dir, measurement_id, grouped[measurement_id]))
    return PlotOutcome(has_matplotlib=True, files=tuple(sorted(created)))

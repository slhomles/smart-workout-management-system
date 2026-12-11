"""Xuất bộ báo cáo tất định JSON, CSV, Markdown và gọi vẽ biểu đồ PNG tuỳ chọn (spec §2.11)."""

import csv
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.pose_accuracy.angles import AngleSample
from app.eval.pose_accuracy.keypoint_frames import NORMALIZERS, PCK_PER_JOINT_KEY
from app.eval.pose_accuracy.plots import PlotOutcome, try_render_plots
from app.eval.pose_accuracy.predictions import model_key
from app.eval.pose_data.joints import SW12

JSON_DECIMALS = 4
PCK_CSV_HEADER: tuple[str, ...] = (
    "model_id", "dataset", "split", "condition", "protocol",
    "normalizer", "joint", "pck_02", "nme_torso",
)
ANGLES_CSV_HEADER: tuple[str, ...] = (
    "model_id", "dataset", "split", "condition", "protocol",
    "measurement", "exercises", "view", "n", "mae", "rmse", "bias", "sd",
    "loa_lo", "loa_hi", "mae_ci95_lo", "mae_ci95_hi", "coverage",
    "slope", "intercept", "r2", "resid_sd", "insufficient",
)


@dataclass(frozen=True)
class ReportBundle:
    """Dữ liệu đầu vào gom gọn cho bước xuất toàn bộ báo cáo của một lần chấm."""

    metrics_list: tuple[Mapping[str, Any], ...]
    angle_samples: tuple[AngleSample, ...]
    manifest: Mapping[str, Any]


@dataclass(frozen=True)
class ReportOutput:
    """Danh sách tệp đầu ra được sinh bởi `write_report_bundle`."""

    metrics_files: tuple[Path, ...]
    pck_csv: Path
    angles_csv: Path
    summary_file: Path
    manifest_file: Path
    plot_outcome: PlotOutcome


def round_floats(value: Any, decimals: int = JSON_DECIMALS) -> Any:
    """Làm tròn đệ quy số thực tới `decimals` chữ số, đổi `-0.0` thành `0.0`, giữ nguyên `bool`/`int`."""
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        rounded = round(value, decimals)
        return 0.0 if rounded == 0.0 else rounded
    if isinstance(value, Mapping):
        return {k: round_floats(v, decimals) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [round_floats(item, decimals) for item in value]
    return value


def metrics_file_name(model_id: str, condition: str, protocol: str) -> str:
    """Tạo tên tệp chỉ số chuẩn `metrics-<model_key>-<condition>-<protocol>.json` (spec §2.11)."""
    return f"metrics-{model_key(model_id)}-{condition}-{protocol}.json"


def write_json_deterministic(path: Path, payload: Mapping[str, Any]) -> Path:
    """Ghi JSON UTF-8 với `sort_keys=True` và làm tròn 4 chữ số để hai lần chạy giống từng byte."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rendered = (
        json.dumps(round_floats(payload), ensure_ascii=False, indent=2, sort_keys=True, allow_nan=False)
        + "\n"
    )
    path.write_text(rendered, encoding="utf-8")
    return path


def _metrics_sort_key(metrics: Mapping[str, Any]) -> tuple[str, str, str, str, str]:
    return (
        str(metrics["model_id"]),
        str(metrics["dataset"]),
        str(metrics["split"]),
        str(metrics["condition"]),
        str(metrics["protocol"]),
    )


def _fmt_csv(value: float | None) -> str:
    return "" if value is None else f"{round_floats(float(value)):.4f}"


def _fmt_md(value: float | None) -> str:
    return "-" if value is None else f"{round_floats(float(value)):.4f}"


def _fmt_md_pair(pair: Sequence[float] | None) -> str:
    return "-" if pair is None else f"[{_fmt_md(pair[0])}, {_fmt_md(pair[1])}]"


def _pck_rows_for_metrics(metrics: Mapping[str, Any]) -> list[list[str]]:
    prefix = [
        str(metrics["model_id"]), str(metrics["dataset"]), str(metrics["split"]),
        str(metrics["condition"]), str(metrics["protocol"]),
    ]
    rows: list[list[str]] = []
    for normalizer in NORMALIZERS:
        pck_map = metrics["pck_per_joint"][normalizer][PCK_PER_JOINT_KEY]
        nme_map = metrics["nme_per_joint"]["torso"] if normalizer == "torso" else None
        for joint in SW12:
            nme_val = None if nme_map is None else nme_map[joint]
            rows.append([*prefix, normalizer, joint, _fmt_csv(pck_map[joint]), _fmt_csv(nme_val)])
    return rows


def write_pck_per_joint_csv(path: Path, metrics_list: Sequence[Mapping[str, Any]]) -> Path:
    """Ghi bảng `pck_per_joint.csv` theo thứ tự tất định `(model_id, dataset, split, condition, protocol)`."""
    path.parent.mkdir(parents=True, exist_ok=True)
    ordered = sorted(metrics_list, key=_metrics_sort_key)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(PCK_CSV_HEADER)
        for metrics in ordered:
            writer.writerows(_pck_rows_for_metrics(metrics))
    return path


def _pair_csv(pair: Sequence[float] | None) -> tuple[str, str]:
    return ("", "") if pair is None else (_fmt_csv(pair[0]), _fmt_csv(pair[1]))


def _angle_csv_row(metrics: Mapping[str, Any], angle: Mapping[str, Any]) -> list[str]:
    loa_lo, loa_hi = _pair_csv(angle["loa"])
    ci_lo, ci_hi = _pair_csv(angle["mae_ci95"])
    fit = angle["fit"]
    return [
        str(metrics["model_id"]), str(metrics["dataset"]), str(metrics["split"]),
        str(metrics["condition"]), str(metrics["protocol"]), str(angle["measurement"]),
        ";".join(angle["exercises"]), "" if angle["view"] is None else str(angle["view"]),
        str(angle["n"]), _fmt_csv(angle["mae"]), _fmt_csv(angle["rmse"]),
        _fmt_csv(angle["bias"]), _fmt_csv(angle["sd"]), loa_lo, loa_hi, ci_lo, ci_hi,
        _fmt_csv(angle["coverage"]), _fmt_csv(fit["slope"]), _fmt_csv(fit["intercept"]),
        _fmt_csv(fit["r2"]), _fmt_csv(fit["resid_sd"]), "true" if angle["insufficient"] else "false",
    ]


def write_angles_csv(path: Path, metrics_list: Sequence[Mapping[str, Any]]) -> Path:
    """Ghi bảng `angles.csv` từ khối `angles[]` của các tệp chỉ số theo thứ tự tất định."""
    path.parent.mkdir(parents=True, exist_ok=True)
    ordered = sorted(metrics_list, key=_metrics_sort_key)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(ANGLES_CSV_HEADER)
        for metrics in ordered:
            for angle in metrics["angles"]:
                writer.writerow(_angle_csv_row(metrics, angle))
    return path


def _markdown_table(headers: Sequence[str], rows: Sequence[Sequence[str]]) -> str:
    header_line = "| " + " | ".join(headers) + " |"
    sep_line = "| " + " | ".join("---" for _ in headers) + " |"
    body_lines = ["| " + " | ".join(row) + " |" for row in rows]
    return "\n".join([header_line, sep_line, *body_lines])


def _render_keypoint_section(ordered: Sequence[Mapping[str, Any]]) -> str:
    headers = (
        "model_id", "dataset", "split", "condition", "protocol", "detection_rate",
        "pck_torso@0.05", "pck_torso@0.1", "pck_torso@0.2", "pck_bbox@0.2",
        "pck_fliptol@0.2", "pdj", "nme_torso",
    )
    rows = [
        [
            str(m["model_id"]), str(m["dataset"]), str(m["split"]),
            str(m["condition"]), str(m["protocol"]), _fmt_md(m["detection_rate"]["value"]),
            _fmt_md(m["pck"]["torso"]["0.05"]["value"]), _fmt_md(m["pck"]["torso"]["0.1"]["value"]),
            _fmt_md(m["pck"]["torso"]["0.2"]["value"]), _fmt_md(m["pck"]["bbox"]["0.2"]["value"]),
            _fmt_md(m["pck_fliptol"]["torso"]["0.2"]["value"]), _fmt_md(m["pdj"]["value"]),
            _fmt_md(m["nme"]["torso"]["value"]),
        ]
        for m in ordered
    ]
    return "## Độ chính xác khớp (PCK / PDJ / NME)\n\n" + _markdown_table(headers, rows)


def _render_angles_section(ordered: Sequence[Mapping[str, Any]]) -> str:
    headers = (
        "model_id", "condition", "measurement", "view", "n",
        "mae", "rmse", "bias", "loa", "coverage", "r2", "insufficient",
    )
    rows = [
        [
            str(m["model_id"]), str(m["condition"]), str(a["measurement"]),
            "-" if a["view"] is None else str(a["view"]), str(a["n"]),
            _fmt_md(a["mae"]), _fmt_md(a["rmse"]), _fmt_md(a["bias"]),
            _fmt_md_pair(a["loa"]), _fmt_md(a["coverage"]),
            _fmt_md(a["fit"]["r2"]), "true" if a["insufficient"] else "false",
        ]
        for m in ordered
        for a in m["angles"]
    ]
    if not rows:
        return "## Sai số góc theo phép đo\n\nKhông có phép đo góc nào được chấm."
    return "## Sai số góc theo phép đo\n\n" + _markdown_table(headers, rows)


def _render_robustness_section(ordered: Sequence[Mapping[str, Any]]) -> str:
    headers = ("model_id", "protocol", "condition", "pck_torso@0.2", "pck_bbox@0.2", "nme_torso", "detection_rate")
    by_cond = sorted(
        ordered,
        key=lambda m: (str(m["model_id"]), str(m["protocol"]), str(m["condition"]), str(m["dataset"]), str(m["split"])),
    )
    rows = [
        [
            str(m["model_id"]), str(m["protocol"]), str(m["condition"]),
            _fmt_md(m["pck"]["torso"]["0.2"]["value"]), _fmt_md(m["pck"]["bbox"]["0.2"]["value"]),
            _fmt_md(m["nme"]["torso"]["value"]), _fmt_md(m["detection_rate"]["value"]),
        ]
        for m in by_cond
    ]
    return "## Độ bền theo điều kiện\n\n" + _markdown_table(headers, rows)


def _render_latency_section(ordered: Sequence[Mapping[str, Any]]) -> str:
    headers = ("model_id", "condition", "protocol", "p50", "p95", "mean", "n", "warmup_excluded")
    rows = [
        [
            str(m["model_id"]), str(m["condition"]), str(m["protocol"]),
            _fmt_md(m["latency_ms"]["p50"]), _fmt_md(m["latency_ms"]["p95"]),
            _fmt_md(m["latency_ms"]["mean"]), str(m["latency_ms"]["n"]),
            str(m["latency_ms"]["warmup_excluded"]),
        ]
        for m in ordered
    ]
    return "## Độ trễ suy luận\n\n" + _markdown_table(headers, rows)


def _render_plots_section(plot_outcome: PlotOutcome) -> str:
    if not plot_outcome.has_matplotlib:
        return (
            "## Biểu đồ\n\n"
            "Không xuất được biểu đồ PNG vì thiếu thư viện `matplotlib` (đã bỏ qua bước vẽ PNG)."
        )
    if not plot_outcome.files:
        return "## Biểu đồ\n\nKhông có dữ liệu phù hợp để vẽ biểu đồ PNG."
    bullets = "\n".join(f"- `{name}`" for name in plot_outcome.files)
    return f"## Biểu đồ\n\n{bullets}"


def render_summary_md(metrics_list: Sequence[Mapping[str, Any]], plot_outcome: PlotOutcome) -> str:
    """Dựng báo cáo Markdown `summary.md` gồm 4 bảng chỉ số và mục biểu đồ theo spec §2.11."""
    ordered = sorted(metrics_list, key=_metrics_sort_key)
    sections = (
        "# Báo cáo đánh giá độ chính xác khớp",
        _render_keypoint_section(ordered),
        _render_angles_section(ordered),
        _render_robustness_section(ordered),
        _render_latency_section(ordered),
        _render_plots_section(plot_outcome),
    )
    return "\n\n".join(sections) + "\n"


def write_report_bundle(out_dir: Path, bundle: ReportBundle) -> ReportOutput:
    """Ghi toàn bộ báo cáo `metrics-*.json`, CSV, PNG tuỳ chọn, `summary.md` và `run-manifest.json`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    ordered = sorted(bundle.metrics_list, key=_metrics_sort_key)
    metrics_files = tuple(
        write_json_deterministic(
            out_dir / metrics_file_name(str(m["model_id"]), str(m["condition"]), str(m["protocol"])),
            m,
        )
        for m in ordered
    )
    pck_csv = write_pck_per_joint_csv(out_dir / "pck_per_joint.csv", ordered)
    angles_csv = write_angles_csv(out_dir / "angles.csv", ordered)
    plot_outcome = try_render_plots(out_dir, ordered, bundle.angle_samples)
    summary_file = out_dir / "summary.md"
    summary_file.write_text(render_summary_md(ordered, plot_outcome), encoding="utf-8")
    manifest_file = write_json_deterministic(out_dir / "run-manifest.json", bundle.manifest)
    return ReportOutput(
        metrics_files=metrics_files,
        pck_csv=pck_csv,
        angles_csv=angles_csv,
        summary_file=summary_file,
        manifest_file=manifest_file,
        plot_outcome=plot_outcome,
    )

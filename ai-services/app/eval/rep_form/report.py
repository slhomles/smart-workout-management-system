"""Xuất bộ báo cáo tất định JSON, CSV và Markdown cho đếm rep, độ khớp app–worker và bắt lỗi form."""

from __future__ import annotations

import csv
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from app.eval.pose_accuracy.report import round_floats, write_json_deterministic
from app.eval.rep_form.report_md import (
    render_form_markdown,
    render_parity_markdown,
    render_rep_markdown,
)

REP_CSV_HEADER: tuple[str, ...] = (
    "pred",
    "class",
    "n_videos",
    "mae",
    "nmae",
    "obo",
    "exact",
)
PARITY_CSV_HEADER: tuple[str, ...] = (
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
)
FORM_CSV_HEADER: tuple[str, ...] = (
    "act",
    "code",
    "support",
    "tp",
    "fp",
    "fn",
    "precision",
    "recall",
    "f1",
)


def _format_csv_cell(value: Any) -> str:
    if value is None:
        return ""
    # Kiểm tra bool trước int vì bool là lớp con của int trong Python.
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float):
        return f"{round_floats(value):.4f}"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, (list, tuple)):
        return ";".join(_format_csv_cell(item) for item in value)
    return str(value)


def _write_csv(
    path: Path,
    header: Sequence[str],
    rows: Sequence[Sequence[Any]],
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(header)
        for row in rows:
            writer.writerow([_format_csv_cell(cell) for cell in row])
    return path


def _write_markdown(path: Path, content: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")
    return path


def _rep_csv_rows(payload: Mapping[str, Any]) -> list[list[Any]]:
    rows: list[list[Any]] = []
    for run in payload["runs"]:
        pred_label = run["pred"]
        metrics = run["metrics"]
        rows.append([
            pred_label,
            "all",
            metrics["n_videos"],
            metrics["mae"],
            metrics["nmae"],
            metrics["obo"],
            metrics["exact"],
        ])
        per_class: Mapping[str, Mapping[str, Any]] = metrics["per_class"]
        for cls_name in sorted(per_class):
            cls_m = per_class[cls_name]
            rows.append([
                pred_label,
                cls_name,
                cls_m["n_videos"],
                cls_m["mae"],
                cls_m["nmae"],
                cls_m["obo"],
                cls_m["exact"],
            ])
    return rows


def _parity_csv_rows(payload: Mapping[str, Any]) -> list[list[Any]]:
    return [
        [seq[col] for col in PARITY_CSV_HEADER]
        for seq in payload["sequences"]
    ]


def _form_csv_rows(payload: Mapping[str, Any]) -> list[list[Any]]:
    return [
        [row[col] for col in FORM_CSV_HEADER]
        for row in payload["per_code"]
    ]


def write_rep_report(out_dir: Path, payload: Mapping[str, Any]) -> list[Path]:
    """Ghi `rep_metrics.json`, `rep_metrics.csv`, `rep_metrics.md` tất định vào `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    return [
        write_json_deterministic(out_dir / "rep_metrics.json", payload),
        _write_csv(out_dir / "rep_metrics.csv", REP_CSV_HEADER, _rep_csv_rows(payload)),
        _write_markdown(out_dir / "rep_metrics.md", render_rep_markdown(payload)),
    ]


def write_parity_report(out_dir: Path, payload: Mapping[str, Any]) -> list[Path]:
    """Ghi `parity.json`, `parity.csv`, `parity.md` tất định vào `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    return [
        write_json_deterministic(out_dir / "parity.json", payload),
        _write_csv(out_dir / "parity.csv", PARITY_CSV_HEADER, _parity_csv_rows(payload)),
        _write_markdown(out_dir / "parity.md", render_parity_markdown(payload)),
    ]


def write_form_report(out_dir: Path, payload: Mapping[str, Any]) -> list[Path]:
    """Ghi `form_metrics.json`, `form_per_code.csv`, `form_metrics.md` tất định vào `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    return [
        write_json_deterministic(out_dir / "form_metrics.json", payload),
        _write_csv(out_dir / "form_per_code.csv", FORM_CSV_HEADER, _form_csv_rows(payload)),
        _write_markdown(out_dir / "form_metrics.md", render_form_markdown(payload)),
    ]

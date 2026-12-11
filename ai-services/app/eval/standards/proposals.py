"""Xuất `proposals.json`/`proposals.md` và cập nhật provenance C6 từ `sw-proposals/v1` (spec §2.6)."""

from __future__ import annotations

import copy
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from app.eval.standards.proposals_schema import PROPOSALS_SCHEMA, parse_proposals
from app.eval.standards.provenance_model import compute_evidence_level

__all__ = [
    "MISSING_DATA_TEXT",
    "PROPOSALS_SCHEMA",
    "apply_proposals_to_provenance",
    "parse_proposals",
    "render_proposals_markdown",
    "write_proposals",
]

MISSING_DATA_TEXT = "chưa có số liệu"
_DEFAULT_ERR_DATASET = "penn_action"


def _fmt_num(value: float | None) -> str:
    return MISSING_DATA_TEXT if value is None else f"{value:.2f}"


def _fmt_rom(rom: Mapping[str, Any] | None) -> str:
    if rom is None:
        return MISSING_DATA_TEXT
    return f"{rom['p10']:.2f} / {rom['p50']:.2f} / {rom['p90']:.2f}"


def _fmt_auc(roc_data: Mapping[str, Any] | None) -> str:
    if roc_data is None:
        return MISSING_DATA_TEXT
    ci = roc_data["auc_ci95"]
    ci_text = MISSING_DATA_TEXT if ci is None else f"[{ci[0]:.2f}, {ci[1]:.2f}]"
    return f"{roc_data['auc']:.2f} {ci_text}"


def _render_item_row(item: Mapping[str, Any]) -> str:
    notes_text = "; ".join(item["notes"]) if item["notes"] else "—"
    cols = (
        f"`{item['exercise_slug']}`",
        f"`{item['item_key']}`",
        f"`{item['measurement']}`",
        f"`{item['field']}`",
        _fmt_num(item["current_value"]),
        _fmt_num(item["true_value_suggested"]),
        _fmt_num(item["mapped_measured"]),
        _fmt_num(item["margin_deg_suggested"]),
        _fmt_rom(item["rom"]),
        _fmt_auc(item["roc"]),
        str(item["evidence_level_suggested"]),
        notes_text,
    )
    return "| " + " | ".join(cols) + " |"


def render_proposals_markdown(proposals: Mapping[str, Any]) -> str:
    """Dựng báo cáo Markdown tiếng Việt tất định cho nhóm duyệt ngưỡng E6."""
    validated = parse_proposals(proposals)
    uncovered_rows = [
        f"| `{entry['act']}` | `{entry['label']}` |" for entry in validated["uncovered"]
    ] or [f"| {MISSING_DATA_TEXT} | {MISSING_DATA_TEXT} |"]
    lines = [
        "# Bảng đề xuất hiệu chỉnh ngưỡng (E6)",
        "",
        f"- **Run ID:** `{validated['run_id']}`",
        f"- **Model sai số (C7):** `{validated['metrics_model_id']}`",
        f"- **SHA-256 `pose-rules.json`:** `{validated['rules_sha256']}`",
        "",
        "| Bài tập | Item | Phép đo | Field | Hiện tại | Độ thật đề xuất | Độ đo ánh xạ | Margin | ROM (p10/p50/p90) | AUC [CI 95%] | Mức | Ghi chú |",
        "|---|---|---|---|---:|---:|---:|---:|---|---|---|---|",
        *(_render_item_row(item) for item in validated["items"]),
        "",
        "## Nhãn chưa bao phủ",
        "",
        "| Bài EC3D | Nhãn |",
        "|---|---|",
        *uncovered_rows,
    ]
    return "\n".join(lines) + "\n"


def write_proposals(proposals: Mapping[str, Any], out_dir: Path) -> list[Path]:
    """Ghi `proposals.json` và `proposals.md` (UTF-8, newline `\\n`, tất định từng byte)."""
    validated = parse_proposals(proposals)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "proposals.json"
    md_path = out_dir / "proposals.md"
    json_text = json.dumps(validated, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    json_path.write_text(json_text, encoding="utf-8", newline="\n")
    md_path.write_text(render_proposals_markdown(validated), encoding="utf-8", newline="\n")
    return [json_path, md_path]


def _calibration_from_roc(roc_item: Mapping[str, Any], run_id: str) -> dict[str, Any]:
    roc_data = roc_item["roc"]
    total = int(roc_data["n_pos"]) + int(roc_data["n_neg"])
    ci = roc_data["auc_ci95"]
    return {
        "dataset": roc_data["dataset"],
        "split": roc_data["split"],
        "n_videos": total,
        "n_samples": total,
        "method": "roc_youden",
        "auc": roc_data["auc"],
        "auc_ci95": None if ci is None else list(ci),
        "threshold_true_deg": roc_data["youden"]["threshold"],
        "threshold_measured_deg": roc_item["mapped_measured"],
        "run_id": run_id,
    }


def _calibration_from_group(group: list[dict[str, Any]], run_id: str) -> dict[str, Any] | None:
    roc_item = next((item for item in group if item["roc"] is not None), None)
    if roc_item is not None:
        return _calibration_from_roc(roc_item, run_id)
    rom_item = next((item for item in group if item["rom"] is not None), None)
    if rom_item is None:
        return None
    rom_data = rom_item["rom"]
    return {
        "dataset": rom_data["dataset"],
        "split": rom_data["split"],
        "n_videos": rom_data["n_videos"],
        "n_samples": rom_data["n_samples"],
        "method": "rom_percentile",
        "auc": None,
        "auc_ci95": None,
        "threshold_true_deg": None,
        "threshold_measured_deg": None,
        "run_id": run_id,
    }


def _update_provenance_item(
    prov_item: dict[str, Any],
    group: list[dict[str, Any]],
    model_id: str,
    run_id: str,
) -> None:
    cal = _calibration_from_group(group, run_id)
    if cal is not None:
        prov_item["calibration"] = cal
    err_item = next((item for item in group if item["measurement_error"] is not None), None)
    if err_item is not None:
        me = err_item["measurement_error"]
        prov_item["measurement_error"] = {
            "model_id": model_id,
            "dataset": me.get("dataset") or _DEFAULT_ERR_DATASET,
            "mae_deg": me["mae_deg"],
            "loa_deg": list(me["loa_deg"]),
            "run_id": run_id,
        }
    margin_item = next((item for item in group if item["margin_deg_suggested"] is not None), None)
    if margin_item is not None:
        prov_item["margin_deg_suggested"] = margin_item["margin_deg_suggested"]
    # Không đổi `status`; chỉ tính lại mức bằng chứng từ dữ liệu mới.
    prov_item["evidence_level"] = compute_evidence_level(prov_item)


def apply_proposals_to_provenance(
    provenance: Mapping[str, Any], proposals: Mapping[str, Any]
) -> dict[str, Any]:
    """Trả bản sao provenance mới đã cập nhật `calibration`, `measurement_error`, `margin_deg_suggested`."""
    validated = parse_proposals(proposals)
    result: dict[str, Any] = copy.deepcopy(dict(provenance))
    exercises = result.get("exercises")
    if not isinstance(exercises, dict):
        return result
    grouped: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for item in validated["items"]:
        grouped.setdefault((item["exercise_slug"], item["item_key"]), []).append(item)
    model_id = validated["metrics_model_id"]
    run_id = validated["run_id"]
    for (slug, item_key), group in grouped.items():
        ex_entry = exercises.get(slug)
        if not isinstance(ex_entry, dict):
            continue
        items_map = ex_entry.get("items")
        if isinstance(items_map, dict) and isinstance(items_map.get(item_key), dict):
            _update_provenance_item(items_map[item_key], group, model_id, run_id)
    return result

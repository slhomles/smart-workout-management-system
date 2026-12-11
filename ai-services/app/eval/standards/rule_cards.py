"""Bộ sinh thẻ luật Markdown tiếng Việt cho `05-exercise-standards.md` (spec §2.7)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from app.eval.standards.calibration_v3 import NOTE_APPROX_PLANK_PIKE, NOTE_LUNGE_REP_ONLY
from app.eval.standards.proposals import MISSING_DATA_TEXT, parse_proposals
from app.eval.standards.provenance_model import (
    ExerciseProvenance,
    Provenance,
    ProvenanceItem,
    Reference,
    expected_items,
)
from app.eval.standards.rule_cards_format import (
    fmt_num,
    format_evidence_cell,
    format_literature_cell,
    format_measurement_cell,
    format_proposal_cell,
    format_reference_line,
    table_row,
)
from app.video_worker.rules import ExerciseRule, PoseRules

__all__ = ["render_rule_cards"]

_METHOD_LINES: tuple[str, ...] = (
    "## Phương pháp 3 lớp",
    "",
    "Mỗi ngưỡng trong `shared/constants/pose-rules.json` được dựng qua 3 lớp:",
    "",
    "1. **Tài liệu sinh cơ học**: định nghĩa kỹ thuật đúng, góc nhìn và pha cho từng ngưỡng.",
    "2. **Sai số đo**: sai số góc của mô hình đo được ở `ai-pose-keypoint-eval` (E2), dùng làm biên dung sai `margin_deg` và để đổi từ độ thật sang độ mô hình đo được.",
    "3. **Dữ liệu có nhãn**: phân bố biên độ (ROM) trên Penn Action train và ROC trên các lỗi có nhãn của EC3D train (E6).",
    "",
    "Quy tắc phân loại mức bằng chứng (tính tự động):",
    "",
    "- **Mức A**: có `literature` và `calibration` với phương pháp `roc_*`, `n_samples > 0`.",
    '- **Mức B**: có `literature` và có `measurement_error` hoặc `calibration.method = "rom_percentile"`.',
    "- **Mức C**: chỉ có `literature`.",
)

_CARD_HEADER = (
    "| Item | Field | Hiện tại | Đề xuất (độ thật → độ đo) "
    "| Phép đo / định nghĩa góc | Tài liệu | Bằng chứng dữ liệu | Mức | Trạng thái |"
)
_CARD_SEPARATOR = "|---|---|---:|---|---|---|---|---|---|"

_EXERCISE_NOTES: Mapping[str, str] = {
    "plank": NOTE_APPROX_PLANK_PIKE,
    "walking-lunge": NOTE_LUNGE_REP_ONLY,
}


@dataclass(frozen=True)
class _RowContext:
    slug: str
    rule: ExerciseRule
    item_key: str
    field: str | None


def _find_item_source(rule: ExerciseRule, item_key: str) -> object | None:
    if item_key == "rep":
        return rule.rep
    for check in rule.checks:
        if check.mistake_code == item_key:
            return check
    if rule.rep is not None and rule.rep.partial_mistake_code == item_key:
        return rule.rep
    return None


def _current_field_value(rule: ExerciseRule, item_key: str, field: str | None) -> float | None:
    if field is None:
        return None
    source = _find_item_source(rule, item_key)
    raw = getattr(source, field, None) if source is not None else None
    return None if raw is None else float(raw)


def _index_proposals(
    proposals: Mapping[str, Any] | None,
) -> dict[tuple[str, str, str], Mapping[str, Any]]:
    if proposals is None:
        return {}
    validated = parse_proposals(proposals)
    index: dict[tuple[str, str, str], Mapping[str, Any]] = {}
    for item in validated["items"]:
        key = (str(item["exercise_slug"]), str(item["item_key"]), str(item["field"]))
        index.setdefault(key, item)
    return index


def _render_matrix(rules: PoseRules, provenance: Provenance) -> list[str]:
    counts = {"A": 0, "B": 0, "C": 0}
    rows: list[str] = []
    for slug in sorted(rules.exercises):
        ex_prov = provenance.exercises.get(slug)
        for item_key in expected_items(rules.exercises[slug]):
            prov_item = ex_prov.items.get(item_key) if ex_prov is not None else None
            level = prov_item.evidence_level if prov_item is not None else MISSING_DATA_TEXT
            status = prov_item.status if prov_item is not None else MISSING_DATA_TEXT
            if level in counts:
                counts[level] += 1
            rows.append(table_row((f"`{slug}`", f"`{item_key}`", level, status)))
    summary = f"A: {counts['A']} · B: {counts['B']} · C: {counts['C']}"
    return [
        "## Ma trận mức bằng chứng",
        "",
        "| Bài tập | Item | Mức | Trạng thái |",
        "|---|---|---|---|",
        *rows,
        "",
        summary,
    ]


def _build_card_row(
    ctx: _RowContext,
    prov_item: ProvenanceItem | None,
    proposal: Mapping[str, Any] | None,
) -> str:
    field_cell = f"`{ctx.field}`" if ctx.field is not None else "—"
    current_val = _current_field_value(ctx.rule, ctx.item_key, ctx.field)
    level = prov_item.evidence_level if prov_item is not None else MISSING_DATA_TEXT
    status = prov_item.status if prov_item is not None else MISSING_DATA_TEXT
    return table_row((
        f"`{ctx.item_key}`",
        field_cell,
        fmt_num(current_val),
        format_proposal_cell(proposal),
        format_measurement_cell(prov_item),
        format_literature_cell(prov_item),
        format_evidence_cell(prov_item, proposal),
        level,
        status,
    ))


def _render_exercise_card(
    slug: str,
    rule: ExerciseRule,
    ex_prov: ExerciseProvenance | None,
    proposal_index: Mapping[tuple[str, str, str], Mapping[str, Any]],
) -> list[str]:
    rows: list[str] = []
    for item_key, spec in expected_items(rule).items():
        prov_item = ex_prov.items.get(item_key) if ex_prov is not None else None
        fields: tuple[str | None, ...] = spec.threshold_fields or (None,)
        for field in fields:
            proposal = None if field is None else proposal_index.get((slug, item_key, field))
            rows.append(
                _build_card_row(_RowContext(slug, rule, item_key, field), prov_item, proposal)
            )
    lines = [
        f"### {slug}",
        "",
        f"Góc nhìn: {rule.view}",
        "",
        _CARD_HEADER,
        _CARD_SEPARATOR,
        *rows,
    ]
    note = _EXERCISE_NOTES.get(slug)
    if note is not None:
        lines.extend(["", f"> Ghi chú: {note}"])
    return lines


def _render_references(references: Mapping[str, Reference]) -> list[str]:
    lines = ["## Tài liệu tham khảo", ""]
    if not references:
        lines.append(MISSING_DATA_TEXT)
        return lines
    for ref_id in sorted(references):
        lines.append(format_reference_line(ref_id, references[ref_id]))
    return lines


def render_rule_cards(
    rules: PoseRules,
    provenance: Provenance,
    proposals: Mapping[str, Any] | None,
) -> str:
    """Sinh nội dung Markdown tiếng Việt tất định cho `05-exercise-standards.md`."""
    proposal_index = _index_proposals(proposals)
    lines: list[str] = [
        "# Bộ tiêu chuẩn bài tập",
        "",
        f"- **SHA-256 `pose-rules.json`:** `{provenance.rules_sha256}`",
        "",
        *_METHOD_LINES,
        "",
        *_render_matrix(rules, provenance),
        "",
        "## Thẻ luật",
    ]
    for slug in sorted(rules.exercises):
        lines.append("")
        lines.extend(
            _render_exercise_card(
                slug,
                rules.exercises[slug],
                provenance.exercises.get(slug),
                proposal_index,
            )
        )
    lines.append("")
    lines.extend(_render_references(provenance.references))
    return "\n".join(lines) + "\n"

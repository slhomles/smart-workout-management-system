"""Hàm định dạng ô bảng, bằng chứng dữ liệu và dòng tham khảo cho thẻ luật (spec §2.7)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from app.eval.standards.proposals import MISSING_DATA_TEXT
from app.eval.standards.provenance_model import LiteratureCite, ProvenanceItem, Reference

__all__ = [
    "cell",
    "fmt_num",
    "format_evidence_cell",
    "format_literature_cell",
    "format_measurement_cell",
    "format_proposal_cell",
    "format_reference_line",
    "table_row",
]


def _clean_inline(text: str) -> str:
    return text.replace("\r\n", " ").replace("\r", " ").replace("\n", " ").strip()


def cell(value: str) -> str:
    """Escape ký tự `|` và xuống dòng để không làm vỡ bảng Markdown."""
    cleaned = value.replace("\r\n", " ").replace("\r", " ").replace("\n", " ")
    return cleaned.replace("|", r"\|")


def table_row(cells: Sequence[str]) -> str:
    """Ghép một dòng bảng Markdown với mọi ô đã được escape qua `cell`."""
    return "| " + " | ".join(cell(entry) for entry in cells) + " |"


def fmt_num(value: float | None) -> str:
    """Định dạng số thập phân 2 chữ số hoặc chuỗi thiếu số liệu."""
    return MISSING_DATA_TEXT if value is None else f"{value:.2f}"


def format_proposal_cell(proposal: Mapping[str, Any] | None) -> str:
    """Định dạng ô đề xuất `<độ thật> → <độ đo>` từ phần tử `sw-proposals/v1`."""
    if proposal is None:
        return MISSING_DATA_TEXT
    true_text = fmt_num(proposal["true_value_suggested"])
    mapped_text = fmt_num(proposal["mapped_measured"])
    return f"{true_text} → {mapped_text}"


def format_measurement_cell(prov_item: ProvenanceItem | None) -> str:
    """Định dạng ô phép đo và định nghĩa góc tiếng Việt từ item provenance."""
    if prov_item is None:
        return MISSING_DATA_TEXT
    return f"`{prov_item.measurement}`: {prov_item.angle_definition}"


def _format_cite(cite: LiteratureCite) -> str:
    base = f"{cite.claim} [{cite.ref_id}]"
    locator = cite.locator.strip()
    return f"{base}, {locator}" if locator else base


def format_literature_cell(prov_item: ProvenanceItem | None) -> str:
    """Định dạng danh sách trích dẫn tài liệu cho một item provenance."""
    if prov_item is None or not prov_item.literature:
        return MISSING_DATA_TEXT
    return "; ".join(_format_cite(cite) for cite in prov_item.literature)


def _format_rom_evidence(proposal: Mapping[str, Any] | None) -> str | None:
    if proposal is None or proposal["rom"] is None:
        return None
    rom = proposal["rom"]
    return (
        f"ROM p10/p50/p90 = {fmt_num(rom['p10'])} / "
        f"{fmt_num(rom['p50'])} / {fmt_num(rom['p90'])}"
    )


def _extract_auc_pair(
    prov_item: ProvenanceItem | None, proposal: Mapping[str, Any] | None
) -> tuple[float, Sequence[float] | None] | None:
    if prov_item is not None and prov_item.calibration is not None:
        cal = prov_item.calibration
        if cal.auc is not None:
            return cal.auc, cal.auc_ci95
    if proposal is not None and proposal["roc"] is not None:
        roc_data = proposal["roc"]
        return float(roc_data["auc"]), roc_data["auc_ci95"]
    return None


def _format_auc_evidence(
    prov_item: ProvenanceItem | None, proposal: Mapping[str, Any] | None
) -> str | None:
    pair = _extract_auc_pair(prov_item, proposal)
    if pair is None:
        return None
    auc_val, ci = pair
    ci_text = (
        f"[{MISSING_DATA_TEXT}]" if ci is None else f"[{fmt_num(ci[0])}, {fmt_num(ci[1])}]"
    )
    return f"AUC = {fmt_num(auc_val)} {ci_text}"


def _extract_mae_loa(
    prov_item: ProvenanceItem | None, proposal: Mapping[str, Any] | None
) -> tuple[float, Sequence[float]] | None:
    if prov_item is not None and prov_item.measurement_error is not None:
        err = prov_item.measurement_error
        return err.mae_deg, err.loa_deg
    if proposal is not None and proposal["measurement_error"] is not None:
        err_map = proposal["measurement_error"]
        return float(err_map["mae_deg"]), err_map["loa_deg"]
    return None


def _format_mae_evidence(
    prov_item: ProvenanceItem | None, proposal: Mapping[str, Any] | None
) -> str | None:
    pair = _extract_mae_loa(prov_item, proposal)
    if pair is None:
        return None
    mae_deg, loa = pair
    return f"MAE = {fmt_num(mae_deg)}° (LoA {fmt_num(loa[0])}, {fmt_num(loa[1])})"


def _format_margin_evidence(
    prov_item: ProvenanceItem | None, proposal: Mapping[str, Any] | None
) -> str | None:
    margin: float | None = None
    if prov_item is not None and prov_item.margin_deg_suggested is not None:
        margin = prov_item.margin_deg_suggested
    elif proposal is not None and proposal["margin_deg_suggested"] is not None:
        margin = float(proposal["margin_deg_suggested"])
    return None if margin is None else f"margin đề xuất = {fmt_num(margin)}°"


def format_evidence_cell(
    prov_item: ProvenanceItem | None, proposal: Mapping[str, Any] | None
) -> str:
    """Ghép các phần bằng chứng dữ liệu (ROM, AUC, MAE, margin) nối bằng `"; "`."""
    parts = [
        part
        for part in (
            _format_rom_evidence(proposal),
            _format_auc_evidence(prov_item, proposal),
            _format_mae_evidence(prov_item, proposal),
            _format_margin_evidence(prov_item, proposal),
        )
        if part is not None
    ]
    return "; ".join(parts) if parts else MISSING_DATA_TEXT


def _format_venue_year(venue: str | None, year: int | None) -> str | None:
    clean_venue = _clean_inline(venue).rstrip(".") if venue is not None else ""
    if clean_venue and year is not None:
        return f"{clean_venue}, {year}"
    if clean_venue:
        return clean_venue
    return str(year) if year is not None else None


def format_reference_line(ref_id: str, ref: Reference) -> str:
    """Định dạng một dòng tài liệu tham khảo, bỏ qua các trường `None`."""
    parts: list[str] = []
    if ref.authors is not None and ref.authors.strip():
        parts.append(_clean_inline(ref.authors).rstrip("."))
    parts.append(_clean_inline(ref.title).rstrip("."))
    venue_year = _format_venue_year(ref.venue, ref.year)
    if venue_year is not None:
        parts.append(venue_year)
    link = ref.url or ref.doi
    if link is not None and link.strip():
        parts.append(_clean_inline(link))
    parts.append(f"Truy cập {ref.accessed}")
    return f"- [{_clean_inline(ref_id)}] " + ". ".join(parts) + "."

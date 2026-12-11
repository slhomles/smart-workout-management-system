"""Dựng chuỗi báo cáo Markdown tất định cho đếm rep (E7), độ khớp app–worker và bắt lỗi form (E8/E11)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from app.eval.pose_accuracy.report import round_floats

_MISSING = "—"


def _fmt_float(value: float | None) -> str:
    if value is None:
        return _MISSING
    return f"{round_floats(float(value)):.4f}"


def _fmt_ms(value: float | None) -> str:
    if value is None:
        return _MISSING
    return f"{round_floats(float(value), 1):.1f}"


def _fmt_ci(ci: Mapping[str, Any]) -> str:
    value = ci.get("value")
    if value is None:
        return _MISSING
    lo = ci.get("lo")
    hi = ci.get("hi")
    return f"{_fmt_float(value)} [{_fmt_float(lo)}, {_fmt_float(hi)}]"


def _fmt_opt_int(value: int | None) -> str:
    return _MISSING if value is None else str(value)


def _fmt_opt_bool(value: bool | None) -> str:
    if value is None:
        return _MISSING
    return "true" if value else "false"


def _fmt_opt_str(value: str | None) -> str:
    return _MISSING if value is None else value


def _fmt_opt_seq(values: Sequence[Any] | None) -> str:
    if values is None or not values:
        return _MISSING
    return "; ".join(str(item) for item in values)


def _markdown_table(headers: Sequence[str], rows: Sequence[Sequence[str]]) -> str:
    header_line = "| " + " | ".join(headers) + " |"
    sep_line = "| " + " | ".join("---" for _ in headers) + " |"
    body_lines = ["| " + " | ".join(row) + " |" for row in rows]
    return "\n".join([header_line, sep_line, *body_lines])


def _render_rep_summary_section(runs: Sequence[Mapping[str, Any]]) -> str:
    headers = ("pred", "n_videos", "n_missing", "MAE [CI95]", "nMAE", "OBO [CI95]", "exact [CI95]")
    rows = []
    for run in runs:
        metrics = run["metrics"]
        ci95 = metrics["ci95"]
        rows.append([
            str(run["pred"]),
            str(metrics["n_videos"]),
            str(metrics["n_missing"]),
            _fmt_ci(ci95["mae"]),
            _fmt_float(metrics["nmae"]),
            _fmt_ci(ci95["obo"]),
            _fmt_ci(ci95["exact"]),
        ])
    body = _markdown_table(headers, rows) if rows else _MISSING
    return f"## Tổng hợp theo lần chạy\n\n{body}"


def _render_rep_per_class_section(runs: Sequence[Mapping[str, Any]]) -> str:
    headers = ("pred", "class", "n_videos", "MAE", "nMAE", "OBO", "exact")
    rows: list[list[str]] = []
    for run in runs:
        per_class = run["metrics"]["per_class"]
        for cls_name in sorted(per_class):
            cls_m = per_class[cls_name]
            rows.append([
                str(run["pred"]),
                str(cls_name),
                str(cls_m["n_videos"]),
                _fmt_float(cls_m["mae"]),
                _fmt_float(cls_m["nmae"]),
                _fmt_float(cls_m["obo"]),
                _fmt_float(cls_m["exact"]),
            ])
    body = _markdown_table(headers, rows) if rows else _MISSING
    return f"## Theo lớp\n\n{body}"


def render_rep_markdown(payload: Mapping[str, Any]) -> str:
    """Dựng báo cáo Markdown `rep_metrics.md` cho lệnh `score-reps`."""
    runs: Sequence[Mapping[str, Any]] = payload["runs"]
    sections = (
        "# Đánh giá đếm rep (E7)",
        f"- Nhãn: `{payload['gt']}` (`{payload['gt_kind']}`)",
        _render_rep_summary_section(runs),
        _render_rep_per_class_section(runs),
    )
    return "\n\n".join(sections) + "\n"


def _render_parity_summary_section(payload: Mapping[str, Any]) -> str:
    rows = [
        ["n_sequences", str(payload["n_sequences"])],
        ["n_compared", str(payload["n_compared"])],
        ["n_missing", str(payload["n_missing"])],
        ["n_missing_ts", str(payload["n_missing_ts"])],
        ["n_missing_py", str(payload["n_missing_py"])],
        ["n_rules_mismatch", str(payload["n_rules_mismatch"])],
        ["rep_count_match_rate", _fmt_float(payload["rep_count_match_rate"])],
        ["start_offset_diff_mean_ms", _fmt_ms(payload["start_offset_diff_mean_ms"])],
        ["start_offset_diff_median_ms", _fmt_ms(payload["start_offset_diff_median_ms"])],
        ["jaccard_mean", _fmt_float(payload["jaccard_mean"])],
    ]
    return "## Tổng hợp\n\n" + _markdown_table(("Chỉ số", "Giá trị"), rows)


def _render_parity_known_diffs(known_differences: Sequence[str]) -> str:
    if not known_differences:
        return f"## Khác biệt đã biết (hạn chế)\n\n{_MISSING}"
    bullets = "\n".join(f"- {item}" for item in known_differences)
    return f"## Khác biệt đã biết (hạn chế)\n\n{bullets}"


def _parity_sequence_row(seq: Mapping[str, Any]) -> list[str]:
    return [
        str(seq["sequence_id"]),
        str(seq["exercise_slug"]),
        str(seq["status"]),
        _fmt_opt_str(seq["missing_side"]),
        _fmt_opt_int(seq["rep_count_ts"]),
        _fmt_opt_int(seq["rep_count_py"]),
        _fmt_opt_bool(seq["is_rep_count_match"]),
        _fmt_opt_seq(seq["start_offset_diffs_ms"]),
        _fmt_opt_seq(seq["codes_ts"]),
        _fmt_opt_seq(seq["codes_py"]),
        _fmt_float(seq["jaccard"]),
        _fmt_opt_bool(seq["is_same_rules"]),
    ]


def _render_parity_sequences_section(sequences: Sequence[Mapping[str, Any]]) -> str:
    headers = (
        "sequence_id", "exercise_slug", "status", "missing_side",
        "rep_count_ts", "rep_count_py", "is_rep_count_match",
        "start_offset_diffs_ms", "codes_ts", "codes_py", "jaccard", "is_same_rules",
    )
    rows = [_parity_sequence_row(seq) for seq in sequences]
    body = _markdown_table(headers, rows) if rows else _MISSING
    return f"## Theo chuỗi\n\n{body}"


def render_parity_markdown(payload: Mapping[str, Any]) -> str:
    """Dựng báo cáo Markdown `parity.md` cho lệnh `parity`."""
    sections = (
        "# Độ khớp app–worker",
        f"- Phía app (`a`): `{payload['a']}` · Phía worker (`b`): `{payload['b']}`",
        _render_parity_summary_section(payload),
        _render_parity_known_diffs(payload["known_differences"]),
        _render_parity_sequences_section(payload["sequences"]),
    )
    return "\n\n".join(sections) + "\n"


def _render_form_overview_section(payload: Mapping[str, Any]) -> str:
    rows = [
        ["n_sequences", str(payload["n_sequences"])],
        ["n_scored", str(payload["n_scored"])],
        ["n_missing", str(payload["n_missing"])],
        ["n_extra_predictions", str(payload["n_extra_predictions"])],
        ["macro_f1", _fmt_float(payload["macro_f1"])],
    ]
    meta = f"- Dự đoán: `{payload['pred']}` · Chuỗi C4: `{payload['sequences']}`"
    return f"{meta}\n\n" + _markdown_table(("Chỉ số", "Giá trị"), rows)


def _render_form_per_code_section(per_code: Sequence[Mapping[str, Any]]) -> str:
    headers = ("act", "code", "support", "tp", "fp", "fn", "precision", "recall", "f1")
    rows = [
        [
            str(item["act"]),
            str(item["code"]),
            str(item["support"]),
            str(item["tp"]),
            str(item["fp"]),
            str(item["fn"]),
            _fmt_float(item["precision"]),
            _fmt_float(item["recall"]),
            _fmt_float(item["f1"]),
        ]
        for item in per_code
    ]
    body = _markdown_table(headers, rows) if rows else _MISSING
    return f"## Chỉ số theo mã lỗi\n\n{body}"


def _render_confusion_sections(confusion: Mapping[str, Mapping[str, Any]]) -> list[str]:
    sections: list[str] = []
    for act in sorted(confusion):
        mat = confusion[act]
        headers = ["expected / predicted", *(str(col) for col in mat["cols"])]
        rows = [
            [str(row_name), *(str(cell) for cell in counts)]
            for row_name, counts in zip(mat["rows"], mat["counts"], strict=True)
        ]
        sections.append(f"## Ma trận nhầm lẫn — {act}\n\n" + _markdown_table(headers, rows))
    return sections


def _false_alarm_row(scope: str, block: Mapping[str, Any]) -> list[str]:
    return [
        scope,
        str(block["n_sequences"]),
        str(block["alarms"]),
        _fmt_float(block["minutes"]),
        _fmt_float(block["per_minute"]),
    ]


def _render_false_alarms_section(false_alarms: Mapping[str, Any]) -> str:
    headers = ("scope", "n_sequences", "alarms", "minutes", "per_minute")
    rows = [_false_alarm_row("overall", false_alarms["overall"])]
    per_act: Mapping[str, Mapping[str, Any]] = false_alarms["per_act"]
    for act in sorted(per_act):
        rows.append(_false_alarm_row(act, per_act[act]))
    return "## Báo nhầm mỗi phút\n\n" + _markdown_table(headers, rows)


def _render_uncovered_section(uncovered: Sequence[Mapping[str, Any]]) -> str:
    if not uncovered:
        return f"## Chưa bao phủ\n\n{_MISSING}"
    rows = [
        [str(item["act"]), str(item["label"]), str(item["n_sequences"])]
        for item in uncovered
    ]
    return "## Chưa bao phủ\n\n" + _markdown_table(("act", "label", "n_sequences"), rows)


def render_form_markdown(payload: Mapping[str, Any]) -> str:
    """Dựng báo cáo Markdown `form_metrics.md` cho lệnh `score-form`."""
    sections: list[str] = [
        "# Bắt lỗi form (E8) và báo nhầm mỗi phút (E11)",
        _render_form_overview_section(payload),
        _render_form_per_code_section(payload["per_code"]),
        *_render_confusion_sections(payload["confusion"]),
        _render_false_alarms_section(payload["false_alarms"]),
        _render_uncovered_section(payload["uncovered"]),
    ]
    return "\n\n".join(sections) + "\n"

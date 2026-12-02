"""Cấu trúc dữ liệu kết quả và trình xuất báo cáo Markdown/JSON cho AI benchmark."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class ModeMetrics:
    """Chỉ số phân tích pose của một chế độ (raw hoặc stabilized) trên một clip."""

    reps: int
    full_rom_reps: int
    measured_frames: int
    total_frames: int
    correct_form_pct: float | None
    overall_score: float | None
    violations: tuple[str, ...]


@dataclass(frozen=True)
class VideoEvalRow:
    """Một dòng so sánh BEFORE (raw) vs AFTER (stabilized) trên một (video, điều kiện nhiễu)."""

    sample_id: str
    exercise_slug: str
    condition: str
    fps: float
    expected_reps: int | None
    raw: ModeMetrics
    stabilized: ModeMetrics
    ms_per_frame: float


@dataclass(frozen=True)
class EquipmentEvalRow:
    """Kết quả nhận diện thiết bị trên một (ảnh, điều kiện nhiễu)."""

    sample_id: str
    expected_label: str
    condition: str
    top1_label: str | None
    top1_conf: float
    top3_hit: bool
    latency_ms: int


@dataclass(frozen=True)
class BenchmarkReport:
    """Tổng hợp kết quả benchmark cho cả pose video và equipment image."""

    pose_weights: str
    equipment_model: str | None
    h264_verified: bool | None
    videos: tuple[VideoEvalRow, ...]
    equipment: tuple[EquipmentEvalRow, ...]


def compute_noise_drift(rows: tuple[VideoEvalRow, ...]) -> dict[str, float]:
    """Tính độ lệch rep trung bình giữa clip nhiễu và clip sạch (càng nhỏ càng bền nhiễu)."""
    clean_raw: dict[str, int] = {}
    clean_stab: dict[str, int] = {}
    for row in rows:
        if row.condition == "clean":
            clean_raw[row.sample_id] = row.raw.reps
            clean_stab[row.sample_id] = row.stabilized.reps
    raw_drifts: list[int] = []
    stab_drifts: list[int] = []
    for row in rows:
        if row.condition != "clean" and row.sample_id in clean_raw:
            raw_drifts.append(abs(row.raw.reps - clean_raw[row.sample_id]))
            stab_drifts.append(abs(row.stabilized.reps - clean_stab[row.sample_id]))
    n = max(1, len(raw_drifts))
    return {
        "noisy_cases": float(len(raw_drifts)),
        "raw_mean_rep_drift": round(sum(raw_drifts) / n, 2),
        "stabilized_mean_rep_drift": round(sum(stab_drifts) / n, 2),
        "raw_total_rep_drift": float(sum(raw_drifts)),
        "stabilized_total_rep_drift": float(sum(stab_drifts)),
    }


def compute_rep_accuracy(rows: Sequence[VideoEvalRow]) -> dict[str, float]:
    """Tính MAE và tỷ lệ khớp tuyệt đối số rep so với nhãn `expected_reps`."""
    raw_abs_err = 0
    stab_abs_err = 0
    raw_exact = 0
    stab_exact = 0
    labeled = 0
    for row in rows:
        expected = row.expected_reps
        if expected is None:
            continue
        labeled += 1
        raw_abs_err += abs(row.raw.reps - expected)
        stab_abs_err += abs(row.stabilized.reps - expected)
        raw_exact += int(row.raw.reps == expected)
        stab_exact += int(row.stabilized.reps == expected)
    if labeled == 0:
        return {
            "labeled_cases": 0.0,
            "raw_mae": 0.0,
            "stabilized_mae": 0.0,
            "raw_exact_match_pct": 0.0,
            "stabilized_exact_match_pct": 0.0,
        }
    return {
        "labeled_cases": float(labeled),
        "raw_mae": round(raw_abs_err / labeled, 2),
        "stabilized_mae": round(stab_abs_err / labeled, 2),
        "raw_exact_match_pct": round(100.0 * raw_exact / labeled, 2),
        "stabilized_exact_match_pct": round(100.0 * stab_exact / labeled, 2),
    }


def _render_accuracy_lines(rows: Sequence[VideoEvalRow]) -> list[str]:
    accuracy = compute_rep_accuracy(rows)
    labeled = int(accuracy["labeled_cases"])
    if labeled == 0:
        return []
    return [
        f"- **Độ chính xác so với expected_reps ({labeled} ca có nhãn):** "
        f"MAE Raw = `{accuracy['raw_mae']}` -> Stabilized = `{accuracy['stabilized_mae']}`; "
        f"Exact Match Raw = `{accuracy['raw_exact_match_pct']}%` -> "
        f"Stabilized = `{accuracy['stabilized_exact_match_pct']}%`",
    ]


def _fmt_pct(value: float | None) -> str:
    return "-" if value is None else f"{value:.1f}%"


def _render_video_table(rows: tuple[VideoEvalRow, ...]) -> list[str]:
    lines = [
        "## Pose Video Benchmark (Before: Raw vs After: Tracker + Stabilizer)",
        "",
        "| Video | Exercise | Condition | Raw Reps | Stab Reps | Raw Form | Stab Form | Det% | ms/f |",
        "|---|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for r in rows:
        det = 100.0 * r.stabilized.measured_frames / max(1, r.stabilized.total_frames)
        lines.append(
            f"| `{r.sample_id}` | `{r.exercise_slug}` | `{r.condition}` | "
            f"{r.raw.reps} | {r.stabilized.reps} | {_fmt_pct(r.raw.correct_form_pct)} | "
            f"{_fmt_pct(r.stabilized.correct_form_pct)} | {det:.0f}% | {r.ms_per_frame:.1f} |"
        )
    drift = compute_noise_drift(rows)
    if drift["noisy_cases"] > 0:
        lines.extend([
            "",
            f"- **Độ lệch rep trung bình khi có nhiễu ({int(drift['noisy_cases'])} ca):** "
            f"Raw = `{drift['raw_mean_rep_drift']}` (tổng lệch `{int(drift['raw_total_rep_drift'])}`) -> "
            f"Stabilized = `{drift['stabilized_mean_rep_drift']}` (tổng lệch `{int(drift['stabilized_total_rep_drift'])}`)",
        ])
    accuracy_lines = _render_accuracy_lines(rows)
    if accuracy_lines:
        if drift["noisy_cases"] == 0:
            lines.append("")
        lines.extend(accuracy_lines)
    return lines


def _render_equipment_table(rows: tuple[EquipmentEvalRow, ...]) -> list[str]:
    lines = [
        "",
        "## Equipment Classification Benchmark",
        "",
        "| Sample | Condition | Expected | Top-1 | Conf | Top-3 Hit | ms |",
        "|---|---|---|---|---:|:---:|---:|",
    ]
    for r in rows:
        hit = "YES" if r.top3_hit else "NO"
        lines.append(
            f"| `{r.sample_id}` | `{r.condition}` | `{r.expected_label}` | "
            f"`{r.top1_label or '-'}` | {r.top1_conf:.2f} | {hit} | {r.latency_ms} |"
        )
    total = len(rows)
    if total > 0:
        top1_hits = sum(1 for r in rows if r.top1_label == r.expected_label)
        top3_hits = sum(1 for r in rows if r.top3_hit)
        lines.extend([
            "",
            f"- **Tổng hợp ảnh thiết bị:** Top-1 = `{top1_hits}/{total}` ({100.0 * top1_hits / total:.0f}%), "
            f"Top-3 = `{top3_hits}/{total}` ({100.0 * top3_hits / total:.0f}%)",
        ])
    return lines


def render_markdown(report: BenchmarkReport) -> str:
    """Xuất báo cáo Markdown so sánh trực quan kết quả trước và sau cải tiến."""
    h264_str = "N/A" if report.h264_verified is None else ("PASS (h264 / yuv420p)" if report.h264_verified else "FAIL")
    lines = [
        "# Smart Workout AI — Real-Video & Noise Benchmark Report",
        "",
        f"- **Pose model:** `{report.pose_weights}`",
        f"- **Equipment model:** `{report.equipment_model or 'skipped'}`",
        f"- **Output H.264 playback check:** `{h264_str}`",
        "",
    ]
    if report.videos:
        lines.extend(_render_video_table(report.videos))
    if report.equipment:
        lines.extend(_render_equipment_table(report.equipment))
    return "\n".join(lines) + "\n"


def to_json_dict(report: BenchmarkReport) -> dict[str, Any]:
    """Chuyển `BenchmarkReport` sang dict tuần tự hoá JSON kèm thống kê tổng hợp."""
    payload = asdict(report)
    payload["summary"] = compute_noise_drift(report.videos)
    payload["accuracy"] = compute_rep_accuracy(report.videos)
    return payload

"""Mô phỏng góc đặt camera E3, khung xương squat tổng hợp và xuất báo cáo (spec §2.5)."""

import csv
import math
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import SW12_COUNT
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.projection import (
    MEASUREMENTS,
    BodyFrame,
    CameraSpec,
    build_body_frame,
    measure_2d,
    measure_3d,
    project_2d,
    shoulder_torso_ratio,
    validate_up_axis,
)

# Ngưỡng tỉ lệ vai/thân tối đa cho góc quay nghiêng trong app (`frontend/src/screens/ai-trainer/framing.ts`).
SIDE_VIEW_MAX_RATIO = 0.55
REPORT_ERROR_THRESHOLDS: tuple[float, ...] = (5.0, 10.0)
_YAW_CSV_HEADER = ("yaw_deg", "pitch_deg", "measurement", "median_abs_err", "p95_abs_err", "n")
_RATIO_CSV_HEADER = ("yaw_deg", "pitch_deg", "median_ratio", "p5_ratio", "p95_ratio", "n")
_SYNTHETIC_FRAME_COUNT = 31


@dataclass(frozen=True)
class YawErrorRow:
    """Thống kê sai số góc `|2D - 3D|` (độ) cho một tổ hợp `(yaw, pitch, measurement)`."""

    yaw: int
    pitch: int
    measurement: str
    median_abs_err: float | None
    p95_abs_err: float | None
    n: int


@dataclass(frozen=True)
class YawRatioRow:
    """Thống kê tỉ lệ vai/thân cho một tổ hợp `(yaw, pitch)`."""

    yaw: int
    pitch: int
    median: float | None
    p5: float | None
    p95: float | None
    n: int


@dataclass(frozen=True)
class YawSimResult:
    """Kết quả mô phỏng E3 theo lưới `(yaw, pitch)` với thứ tự dòng cố định."""

    errors: tuple[YawErrorRow, ...]
    ratios: tuple[YawRatioRow, ...]


@dataclass(frozen=True)
class _PreparedFrame:
    points3d: np.ndarray
    frame: BodyFrame
    true_values: dict[str, float | None]


def _parse_int_angles(values: Iterable[int], name: str) -> tuple[int, ...]:
    parsed: list[int] = []
    for raw in values:
        if isinstance(raw, bool) or not isinstance(raw, int):
            raise EvalConfigError(f"{name} chỉ chấp nhận góc nguyên độ, nhận {raw!r}")
        parsed.append(raw)
    if not parsed:
        raise EvalConfigError(f"{name} không được rỗng")
    return tuple(parsed)


def _prepare_frames(sequences: Iterable[Sequence3D], up_axis: int) -> list[_PreparedFrame]:
    prepared: list[_PreparedFrame] = []
    for seq in sequences:
        joints = seq.joints3d
        if not isinstance(joints, np.ndarray) or joints.ndim != 3 or joints.shape[1:] != (SW12_COUNT, 3):
            raise EvalConfigError(f"joints3d của {seq.sequence_id!r} phải có shape (T, {SW12_COUNT}, 3)")
        for frame_pts in joints:
            body_frame = build_body_frame(frame_pts, up_axis=up_axis)
            if body_frame is None:
                continue
            true_vals = {name: measure_3d(frame_pts, name, body_frame) for name in MEASUREMENTS}
            prepared.append(_PreparedFrame(frame_pts, body_frame, true_vals))
    return prepared


def _collect_frame_samples(
    prepared: _PreparedFrame,
    camera: CameraSpec,
    errs_by_measurement: dict[str, list[float]],
    ratios: list[float],
) -> None:
    pts2d = project_2d(prepared.points3d, prepared.frame, camera)
    if pts2d is None:
        return
    ratio = shoulder_torso_ratio(pts2d)
    if ratio is not None:
        ratios.append(ratio)
    for name in MEASUREMENTS:
        true_val = prepared.true_values[name]
        if true_val is None:
            continue
        proj_val = measure_2d(pts2d, name)
        if proj_val is not None:
            errs_by_measurement[name].append(abs(proj_val - true_val))


def _summarize_errors(yaw: int, pitch: int, errs: dict[str, list[float]]) -> list[YawErrorRow]:
    rows: list[YawErrorRow] = []
    for name in MEASUREMENTS:
        samples = errs[name]
        if not samples:
            rows.append(YawErrorRow(yaw, pitch, name, None, None, 0))
            continue
        arr = np.asarray(samples, dtype=np.float64)
        med, p95 = float(np.percentile(arr, 50)), float(np.percentile(arr, 95))
        rows.append(YawErrorRow(yaw, pitch, name, med, p95, len(samples)))
    return rows


def _summarize_ratio(yaw: int, pitch: int, ratios: list[float]) -> YawRatioRow:
    if not ratios:
        return YawRatioRow(yaw, pitch, None, None, None, 0)
    arr = np.asarray(ratios, dtype=np.float64)
    p50, p5, p95 = float(np.percentile(arr, 50)), float(np.percentile(arr, 5)), float(np.percentile(arr, 95))
    return YawRatioRow(yaw, pitch, p50, p5, p95, len(ratios))


def _evaluate_camera(frames: list[_PreparedFrame], yaw: int, pitch: int) -> tuple[list[YawErrorRow], YawRatioRow]:
    camera = CameraSpec(yaw_deg=float(yaw), pitch_deg=float(pitch))
    errs: dict[str, list[float]] = {name: [] for name in MEASUREMENTS}
    ratios: list[float] = []
    for prepared in frames:
        _collect_frame_samples(prepared, camera, errs, ratios)
    return _summarize_errors(yaw, pitch, errs), _summarize_ratio(yaw, pitch, ratios)


def run_yaw_sim(
    sequences: Iterable[Sequence3D], yaws: Iterable[int], pitches: Iterable[int], *, up_axis: int = 2
) -> YawSimResult:
    """Chạy mô phỏng sai số góc 2D và tỉ lệ vai/thân trên tập chuỗi 3D theo lưới `(yaw, pitch)`."""
    axis = validate_up_axis(up_axis)
    yaw_list, pitch_list = _parse_int_angles(yaws, "yaws"), _parse_int_angles(pitches, "pitches")
    for pitch in pitch_list:
        if abs(pitch) >= 90:
            raise EvalConfigError(f"pitch phải nằm trong (-90, 90), nhận {pitch!r}")
    frames = _prepare_frames(sequences, axis)
    all_errors: list[YawErrorRow] = []
    all_ratios: list[YawRatioRow] = []
    for yaw in yaw_list:
        for pitch in pitch_list:
            err_rows, ratio_row = _evaluate_camera(frames, yaw, pitch)
            all_errors.extend(err_rows)
            all_ratios.append(ratio_row)
    return YawSimResult(errors=tuple(all_errors), ratios=tuple(all_ratios))


def max_yaw_for_error(result: YawSimResult, max_err: float, pitch: int = 0) -> int | None:
    """Trả yaw lớn nhất ở `pitch` mà p95 sai số của mọi phép đo đều hợp lệ và `<= max_err`."""
    by_yaw: dict[int, list[YawErrorRow]] = {}
    for row in result.errors:
        if row.pitch == pitch:
            by_yaw.setdefault(row.yaw, []).append(row)
    valid_yaws = [
        yaw
        for yaw, rows in by_yaw.items()
        if all(row.p95_abs_err is not None and row.p95_abs_err <= max_err for row in rows)
    ]
    return max(valid_yaws) if valid_yaws else None


def _squat_frame_sw12(phase: float) -> np.ndarray:
    """Dựng 1 khung SW12 (12, 3) theo pha squat `phase ∈ [0, 1]` (z hướng lên, trái phía +x)."""
    shin_rad, thigh_rad, torso_rad = (
        math.radians(5.0 + 23.0 * phase),
        math.radians(-8.0 + 86.0 * phase),
        math.radians(10.0 + 26.0 * phase),
    )
    knee_y, knee_z = 0.42 * math.sin(shin_rad), 0.05 + 0.42 * math.cos(shin_rad)
    hip_y, hip_z = knee_y - 0.44 * math.sin(thigh_rad), knee_z + 0.44 * math.cos(thigh_rad)
    shoulder_y, shoulder_z = hip_y + 0.50 * math.sin(torso_rad), hip_z + 0.50 * math.cos(torso_rad)
    elbow_y, elbow_z = shoulder_y + 0.16, shoulder_z - 0.24
    wrist_y, wrist_z = elbow_y + 0.24, elbow_z + 0.10
    # Toạ độ x đối xứng hai bên (trái +x, phải -x) theo quy ước EC3D §6 ý 1.
    joints_yz = (
        (0.19, shoulder_y, shoulder_z), (0.22, elbow_y, elbow_z), (0.19, wrist_y, wrist_z),
        (0.12, hip_y, hip_z), (0.13, knee_y, knee_z), (0.12, 0.0, 0.05),
    )
    rows = [[sign * half_x, y_val, z_val] for half_x, y_val, z_val in joints_yz for sign in (1.0, -1.0)]
    return np.asarray(rows, dtype=np.float64)


def synthetic_squat_sequences() -> list[Sequence3D]:
    """Dựng 1 chuỗi squat 3D tổng hợp tất định để chạy E3 khi chưa có dữ liệu EC3D."""
    phases = [0.5 * (1.0 - math.cos(2.0 * math.pi * idx / (_SYNTHETIC_FRAME_COUNT - 1))) for idx in range(_SYNTHETIC_FRAME_COUNT)]
    joints3d = np.stack([_squat_frame_sw12(phase) for phase in phases], axis=0)
    return [Sequence3D(
        sequence_id="synthetic:squat:0", act="SQUAT", exercise_slug="barbell-back-squat",
        subject_id="synthetic", label="1", label_name="correct", split="train", fps=30.0, joints3d=joints3d,
    )]


def _fmt_float(value: float | None) -> str:
    return "" if value is None else f"{value:.4f}"


def _write_csv(path: Path, header: tuple[str, ...], rows: Iterable[tuple[object, ...]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def _select_reference_pitch(result: YawSimResult) -> int:
    pitches = [row.pitch for row in result.errors] or [row.pitch for row in result.ratios]
    if 0 in pitches:
        return 0
    return pitches[0] if pitches else 0


def _ratio_comparison(median_ratio: float | None) -> str:
    if median_ratio is None:
        return "không có"
    status = "≤ ngưỡng (đạt)" if median_ratio <= SIDE_VIEW_MAX_RATIO else "> ngưỡng (vượt)"
    return f"{median_ratio:.4f} so với {SIDE_VIEW_MAX_RATIO:.2f}: {status}"


def _render_threshold_row(
    result: YawSimResult, limit: float, ref_pitch: int, ratio_by_yaw: dict[int, YawRatioRow]
) -> str:
    limit_yaw = max_yaw_for_error(result, limit, pitch=ref_pitch)
    ratio_row = None if limit_yaw is None else ratio_by_yaw.get(limit_yaw)
    median = None if ratio_row is None else ratio_row.median
    yaw_text = "không có" if limit_yaw is None else f"{limit_yaw}°"
    median_text = "không có" if median is None else f"{median:.4f}"
    return f"| {limit:.0f}° | {yaw_text} | {median_text} | {_ratio_comparison(median)} |"


def _render_ratio_lines(ratios: tuple[YawRatioRow, ...], ref_pitch: int) -> list[str]:
    rows: list[str] = []
    for row in ratios:
        if row.pitch != ref_pitch:
            continue
        med = _fmt_float(row.median) or "—"
        low = _fmt_float(row.p5) or "—"
        high = _fmt_float(row.p95) or "—"
        rows.append(f"| {row.yaw} | {med} | {low} | {high} | {row.n} |")
    return rows


def _render_markdown(result: YawSimResult) -> str:
    ref_pitch = _select_reference_pitch(result)
    ratio_by_yaw = {row.yaw: row for row in result.ratios if row.pitch == ref_pitch}
    lines = [
        "# Mô phỏng góc đặt camera (E3)",
        "",
        f"- Pitch tham chiếu: `{ref_pitch}°`",
        f"- Ngưỡng tỉ lệ vai/thân góc nghiêng (`SIDE_VIEW_MAX_RATIO`): `{SIDE_VIEW_MAX_RATIO:.2f}`",
        "",
        "## Tổng hợp yaw tối đa theo ngưỡng sai số p95",
        "",
        "| Ngưỡng sai số p95 | Yaw tối đa | Tỉ lệ vai/thân trung vị | So sánh với 0.55 |",
        "|---|---|---|---|",
        *[_render_threshold_row(result, limit, ref_pitch, ratio_by_yaw) for limit in REPORT_ERROR_THRESHOLDS],
        "",
        "## Tỉ lệ vai/thân theo yaw",
        "",
        "| Yaw (°) | Trung vị | p5 | p95 | n |",
        "|---|---|---|---|---|",
        *_render_ratio_lines(result.ratios, ref_pitch),
    ]
    return "\n".join(lines) + "\n"


def write_yaw_sim(result: YawSimResult, out_dir: Path) -> list[Path]:
    """Xuất `yaw_sim.csv`, `ratio.csv`, `yaw_sim.md` (UTF-8, newline `\\n`, tất định từng byte)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    yaw_csv, ratio_csv, md_path = out_dir / "yaw_sim.csv", out_dir / "ratio.csv", out_dir / "yaw_sim.md"
    error_rows = ((r.yaw, r.pitch, r.measurement, _fmt_float(r.median_abs_err), _fmt_float(r.p95_abs_err), r.n) for r in result.errors)
    ratio_rows = ((r.yaw, r.pitch, _fmt_float(r.median), _fmt_float(r.p5), _fmt_float(r.p95), r.n) for r in result.ratios)
    _write_csv(yaw_csv, _YAW_CSV_HEADER, error_rows)
    _write_csv(ratio_csv, _RATIO_CSV_HEADER, ratio_rows)
    md_path.write_text(_render_markdown(result), encoding="utf-8", newline="\n")
    return [yaw_csv, ratio_csv, md_path]

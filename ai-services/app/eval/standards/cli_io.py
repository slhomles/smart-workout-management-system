"""Đọc/ghi JSON, JSONL `Sequence3D` và parse tham số cho CLI `app.eval.standards` (spec §2.9)."""

from __future__ import annotations

import json
import math
from collections import Counter
from collections.abc import Sequence
from pathlib import Path
from typing import Any, NoReturn

import numpy as np

from app.eval.pose_data.checks import (
    expect_finite_number,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.joints import SW12_COUNT
from app.eval.pose_data.records import GtRecord, parse_gt_record, read_jsonl
from app.eval.standards.ec3d import Sequence3D
from app.video_worker.rules import PoseRules, load_pose_rules

_COORD_DIMS = 3


def _reject_constant(name: str) -> NoReturn:
    raise ValueError(f"hằng số {name} không hợp lệ trong JSON")


def read_required_json(path: Path) -> dict[str, Any]:
    """Đọc tệp JSON object bắt buộc; thiếu tệp, hỏng JSON hoặc sai kiểu gốc ném `EvalConfigError`."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy tệp JSON: {path}")
    try:
        raw = json.loads(path.read_text(encoding="utf-8"), parse_constant=_reject_constant)
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        raise EvalConfigError(f"không đọc được JSON tại {path}: {exc}") from exc
    if not isinstance(raw, dict):
        raise EvalConfigError(f"gốc JSON tại {path} phải là object")
    return raw


def load_rules_with_bytes(path: Path) -> tuple[PoseRules, bytes]:
    """Đọc file `pose-rules.json` trả về cặp `(PoseRules, bytes_thô)`; thiếu file ném `EvalConfigError`."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy file luật tư thế: {path}")
    raw_bytes = path.read_bytes()
    return load_pose_rules(path), raw_bytes


def sequence_to_dict(seq: Sequence3D) -> dict[str, Any]:
    """Chuyển `Sequence3D` sang dict JSON với `joints3d` đổi thành danh sách lồng nhau."""
    return {
        "sequence_id": seq.sequence_id,
        "act": seq.act,
        "exercise_slug": seq.exercise_slug,
        "subject_id": seq.subject_id,
        "label": seq.label,
        "label_name": seq.label_name,
        "split": seq.split,
        "fps": seq.fps,
        "joints3d": seq.joints3d.tolist(),
    }


def write_sequences_jsonl(path: Path, sequences: Sequence[Sequence3D]) -> None:
    """Ghi danh sách `Sequence3D` ra JSONL UTF-8 (newline `\\n`, cấm NaN/Inf)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for seq in sequences:
            line = json.dumps(
                sequence_to_dict(seq),
                ensure_ascii=False,
                separators=(",", ":"),
                allow_nan=False,
            )
            handle.write(f"{line}\n")


def _parse_point3d(raw: object, path: str) -> tuple[float, float, float]:
    coords = expect_list(raw, path, length=_COORD_DIMS)
    return (
        expect_finite_number(coords[0], f"{path}[0]"),
        expect_finite_number(coords[1], f"{path}[1]"),
        expect_finite_number(coords[2], f"{path}[2]"),
    )


def _parse_joints3d(raw: object) -> np.ndarray:
    frames_raw = expect_list(raw, "joints3d")
    if not frames_raw:
        fail("joints3d", "phải có ít nhất 1 khung hình")
    frames: list[list[tuple[float, float, float]]] = []
    for frame_idx, frame_raw in enumerate(frames_raw):
        joints_raw = expect_list(frame_raw, f"joints3d[{frame_idx}]", length=SW12_COUNT)
        frames.append([
            _parse_point3d(pt, f"joints3d[{frame_idx}][{joint_idx}]")
            for joint_idx, pt in enumerate(joints_raw)
        ])
    return np.asarray(frames, dtype=np.float64)


def parse_sequence_record(obj: object) -> Sequence3D:
    """Kiểm một JSON object `Sequence3D`; sai schema/kiểu ném `EvalContractError`."""
    raw = expect_object(obj, "")
    fps = expect_finite_number(require_key(raw, "fps"), "fps")
    if fps <= 0.0:
        fail("fps", "phải lớn hơn 0")
    return Sequence3D(
        sequence_id=expect_str(require_key(raw, "sequence_id"), "sequence_id"),
        act=expect_str(require_key(raw, "act"), "act"),
        exercise_slug=expect_str(require_key(raw, "exercise_slug"), "exercise_slug"),
        subject_id=expect_str(require_key(raw, "subject_id"), "subject_id"),
        label=expect_str(require_key(raw, "label"), "label"),
        label_name=expect_str(require_key(raw, "label_name"), "label_name"),
        split=expect_str(require_key(raw, "split"), "split"),
        fps=fps,
        joints3d=_parse_joints3d(require_key(raw, "joints3d")),
    )


def read_sequences_jsonl(path: Path) -> list[Sequence3D]:
    """Đọc JSONL `Sequence3D`; thiếu file ném `EvalConfigError`, dòng hỏng ném `EvalContractError`."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy file chuỗi EC3D JSONL: {path}")
    try:
        return read_jsonl(path, parse_sequence_record)
    except (OSError, UnicodeDecodeError) as exc:
        raise EvalConfigError(f"không đọc được file chuỗi EC3D ({path}): {exc}") from exc


def read_gt_jsonl(path: Path) -> list[GtRecord]:
    """Đọc JSONL ground truth C2; thiếu file ném `EvalConfigError`, dòng lỗi ném `EvalContractError`."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy file GT Penn JSONL: {path}")
    try:
        return read_jsonl(path, parse_gt_record)
    except (OSError, UnicodeDecodeError) as exc:
        raise EvalConfigError(f"không đọc được file GT ({path}): {exc}") from exc


def _parse_strict_int(token: str, name: str) -> int:
    text = token.strip()
    if not text:
        raise EvalConfigError(f"tham số --{name} chứa phần tử rỗng")
    try:
        return int(text)
    except ValueError as exc:
        raise EvalConfigError(f"tham số --{name} cần số nguyên, nhận {token!r}") from exc


def parse_int_csv(raw: str, name: str) -> tuple[int, ...]:
    """Parse chuỗi số nguyên cách nhau bằng dấu phẩy (vd `0,15,30`)."""
    parts = [part for part in raw.split(",")]
    if not raw.strip():
        raise EvalConfigError(f"tham số --{name} không được rỗng")
    return tuple(_parse_strict_int(part, name) for part in parts)


def parse_yaw_spec(raw: str) -> tuple[int, ...]:
    """Parse `--yaw` dạng `start:stop:step` (gồm `stop`) hoặc danh sách dấu phẩy `0,30,60,90`."""
    text = raw.strip()
    if not text:
        raise EvalConfigError("tham số --yaw không được rỗng")
    if ":" not in text:
        return parse_int_csv(text, "yaw")
    parts = text.split(":")
    if len(parts) != 3:
        raise EvalConfigError(f"tham số --yaw dạng dải phải có 3 phần start:stop:step, nhận {raw!r}")
    start, stop, step = (_parse_strict_int(part, "yaw") for part in parts)
    if step <= 0 or start > stop:
        raise EvalConfigError(f"tham số --yaw không hợp lệ (cần step > 0 và start <= stop): {raw!r}")
    return tuple(range(start, stop + 1, step))


def parse_positive_float_csv(raw: str, name: str) -> tuple[float, ...]:
    """Parse chuỗi số thực dương hữu hạn cách nhau bằng dấu phẩy (vd `5,10`)."""
    if not raw.strip():
        raise EvalConfigError(f"tham số --{name} không được rỗng")
    values: list[float] = []
    for token in raw.split(","):
        try:
            val = float(token.strip())
        except ValueError as exc:
            raise EvalConfigError(f"tham số --{name} cần số thực dương, nhận {token!r}") from exc
        if not math.isfinite(val) or val <= 0.0:
            raise EvalConfigError(f"tham số --{name} phải lớn hơn 0 và hữu hạn, nhận {token!r}")
        values.append(val)
    return tuple(values)


def _format_counter_block(title: str, counts: Counter[str]) -> list[str]:
    lines = [f"{title}:"]
    for key, count in sorted(counts.items()):
        lines.append(f"  {key}: {count}")
    return lines


def format_ec3d_summary(sequences: Sequence[Sequence3D]) -> str:
    """Định dạng thống kê tất định tổng số chuỗi EC3D theo bài, nhãn và người tập."""
    by_act = Counter(seq.act for seq in sequences)
    by_label = Counter(f"{seq.label}:{seq.label_name}" for seq in sequences)
    by_subject = Counter(seq.subject_id for seq in sequences)
    lines = [
        f"sequences: {len(sequences)}",
        *_format_counter_block("by_act", by_act),
        *_format_counter_block("by_label", by_label),
        *_format_counter_block("by_subject", by_subject),
    ]
    return "\n".join(lines) + "\n"

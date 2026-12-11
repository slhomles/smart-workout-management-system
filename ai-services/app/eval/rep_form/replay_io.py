"""Đọc/ghi thư mục chuỗi landmark C4 (`sw-landmarks/v1`) và kết quả replay C5 (`sw-replay/v1`)."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import NoReturn

from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.replay import ReplayPrediction, parse_replay_prediction
from app.eval.pose_data.sequences import LandmarkSequence, parse_landmark_sequence

_UNSAFE_FILENAME_CHARS = re.compile(r"[^A-Za-z0-9._-]")
_JSON_GLOB = "*.json"
_IGNORED_PREFIX = "_"


def _reject_constant(name: str) -> NoReturn:
    # JSON chuẩn không có NaN/Infinity; từ chối ngay lúc đọc thay vì lọt vào validator.
    raise ValueError(f"hằng số {name} không hợp lệ trong JSON")


def _read_json_file(path: Path) -> object:
    try:
        return json.loads(path.read_text(encoding="utf-8"), parse_constant=_reject_constant)
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        raise EvalConfigError(f"không đọc được JSON tại {path}: {exc}") from exc


def _iter_json_files(directory: Path) -> list[Path]:
    if not directory.is_dir():
        raise EvalConfigError(f"không tìm thấy thư mục: {directory}")
    return sorted(
        (
            entry
            for entry in directory.glob(_JSON_GLOB)
            if entry.is_file() and not entry.name.startswith(_IGNORED_PREFIX)
        ),
        key=lambda entry: entry.name,
    )


def replay_file_name(sequence_id: str, engine: str) -> str:
    """Tạo tên file C5 an toàn `<safe_sequence_id>.<engine>.json` bằng cách thay ký tự lạ bằng `_`."""
    safe_id = _UNSAFE_FILENAME_CHARS.sub("_", sequence_id)
    return f"{safe_id}.{engine}.json"


def write_replay(path: Path, pred: ReplayPrediction) -> None:
    """Kiểm hợp đồng C5 rồi ghi kết quả replay ra tệp JSON UTF-8 một dòng, tạo thư mục cha nếu thiếu."""
    validated = parse_replay_prediction(pred.to_json_dict())
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(
        validated.to_json_dict(),
        ensure_ascii=False,
        separators=(",", ":"),
        allow_nan=False,
    )
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(f"{payload}\n")


def load_replay_dir(path: Path) -> dict[str, ReplayPrediction]:
    """Đọc mọi tệp C5 `*.json` (bỏ tệp bắt đầu bằng `_`) theo thứ tự tên, trả map theo `sequence_id`."""
    predictions: dict[str, ReplayPrediction] = {}
    for file_path in _iter_json_files(path):
        pred = parse_replay_prediction(_read_json_file(file_path))
        if pred.sequence_id in predictions:
            fail(file_path.name, f"trùng sequence_id: {pred.sequence_id!r}")
        predictions[pred.sequence_id] = pred
    return predictions


def load_sequence_dir(path: Path) -> dict[str, LandmarkSequence]:
    """Đọc mọi tệp C4 `*.json` (bỏ tệp bắt đầu bằng `_`) theo thứ tự tên, trả map theo `sequence_id`."""
    sequences: dict[str, LandmarkSequence] = {}
    for file_path in _iter_json_files(path):
        seq = parse_landmark_sequence(_read_json_file(file_path))
        if seq.sequence_id in sequences:
            fail(file_path.name, f"trùng sequence_id: {seq.sequence_id!r}")
        sequences[seq.sequence_id] = seq
    return sequences

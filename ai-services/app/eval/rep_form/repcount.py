"""Adapter đọc nhãn CSV RepCount-A và đọc/ghi bản ghi JSONL (spec §2.2, D7, D10, D12)."""

from __future__ import annotations

import csv
import io
import json
import math
import re
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from types import MappingProxyType
from typing import Any, NoReturn

from app.eval.pose_data.checks import (
    expect_int,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, fail
from app.eval.pose_data.records import write_jsonl

# Ánh xạ 4 lớp RepCount-A có luật tương ứng trong `pose-rules.json` (spec §2.2, D7).
REPCOUNT_SLUG_MAP: Mapping[str, str] = MappingProxyType({
    "squat": "barbell-back-squat",
    "push_up": "push-up",
    "pull_up": "pull-up",
    "bench_pressing": "barbell-bench-press",
})
REQUIRED_CSV_COLUMNS: tuple[str, ...] = ("name", "type", "count")
_VIDEO_DIR_PREFIX = "video"
_CYCLE_PAIR_LEN = 2
_CYCLE_COL_PATTERN = re.compile(r"^L(\d+)$")


@dataclass(frozen=True)
class RepCountRecord:
    """Một bản ghi nhãn video từ bộ RepCount-A kèm cờ phát hiện lệch `count` và số chu kỳ."""

    video_id: str
    video_path: str
    action_type: str
    exercise_slug: str | None
    count: int
    cycles: tuple[tuple[int, int], ...]
    split: str
    count_mismatch: bool

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict đúng thứ tự 8 trường quy định để lưu JSONL tất định."""
        return {
            "video_id": self.video_id,
            "video_path": self.video_path,
            "action_type": self.action_type,
            "exercise_slug": self.exercise_slug,
            "count": self.count,
            "cycles": [[start, end] for start, end in self.cycles],
            "split": self.split,
            "count_mismatch": self.count_mismatch,
        }


def _reject_json_constant(name: str) -> NoReturn:
    # Từ chối NaN/Infinity ngay lúc đọc JSON vì JSON chuẩn không cho phép các hằng này.
    raise ValueError(f"hằng số {name} không hợp lệ trong JSON")


def _parse_bool(value: object, path: str) -> bool:
    if not isinstance(value, bool):
        fail(path, "phải là boolean")
    return value


def _parse_cycle_pair(item: object, path: str) -> tuple[int, int]:
    pair = expect_list(item, path, length=_CYCLE_PAIR_LEN)
    start = expect_int(pair[0], f"{path}[0]", min_value=0)
    end = expect_int(pair[1], f"{path}[1]", min_value=0)
    if start >= end:
        fail(path, "phải thoả start < end")
    return (start, end)


def parse_repcount_record(obj: object) -> RepCountRecord:
    """Kiểm và chuyển JSON object thành `RepCountRecord`; sai kiểu trường ném `EvalContractError`."""
    raw = expect_object(obj, "")
    video_id = expect_str(require_key(raw, "video_id"), "video_id")
    video_path = expect_str(require_key(raw, "video_path"), "video_path")
    action_type = expect_str(require_key(raw, "action_type"), "action_type")
    raw_slug = require_key(raw, "exercise_slug")
    exercise_slug = None if raw_slug is None else expect_str(raw_slug, "exercise_slug")
    count = expect_int(require_key(raw, "count"), "count", min_value=0)
    raw_cycles = expect_list(require_key(raw, "cycles"), "cycles")
    cycles = tuple(
        _parse_cycle_pair(item, f"cycles[{idx}]") for idx, item in enumerate(raw_cycles)
    )
    split = expect_str(require_key(raw, "split"), "split")
    count_mismatch = _parse_bool(require_key(raw, "count_mismatch"), "count_mismatch")
    return RepCountRecord(
        video_id=video_id,
        video_path=video_path,
        action_type=action_type,
        exercise_slug=exercise_slug,
        count=count,
        cycles=cycles,
        split=split,
        count_mismatch=count_mismatch,
    )


def _require_csv_headers(fieldnames: Sequence[str] | None, file_name: str) -> Sequence[str]:
    if not fieldnames:
        fail(file_name, "tệp CSV không có dòng tiêu đề")
    present = {col for col in fieldnames if col}
    missing = [col for col in REQUIRED_CSV_COLUMNS if col not in present]
    if missing:
        fail(file_name, f"thiếu cột bắt buộc: {', '.join(missing)}")
    return fieldnames


def _sorted_cycle_columns(fieldnames: Sequence[str]) -> list[str]:
    numbered: list[tuple[int, str]] = []
    for col in fieldnames:
        match = _CYCLE_COL_PATTERN.fullmatch(col) if col else None
        if match is not None:
            numbered.append((int(match.group(1)), col))
    # Sắp theo chỉ số số học (L1, L2, ..., L10) thay vì thứ tự chuỗi chữ cái.
    numbered.sort(key=lambda item: item[0])
    return [col for _, col in numbered]


def _parse_nonneg_int_cell(raw: str | None, path: str) -> int:
    text = "" if raw is None else raw.strip()
    if not text:
        fail(path, "thiếu giá trị số nguyên không âm")
    try:
        value = int(text)
    except ValueError:
        try:
            # CSV xuất từ pandas thường ghi số nguyên ở dạng float như "35.0".
            numeric = float(text)
        except ValueError:
            fail(path, f"không phải số nguyên: {text!r}")
        if not math.isfinite(numeric) or not numeric.is_integer():
            fail(path, f"không phải số nguyên: {text!r}")
        value = int(numeric)
    if value < 0:
        fail(path, "phải lớn hơn hoặc bằng 0")
    return value


def _parse_csv_cycles(
    row: Mapping[str, str | None],
    cycle_cols: Sequence[str],
    row_prefix: str,
) -> tuple[tuple[int, int], ...]:
    bounds: list[int] = []
    for col in cycle_cols:
        raw_val = row.get(col)
        if raw_val is None or not raw_val.strip():
            continue
        bounds.append(_parse_nonneg_int_cell(raw_val, f"{row_prefix}.{col}"))
    if len(bounds) % _CYCLE_PAIR_LEN != 0:
        fail(f"{row_prefix}.cycles", "số giá trị biên chu kỳ phải chẵn")
    pairs: list[tuple[int, int]] = []
    for idx in range(0, len(bounds), _CYCLE_PAIR_LEN):
        start, end = bounds[idx], bounds[idx + 1]
        if start >= end:
            fail(f"{row_prefix}.cycles[{idx // _CYCLE_PAIR_LEN}]", "phải thoả start < end")
        pairs.append((start, end))
    return tuple(pairs)


def _require_csv_text(row: Mapping[str, str | None], column: str, row_prefix: str) -> str:
    raw_val = row.get(column)
    text = "" if raw_val is None else raw_val.strip()
    if not text:
        fail(f"{row_prefix}.{column}", "không được rỗng")
    return text


def _parse_csv_row(
    row: Mapping[str, str | None],
    cycle_cols: Sequence[str],
    split: str,
    row_prefix: str,
) -> RepCountRecord:
    name = _require_csv_text(row, "name", row_prefix)
    action_type = _require_csv_text(row, "type", row_prefix)
    count = _parse_nonneg_int_cell(row.get("count"), f"{row_prefix}.count")
    cycles = _parse_csv_cycles(row, cycle_cols, row_prefix)
    return RepCountRecord(
        video_id=PurePosixPath(name).stem,
        video_path=f"{_VIDEO_DIR_PREFIX}/{split}/{name}",
        action_type=action_type,
        exercise_slug=REPCOUNT_SLUG_MAP.get(action_type),
        count=count,
        cycles=cycles,
        split=split,
        count_mismatch=(count != len(cycles)),
    )


def load_repcount_csv(
    path: Path,
    classes: Collection[str] | None = None,
) -> list[RepCountRecord]:
    """Đọc tệp CSV nhãn RepCount-A thành danh sách `RepCountRecord`, tuỳ chọn lọc theo `classes`."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy tệp CSV RepCount: {path.name}")
    try:
        raw_text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise EvalConfigError(f"không đọc được tệp CSV {path.name}: {exc}") from exc

    reader = csv.DictReader(io.StringIO(raw_text, newline=""))
    headers = _require_csv_headers(reader.fieldnames, path.name)
    cycle_cols = _sorted_cycle_columns(headers)
    split = path.stem
    allowed = None if classes is None else set(classes)
    records: list[RepCountRecord] = []
    for row_num, row in enumerate(reader, start=2):
        record = _parse_csv_row(row, cycle_cols, split, f"{path.name}:{row_num}")
        if allowed is None or record.action_type in allowed:
            records.append(record)
    return records


def write_records_jsonl(path: Path, records: Iterable[RepCountRecord]) -> None:
    """Ghi danh sách `RepCountRecord` ra JSONL UTF-8 sắp theo `video_id` để tất định."""
    ordered = sorted(records, key=lambda rec: rec.video_id)
    write_jsonl(path, ordered)


def _parse_jsonl_line(text: str, line_no: int) -> RepCountRecord:
    try:
        payload = json.loads(text, parse_constant=_reject_json_constant)
    except ValueError as exc:
        raise EvalConfigError(f"JSON không hợp lệ tại dòng {line_no}: {exc}") from exc
    try:
        return parse_repcount_record(payload)
    except EvalContractError as exc:
        inner_path = f"line {line_no}: {exc.path}" if exc.path else f"line {line_no}"
        raise EvalContractError(exc.reason, path=inner_path) from exc


def load_records_jsonl(path: Path) -> list[RepCountRecord]:
    """Đọc danh sách `RepCountRecord` từ JSONL; thiếu file/JSON hỏng ném `EvalConfigError`."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy tệp JSONL bản ghi RepCount: {path.name}")
    try:
        raw_text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise EvalConfigError(f"không đọc được tệp JSONL {path.name}: {exc}") from exc

    records: list[RepCountRecord] = []
    for line_no, raw_line in enumerate(raw_text.splitlines(), start=1):
        stripped = raw_line.strip()
        if stripped:
            records.append(_parse_jsonl_line(stripped, line_no))
    return records

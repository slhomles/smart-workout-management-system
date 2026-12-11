"""Hợp đồng C3 dự đoán `sw-pred/v1`: dataclass, parser, đọc/ghi JSONL và đặt tên file (spec §2.2)."""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.pose_data.checks import (
    expect_enum,
    expect_finite_number,
    expect_list,
    expect_number_in_range,
    expect_object,
    expect_optional_finite_number,
    expect_optional_int,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.joints import SW12_COUNT
from app.eval.pose_data.records import read_jsonl, write_jsonl

PRED_SCHEMA = "sw-pred/v1"
RUN_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")
PROTOCOLS: tuple[str, ...] = ("full_frame", "gt_crop")
# Danh sách điều kiện nhiễu E4 thuộc hợp đồng C3 để `conditions.py` tái sử dụng trực tiếp.
CONDITIONS: tuple[str, ...] = (
    "clean",
    "low_light",
    "motion_blur",
    "camera_shake",
    "occlusion",
    "combined_gym",
    "jpeg_q10",
    "downscale_0.5",
    "downscale_0.25",
)
MODEL_ID_PATTERN = re.compile(r"^[^@\s]+@[^+\s]+\+(?:[0-9a-f]{12}|nohash)$")
WARMUP_CALLS = 10
JOINT_COORDS_LEN = 3

PredJoint = tuple[float, float, float]


@dataclass(frozen=True)
class PredRecord:
    """Một dòng dự đoán khớp cho một bản ghi GT theo hợp đồng C3 (`sw-pred/v1`)."""

    schema: str
    run_id: str
    sample_id: str
    video_id: str | None
    frame_idx: int | None
    model_id: str
    condition: str
    protocol: str
    detected: bool
    joints: tuple[PredJoint, ...] | None
    latency_ms: float | None
    is_warmup: bool

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 12 trường trong bảng spec §2.2."""
        return {
            "schema": self.schema,
            "run_id": self.run_id,
            "sample_id": self.sample_id,
            "video_id": self.video_id,
            "frame_idx": self.frame_idx,
            "model_id": self.model_id,
            "condition": self.condition,
            "protocol": self.protocol,
            "detected": self.detected,
            "joints": None if self.joints is None else [[x, y, s] for x, y, s in self.joints],
            "latency_ms": self.latency_ms,
            "is_warmup": self.is_warmup,
        }


def _expect_bool(value: object, path: str) -> bool:
    if not isinstance(value, bool):
        fail(path, "phải là boolean")
    return value


def _expect_nullable_str(value: object, path: str) -> str | None:
    return None if value is None else expect_str(value, path, allow_empty=True)


def _expect_pattern(value: object, pattern: re.Pattern[str], path: str, hint: str) -> str:
    text = expect_str(value, path)
    if pattern.fullmatch(text) is None:
        fail(path, hint)
    return text


def _parse_joint(item: object, path: str) -> PredJoint:
    coords = expect_list(item, path, length=JOINT_COORDS_LEN)
    x = expect_finite_number(coords[0], f"{path}[0]")
    y = expect_finite_number(coords[1], f"{path}[1]")
    score = expect_number_in_range(coords[2], f"{path}[2]", min_value=0.0, max_value=1.0)
    return (x, y, score)


def _parse_joints(value: object, detected: bool) -> tuple[PredJoint, ...] | None:
    if not detected:
        if value is not None:
            fail("joints", "phải là null khi detected = false")
        return None
    if value is None:
        fail("joints", "không được null khi detected = true")
    items = expect_list(value, "joints", length=SW12_COUNT)
    return tuple(_parse_joint(item, f"joints[{idx}]") for idx, item in enumerate(items))


def _parse_latency(value: object) -> float | None:
    latency = expect_optional_finite_number(value, "latency_ms")
    if latency is not None and latency < 0.0:
        fail("latency_ms", "phải lớn hơn hoặc bằng 0")
    return latency


def _parse_identity(raw: dict[str, object]) -> tuple[str, str, str, str | None, int | None]:
    schema = require_key(raw, "schema")
    if schema != PRED_SCHEMA:
        fail("schema", f'phải bằng "{PRED_SCHEMA}"')
    run_id = _expect_pattern(
        require_key(raw, "run_id"),
        RUN_ID_PATTERN,
        "run_id",
        "phải khớp mẫu ^[a-z0-9][a-z0-9._-]{2,63}$",
    )
    sample_id = expect_str(require_key(raw, "sample_id"), "sample_id")
    video_id = _expect_nullable_str(require_key(raw, "video_id"), "video_id")
    frame_idx = expect_optional_int(require_key(raw, "frame_idx"), "frame_idx", min_value=0)
    return PRED_SCHEMA, run_id, sample_id, video_id, frame_idx


def _parse_run_meta(raw: dict[str, object]) -> tuple[str, str, str]:
    model_id = _expect_pattern(
        require_key(raw, "model_id"),
        MODEL_ID_PATTERN,
        "model_id",
        "phải có dạng <tên>@<phiên bản>+<sha12|nohash>",
    )
    condition = expect_enum(require_key(raw, "condition"), CONDITIONS, "condition")
    protocol = expect_enum(require_key(raw, "protocol"), PROTOCOLS, "protocol")
    return model_id, condition, protocol


def parse_pred_record(obj: object) -> PredRecord:
    """Kiểm và chuyển JSON object thành `PredRecord`; bỏ qua key lạ, ném `EvalContractError` khi sai."""
    raw = expect_object(obj, "")
    schema, run_id, sample_id, video_id, frame_idx = _parse_identity(raw)
    model_id, condition, protocol = _parse_run_meta(raw)
    detected = _expect_bool(require_key(raw, "detected"), "detected")
    joints = _parse_joints(require_key(raw, "joints"), detected)
    latency_ms = _parse_latency(require_key(raw, "latency_ms"))
    is_warmup = _expect_bool(require_key(raw, "is_warmup"), "is_warmup")
    return PredRecord(
        schema=schema,
        run_id=run_id,
        sample_id=sample_id,
        video_id=video_id,
        frame_idx=frame_idx,
        model_id=model_id,
        condition=condition,
        protocol=protocol,
        detected=detected,
        joints=joints,
        latency_ms=latency_ms,
        is_warmup=is_warmup,
    )


def read_predictions(path: Path) -> list[PredRecord]:
    """Đọc toàn bộ bản ghi C3 từ file JSONL; ném `EvalContractError` kèm số dòng nếu sai."""
    return read_jsonl(path, parse_pred_record)


def write_predictions(path: Path, records: Iterable[PredRecord]) -> None:
    """Ghi danh sách bản ghi `PredRecord` ra file JSONL UTF-8."""
    write_jsonl(path, records)


def model_key(model_id: str) -> str:
    """Trả phần tên model trước ký tự `@` của `model_id` (spec §2.2)."""
    key, sep, _ = model_id.partition("@")
    if not sep or not key.strip():
        raise EvalConfigError(f'model_id không hợp lệ (thiếu tiền tố trước "@"): "{model_id}"')
    return key


def pred_file_name(model_id: str, condition: str, protocol: str) -> str:
    """Tạo tên file dự đoán chuẩn: `pred-<model_key>-<condition>-<protocol>.jsonl`."""
    if condition not in CONDITIONS:
        raise EvalConfigError(f'điều kiện không hợp lệ: "{condition}"')
    if protocol not in PROTOCOLS:
        raise EvalConfigError(f'protocol không hợp lệ: "{protocol}"')
    return f"pred-{model_key(model_id)}-{condition}-{protocol}.jsonl"


def run_dir(data_dir: Path, run_id: str) -> Path:
    """Tính đường dẫn `<data_dir>/runs/<run_id>` mà không tạo thư mục; kiểm mẫu `run_id`."""
    if RUN_ID_PATTERN.fullmatch(run_id) is None:
        raise EvalConfigError(f'run_id không hợp lệ: "{run_id}"')
    return data_dir / "runs" / run_id

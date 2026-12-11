"""Đọc GT (C2), áp điều kiện nhiễu E4, gọi runner và ghi dự đoán C3 (`sw-pred/v1`) (spec §2.8)."""

import logging
import math
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from app.eval.pose_accuracy.conditions import apply_condition, validate_condition
from app.eval.pose_accuracy.predictions import (
    PRED_SCHEMA,
    PROTOCOLS,
    RUN_ID_PATTERN,
    WARMUP_CALLS,
    PredRecord,
    parse_pred_record,
    pred_file_name,
    run_dir,
    write_predictions,
)
from app.eval.pose_accuracy.runners import PoseRunner
from app.eval.pose_accuracy.stats import cluster_key
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.paths import dataset_dirs
from app.eval.pose_data.penn import FITNESS_ACTIONS
from app.eval.pose_data.records import (
    GT_DATASETS,
    GT_SPLITS,
    BBoxXyxy,
    GtRecord,
    parse_gt_record,
    read_jsonl,
)
from app.eval.pose_data.sampling import sample_frames

logger = logging.getLogger(__name__)

CROP_SCALE = 1.25
_FITNESS_ACTION_SET: frozenset[str] = frozenset(FITNESS_ACTIONS)


@dataclass(frozen=True)
class GtSelection:
    """Bộ lọc chọn bản ghi GT đầu vào cho một lần chạy dự đoán."""

    dataset: str
    split: str
    fitness_only: bool = False
    stride: int = 1
    max_per_video: int | None = None
    limit: int | None = None


@dataclass(frozen=True)
class PredictJob:
    """Thông số một lần chạy dự đoán theo hợp đồng C3."""

    run_id: str
    condition: str
    protocol: str


@dataclass(frozen=True)
class _FrameResult:
    joints: list[list[float]] | None
    latency_ms: float
    is_warmup: bool


def _is_positive_int(value: object) -> bool:
    return not isinstance(value, bool) and isinstance(value, int) and value >= 1


def _validate_selection(selection: GtSelection) -> None:
    if selection.dataset not in GT_DATASETS:
        raise EvalConfigError(f'dataset không hợp lệ: "{selection.dataset}"')
    if selection.split not in GT_SPLITS:
        raise EvalConfigError(f'split không hợp lệ: "{selection.split}"')
    if selection.limit is not None and not _is_positive_int(selection.limit):
        raise EvalConfigError(f"limit phải là None hoặc số nguyên >= 1, nhận {selection.limit!r}")


def _validate_job(job: PredictJob) -> None:
    if RUN_ID_PATTERN.fullmatch(job.run_id) is None:
        raise EvalConfigError(f'run_id không hợp lệ: "{job.run_id}"')
    validate_condition(job.condition)
    if job.protocol not in PROTOCOLS:
        raise EvalConfigError(f'protocol không hợp lệ: "{job.protocol}"')


def _sort_key(record: GtRecord) -> tuple[str, int, str]:
    frame_order = -1 if record.frame_idx is None else record.frame_idx
    return (cluster_key(record.video_id, record.sample_id), frame_order, record.sample_id)


def select_gt_records(data_dir: Path, selection: GtSelection) -> list[GtRecord]:
    """Đọc, lọc, sắp xếp và lấy mẫu bản ghi GT từ `<data_dir>/gt/<dataset>/<split>.jsonl`."""
    _validate_selection(selection)
    gt_path = dataset_dirs(data_dir, selection.dataset).gt_file(selection.split)
    if not gt_path.is_file():
        raise EvalConfigError(
            f"không tìm thấy file GT cho {selection.dataset}/{selection.split}"
        )
    raw_records = read_jsonl(gt_path, parse_gt_record)
    filtered = [
        rec
        for rec in raw_records
        if rec.dataset == selection.dataset
        and rec.split == selection.split
        and (not selection.fitness_only or rec.action in _FITNESS_ACTION_SET)
    ]
    ordered = sorted(filtered, key=_sort_key)
    sampled = sample_frames(ordered, selection.stride, selection.max_per_video)
    if selection.limit is not None:
        sampled = sampled[: selection.limit]
    if not sampled:
        raise EvalConfigError("không có bản ghi GT nào sau khi lọc")
    return sampled


def load_image_rgb(data_dir: Path, record: GtRecord) -> np.ndarray:
    """Đọc ảnh RGB `uint8` từ `record.image_path`; chặn đường dẫn vượt khỏi `data_dir`."""
    resolved_root = data_dir.resolve()
    resolved_path = (data_dir / record.image_path).resolve()
    if not resolved_path.is_relative_to(resolved_root):
        raise EvalConfigError(
            f'đường dẫn ảnh vượt ra ngoài thư mục dữ liệu: "{record.image_path}"'
        )
    if not resolved_path.is_file():
        raise EvalConfigError(f'không tìm thấy tệp ảnh: "{record.image_path}"')
    with Image.open(resolved_path) as image:
        return np.array(image.convert("RGB"), dtype=np.uint8)


def crop_box(
    bbox_xyxy: BBoxXyxy | None, width: int, height: int
) -> tuple[int, int, int, int]:
    """Tính hộp cắt `(x1, y1, x2, y2)` nới `1.25×` quanh tâm bbox và kẹp trong khung ảnh."""
    if width < 1 or height < 1:
        raise EvalConfigError(f"kích thước ảnh không hợp lệ: {width}x{height}")
    if bbox_xyxy is None:
        return (0, 0, width, height)
    bx1, by1, bx2, by2 = bbox_xyxy
    cx = (bx1 + bx2) / 2.0
    cy = (by1 + by2) / 2.0
    half_w = (bx2 - bx1) * CROP_SCALE / 2.0
    half_h = (by2 - by1) * CROP_SCALE / 2.0
    x1 = max(0, min(width - 1, math.floor(cx - half_w)))
    y1 = max(0, min(height - 1, math.floor(cy - half_h)))
    x2 = min(width, max(x1 + 1, math.ceil(cx + half_w)))
    y2 = min(height, max(y1 + 1, math.ceil(cy + half_h)))
    return (x1, y1, x2, y2)


def _prepare_model_input(
    image_rgb: np.ndarray, record: GtRecord, job: PredictJob
) -> tuple[np.ndarray, int, int]:
    conditioned = apply_condition(image_rgb, job.condition, record.sample_id)
    if job.protocol != "gt_crop":
        return conditioned, 0, 0
    height, width = conditioned.shape[:2]
    x1, y1, x2, y2 = crop_box(record.bbox_xyxy, width, height)
    return np.ascontiguousarray(conditioned[y1:y2, x1:x2]), x1, y1


def _shift_and_format_joints(
    joints: np.ndarray | None, offset_x: int, offset_y: int
) -> list[list[float]] | None:
    if joints is None:
        return None
    shifted = np.asarray(joints, dtype=np.float64).copy()
    if offset_x != 0 or offset_y != 0:
        shifted[:, 0] += offset_x
        shifted[:, 1] += offset_y
    return [[float(row[0]), float(row[1]), float(row[2])] for row in shifted]


def _build_pred_record(
    record: GtRecord,
    job: PredictJob,
    model_id: str,
    frame_result: _FrameResult,
) -> PredRecord:
    payload: dict[str, Any] = {
        "schema": PRED_SCHEMA,
        "run_id": job.run_id,
        "sample_id": record.sample_id,
        "video_id": record.video_id,
        "frame_idx": record.frame_idx,
        "model_id": model_id,
        "condition": job.condition,
        "protocol": job.protocol,
        "detected": frame_result.joints is not None,
        "joints": frame_result.joints,
        "latency_ms": frame_result.latency_ms,
        "is_warmup": frame_result.is_warmup,
    }
    return parse_pred_record(payload)


def run_predictions(
    runner: PoseRunner,
    records: Sequence[GtRecord],
    data_dir: Path,
    job: PredictJob,
) -> list[PredRecord]:
    """Chạy `runner` trên từng bản ghi GT theo đúng thứ tự cụm và trả danh sách `PredRecord`."""
    _validate_job(job)
    active_cluster: str | None = None
    predictions: list[PredRecord] = []
    for call_idx, record in enumerate(sorted(records, key=_sort_key)):
        cluster = cluster_key(record.video_id, record.sample_id)
        if cluster != active_cluster:
            runner.start_video(cluster)
            active_cluster = cluster
        image_rgb = load_image_rgb(data_dir, record)
        model_input, offset_x, offset_y = _prepare_model_input(image_rgb, record, job)
        output = runner.predict(model_input, record.t_ms)
        joints = _shift_and_format_joints(output.joints, offset_x, offset_y)
        frame_result = _FrameResult(
            joints=joints,
            latency_ms=float(output.latency_ms),
            is_warmup=call_idx < WARMUP_CALLS,
        )
        predictions.append(_build_pred_record(record, job, runner.model_id, frame_result))
    return predictions


def predict_to_file(
    runner: PoseRunner,
    data_dir: Path,
    selection: GtSelection,
    job: PredictJob,
) -> Path:
    """Chọn GT, chạy dự đoán và ghi kết quả C3 ra `<data_dir>/runs/<run_id>/pred-*.jsonl`."""
    _validate_job(job)
    records = select_gt_records(data_dir, selection)
    rows = run_predictions(runner, records, data_dir, job)
    out_path = run_dir(data_dir, job.run_id) / pred_file_name(
        runner.model_id, job.condition, job.protocol
    )
    write_predictions(out_path, rows)
    logger.info(
        "completed %d predictions for model_id=%s condition=%s protocol=%s",
        len(rows),
        runner.model_id,
        job.condition,
        job.protocol,
    )
    return out_path

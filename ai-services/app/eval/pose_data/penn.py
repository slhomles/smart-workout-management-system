"""Adapter chuyển file `.mat` của Penn Action sang bản ghi GT `sw-gt/v1` (spec §2.5)."""

import math
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Any

import numpy as np

from app.eval.pose_data.checks import expect_int, expect_str, require_key
from app.eval.pose_data.errors import EvalDependencyError, fail
from app.eval.pose_data.joints import to_sw12
from app.eval.pose_data.records import GT_SCHEMA, GtRecord, parse_gt_record
from app.video_worker.geometry import round_half_up

PENN_ASSUMED_FPS = 30
PENN_JOINTS_COUNT = 13
PENN_BBOX_COLS = 4
PENN_BBOX_MARGIN = 0.1

# Tên action trong file `.mat` thực tế khác danh sách trên trang chủ (spec §6 ý 1).
FITNESS_ACTIONS: tuple[str, ...] = (
    "squat",
    "pushup",
    "pullup",
    "bench_press",
    "clean_and_jerk",
    "jumping_jacks",
    "situp",
)
PENN_ACTION_TO_SLUG: Mapping[str, str] = MappingProxyType({
    "squat": "barbell-back-squat",
    "pushup": "push-up",
    "pullup": "pull-up",
    "bench_press": "barbell-bench-press",
})
PENN_VIEW_MAP: Mapping[str, str] = MappingProxyType({
    "left": "side",
    "right": "side",
    "front": "front",
    "back": "back",
})
PENN_MAT_KEYS: tuple[str, ...] = (
    "action",
    "pose",
    "x",
    "y",
    "visibility",
    "train",
    "bbox",
    "dimensions",
    "nframes",
)
PENN_SPLIT_MAP: Mapping[int, str] = MappingProxyType({1: "train", -1: "test"})


@dataclass(frozen=True)
class _PennVideoMeta:
    nframes: int
    width: int
    height: int
    split: str
    action: str
    exercise_slug: str | None
    view: str


def _unwrap_scalar(value: object) -> object:
    if isinstance(value, np.ndarray) and value.ndim == 0:
        return value.item()
    return value


def _expect_penn_int(value: object, path: str, *, min_value: int | None = None) -> int:
    scalar = _unwrap_scalar(value)
    if isinstance(scalar, bool | np.bool_) or not isinstance(scalar, int | np.integer):
        fail(path, "phải là số nguyên")
    result = int(scalar)
    if min_value is not None and result < min_value:
        fail(path, f"phải lớn hơn hoặc bằng {min_value}")
    return result


def _expect_penn_str(value: object, path: str) -> str:
    scalar = _unwrap_scalar(value)
    if not isinstance(scalar, str):
        fail(path, "phải là chuỗi")
    return str(scalar)


def _resolve_dimensions(
    raw: dict[str, object], image_size: tuple[int, int] | None
) -> tuple[int, int]:
    dims = np.asarray(require_key(raw, "dimensions"))
    if dims.ndim != 1 or dims.shape[0] != 3:
        fail("dimensions", "phải là mảng 1 chiều gồm 3 phần tử [height, width, nframes]")
    dim_height = _expect_penn_int(dims[0], "dimensions[0]", min_value=1)
    dim_width = _expect_penn_int(dims[1], "dimensions[1]", min_value=1)
    if image_size is not None:
        width = expect_int(image_size[0], "image_size[0]", min_value=1)
        height = expect_int(image_size[1], "image_size[1]", min_value=1)
        return width, height
    return dim_width, dim_height


def _extract_video_meta(
    raw: dict[str, object], image_size: tuple[int, int] | None
) -> _PennVideoMeta:
    nframes = _expect_penn_int(require_key(raw, "nframes"), "nframes", min_value=0)
    width, height = _resolve_dimensions(raw, image_size)
    train_flag = _expect_penn_int(require_key(raw, "train"), "train")
    split = PENN_SPLIT_MAP.get(train_flag)
    if split is None:
        fail("train", "phải là 1 (train) hoặc -1 (test)")
    action = _expect_penn_str(require_key(raw, "action"), "action")
    pose = _expect_penn_str(require_key(raw, "pose"), "pose")
    return _PennVideoMeta(
        nframes=nframes,
        width=width,
        height=height,
        split=split,
        action=action,
        exercise_slug=PENN_ACTION_TO_SLUG.get(action),
        view=PENN_VIEW_MAP.get(pose, "other"),
    )


def _extract_2d_array(
    raw: dict[str, object], key: str, expected_shape: tuple[int, int]
) -> np.ndarray:
    value = require_key(raw, key)
    try:
        arr = np.asarray(value, dtype=np.float64)
    except (TypeError, ValueError):
        fail(key, "phải là mảng số")
    # Video 1 khung bị `loadmat(..., squeeze_me=True)` nén thành mảng 1 chiều (spec §6 ý 1).
    arr_2d = np.atleast_2d(arr) if expected_shape[0] > 0 else arr
    if arr_2d.shape != expected_shape:
        fail(key, f"phải có shape {expected_shape}, nhận {arr_2d.shape}")
    return arr_2d


def _extract_bbox_rows(raw: dict[str, object], nframes: int) -> np.ndarray:
    """Đọc `bbox`; dòng thiếu ở cuối được thêm NaN để `_frame_bbox` dựng lại từ khớp như dòng hỏng.

    Hai video thật của Penn Action (1154, 1865) có `bbox` ít hơn `nframes` đúng 1 dòng (spec §6 ý 1).
    """
    value = require_key(raw, "bbox")
    try:
        arr = np.atleast_2d(np.asarray(value, dtype=np.float64))
    except (TypeError, ValueError):
        fail("bbox", "phải là mảng số")
    if arr.ndim != 2 or arr.shape[1] != PENN_BBOX_COLS or arr.shape[0] > nframes:
        fail("bbox", f"phải có shape ({nframes}, {PENN_BBOX_COLS}), nhận {arr.shape}")
    missing_rows = nframes - arr.shape[0]
    if missing_rows == 0:
        return arr
    return np.vstack([arr, np.full((missing_rows, PENN_BBOX_COLS), np.nan)])


def _classify_joint(
    x_val: float, y_val: float, vis_val: float, size: tuple[int, int]
) -> list[float | int]:
    if not math.isfinite(vis_val) or vis_val not in (0.0, 1.0):
        fail("visibility", "phải là 0 hoặc 1")
    # Toạ độ NaN/inf luôn đưa về v = 0, x = y = 0 vì contract C2 yêu cầu toạ độ hữu hạn.
    if not math.isfinite(x_val) or not math.isfinite(y_val):
        return [0.0, 0.0, 0]
    if vis_val == 1.0:
        return [float(x_val), float(y_val), 2]
    width, height = size
    if 0.0 < x_val < width and 0.0 < y_val < height:
        return [float(x_val), float(y_val), 1]
    return [0.0, 0.0, 0]


def _frame_joints(sw12_frame: np.ndarray, size: tuple[int, int]) -> list[list[float | int]]:
    return [
        _classify_joint(float(row[0]), float(row[1]), float(row[2]), size)
        for row in sw12_frame
    ]


def _bbox_from_joints(
    joints: list[list[float | int]], width: int, height: int
) -> list[float] | None:
    visible = [(float(x), float(y)) for x, y, v in joints if v > 0]
    if not visible:
        return None
    xs = [pt[0] for pt in visible]
    ys = [pt[1] for pt in visible]
    xmin, xmax = min(xs), max(xs)
    ymin, ymax = min(ys), max(ys)
    pad_x = PENN_BBOX_MARGIN * (xmax - xmin)
    pad_y = PENN_BBOX_MARGIN * (ymax - ymin)
    x1 = max(0.0, min(float(width), xmin - pad_x))
    x2 = max(0.0, min(float(width), xmax + pad_x))
    y1 = max(0.0, min(float(height), ymin - pad_y))
    y2 = max(0.0, min(float(height), ymax + pad_y))
    if x2 <= x1 or y2 <= y1:
        return None
    return [x1, y1, x2, y2]


def _frame_bbox(
    raw_box: np.ndarray, joints: list[list[float | int]], width: int, height: int
) -> list[float] | None:
    coords = [float(coord) for coord in raw_box]
    is_valid = (
        all(math.isfinite(c) for c in coords)
        and any(c != 0.0 for c in coords)
        and coords[2] > coords[0]
        and coords[3] > coords[1]
    )
    if is_valid:
        return coords
    return _bbox_from_joints(joints, width, height)


def _build_frame_record(
    video_id: str,
    frame_idx: int,
    meta: _PennVideoMeta,
    frame_data: tuple[np.ndarray, np.ndarray],
) -> GtRecord:
    sw12_frame, raw_box = frame_data
    joints = _frame_joints(sw12_frame, (meta.width, meta.height))
    bbox = _frame_bbox(raw_box, joints, meta.width, meta.height)
    payload: dict[str, Any] = {
        "schema": GT_SCHEMA,
        "dataset": "penn_action",
        "sample_id": f"penn:{video_id}:{frame_idx:06d}",
        "video_id": video_id,
        "frame_idx": frame_idx,
        "t_ms": int(round_half_up(frame_idx * 1000 / PENN_ASSUMED_FPS)),
        "image_path": f"extracted/penn_action/Penn_Action/frames/{video_id}/{frame_idx + 1:06d}.jpg",
        "width": meta.width,
        "height": meta.height,
        "joints": joints,
        "bbox_xyxy": bbox,
        "action": meta.action,
        "exercise_slug": meta.exercise_slug,
        "view": meta.view,
        "split": meta.split,
        "subject_id": None,
    }
    return parse_gt_record(payload)


def load_penn_mat(path: Path) -> dict[str, Any]:
    """Đọc file nhãn `.mat` của Penn Action (import `scipy.io` lười) và chỉ giữ các khoá §6 ý 1."""
    try:
        from scipy.io import loadmat
    except ImportError as exc:
        raise EvalDependencyError(
            "cần scipy để đọc file .mat của Penn Action: pip install -r requirements-ml.txt"
        ) from exc
    raw = loadmat(path, squeeze_me=True)
    return {key: raw[key] for key in PENN_MAT_KEYS if key in raw}


def penn_to_records(
    video_id: str,
    mat: Mapping[str, Any],
    image_size: tuple[int, int] | None = None,
) -> list[GtRecord]:
    """Chuyển dict nhãn Penn Action của một video thành danh sách `GtRecord` (`sw-gt/v1`)."""
    valid_video_id = expect_str(video_id, "video_id")
    if not isinstance(mat, Mapping):
        fail("", "phải là mapping")
    raw = dict(mat)
    meta = _extract_video_meta(raw, image_size)
    x_arr = _extract_2d_array(raw, "x", (meta.nframes, PENN_JOINTS_COUNT))
    y_arr = _extract_2d_array(raw, "y", (meta.nframes, PENN_JOINTS_COUNT))
    vis_arr = _extract_2d_array(raw, "visibility", (meta.nframes, PENN_JOINTS_COUNT))
    bbox_arr = _extract_bbox_rows(raw, meta.nframes)
    sw12_seq = to_sw12(np.stack([x_arr, y_arr, vis_arr], axis=-1), "penn13")
    return [
        _build_frame_record(valid_video_id, frame_idx, meta, (sw12_seq[frame_idx], bbox_arr[frame_idx]))
        for frame_idx in range(meta.nframes)
    ]

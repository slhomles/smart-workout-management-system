"""Bộ khớp chuẩn SW12 và các hàm đổi bố cục khớp (C1, spec ai-pose-eval-data §2.3)."""

from collections.abc import Mapping
from types import MappingProxyType

import numpy as np

from app.eval.pose_data.checks import expect_int
from app.eval.pose_data.errors import EvalConfigError, fail

SW12: tuple[str, ...] = (
    "left_shoulder",
    "right_shoulder",
    "left_elbow",
    "right_elbow",
    "left_wrist",
    "right_wrist",
    "left_hip",
    "right_hip",
    "left_knee",
    "right_knee",
    "left_ankle",
    "right_ankle",
)
SW12_COUNT = len(SW12)
FLIP_PAIRS: tuple[tuple[int, int], ...] = ((0, 1), (2, 3), (4, 5), (6, 7), (8, 9), (10, 11))
COCO17_IDX: tuple[int, ...] = (5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)
BLAZEPOSE33_IDX: tuple[int, ...] = (11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28)
# Trinh sát Penn Action cho thấy nhãn "left" thực tế là bên phải của người ở đa số video (spec §6 ý 2).
PENN13_IDX: tuple[int, ...] = (2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11)

LAYOUTS: Mapping[str, tuple[int, ...]] = MappingProxyType({
    "coco17": COCO17_IDX,
    "blazepose33": BLAZEPOSE33_IDX,
    "penn13": PENN13_IDX,
})
LAYOUT_SIZES: Mapping[str, int] = MappingProxyType({
    "coco17": 17,
    "blazepose33": 33,
    "penn13": 13,
})

BLAZEPOSE33_COLS = 4
SW12_PIXEL_COLS = 3


def _build_flip_order() -> tuple[int, ...]:
    order = list(range(SW12_COUNT))
    for left_idx, right_idx in FLIP_PAIRS:
        order[left_idx] = right_idx
        order[right_idx] = left_idx
    return tuple(order)


_FLIP_ORDER: tuple[int, ...] = _build_flip_order()


def to_sw12(points: np.ndarray, layout: str) -> np.ndarray:
    """Rút 12 khớp SW12 từ mảng `(K, C)` hoặc `(T, K, C)` theo `layout`; luôn trả mảng mới."""
    if layout not in LAYOUTS:
        raise EvalConfigError(f"layout không được hỗ trợ: {layout!r}")
    arr = np.asarray(points)
    if arr.ndim not in (2, 3):
        fail("points", f"phải là mảng 2D hoặc 3D, nhận {arr.ndim}D")
    expected_points = LAYOUT_SIZES[layout]
    if arr.shape[-2] != expected_points:
        fail("points", f"layout {layout} cần {expected_points} điểm, nhận {arr.shape[-2]}")
    return arr[..., list(LAYOUTS[layout]), :].copy()


def sw12_to_coco17(sw12: np.ndarray) -> np.ndarray:
    """Chuyển `(12, C)` sang `(17, C)` theo bố cục COCO-17; 5 hàng mặt (0–4) bằng 0."""
    arr = np.asarray(sw12)
    if arr.ndim != 2 or arr.shape[0] != SW12_COUNT or arr.shape[1] < 1:
        fail("sw12", f"phải có shape ({SW12_COUNT}, C) với C >= 1")
    coco17 = np.zeros((LAYOUT_SIZES["coco17"], arr.shape[1]), dtype=arr.dtype)
    coco17[list(COCO17_IDX)] = arr
    return coco17


def sw12_to_blazepose33(sw12: np.ndarray, width: int, height: int) -> np.ndarray:
    """Chuyển `(12, 3)` toạ độ pixel `[x, y, score]` sang `(33, 4)` chuẩn hoá kiểu BlazePose."""
    arr = np.asarray(sw12, dtype=np.float64)
    if arr.ndim != 2 or arr.shape != (SW12_COUNT, SW12_PIXEL_COLS):
        fail("sw12", f"phải có shape ({SW12_COUNT}, {SW12_PIXEL_COLS})")
    valid_width = expect_int(width, "width", min_value=1)
    valid_height = expect_int(height, "height", min_value=1)
    bp33 = np.zeros((LAYOUT_SIZES["blazepose33"], BLAZEPOSE33_COLS), dtype=np.float64)
    rows = list(BLAZEPOSE33_IDX)
    bp33[rows, 0] = arr[:, 0] / valid_width
    bp33[rows, 1] = arr[:, 1] / valid_height
    bp33[rows, 3] = arr[:, 2]
    return bp33


def flip_lr(sw12: np.ndarray) -> np.ndarray:
    """Đổi chỗ 6 cặp khớp trái/phải trong SW12 trên `(12, C)` hoặc `(T, 12, C)`; trả mảng mới."""
    arr = np.asarray(sw12)
    if arr.ndim not in (2, 3) or arr.shape[-2] != SW12_COUNT:
        fail("sw12", f"phải có shape ({SW12_COUNT}, C) hoặc (T, {SW12_COUNT}, C)")
    return arr[..., list(_FLIP_ORDER), :].copy()

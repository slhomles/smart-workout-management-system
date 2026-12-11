"""Định dạng dòng nhãn YOLO-pose (COCO-17) và căn trái/phải GT theo dự đoán C3 (spec §2.2)."""

import numpy as np

from app.eval.pose_accuracy.keypoint_frames import scored_mask
from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_data.joints import COCO17_IDX, flip_lr
from app.eval.pose_data.records import BBoxXyxy, GtRecord

BBOX_MARGIN_FRAC = 0.1
LR_ALIGN_IMPROVEMENT_RATIO = 0.8
COCO17_COUNT = 17


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _bbox_from_joints(joints: np.ndarray, size: tuple[int, int]) -> BBoxXyxy | None:
    visible = joints[joints[:, 2] > 0]
    if visible.shape[0] == 0:
        return None
    xmin = float(np.min(visible[:, 0]))
    xmax = float(np.max(visible[:, 0]))
    ymin = float(np.min(visible[:, 1]))
    ymax = float(np.max(visible[:, 1]))
    pad_x = BBOX_MARGIN_FRAC * (xmax - xmin)
    pad_y = BBOX_MARGIN_FRAC * (ymax - ymin)
    width, height = float(size[0]), float(size[1])
    x1 = _clamp(xmin - pad_x, 0.0, width)
    x2 = _clamp(xmax + pad_x, 0.0, width)
    y1 = _clamp(ymin - pad_y, 0.0, height)
    y2 = _clamp(ymax + pad_y, 0.0, height)
    if x2 <= x1 or y2 <= y1:
        return None
    return (x1, y1, x2, y2)


def resolve_bbox(
    bbox_xyxy: BBoxXyxy | None,
    joints: np.ndarray,
    size: tuple[int, int],
) -> BBoxXyxy | None:
    """Lấy bbox chuẩn hoá theo khung ảnh từ `bbox_xyxy`, hoặc dựng từ khớp `v > 0` nới 10% nếu thiếu."""
    if bbox_xyxy is None:
        return _bbox_from_joints(joints, size)
    width, height = float(size[0]), float(size[1])
    x1 = _clamp(bbox_xyxy[0], 0.0, width)
    y1 = _clamp(bbox_xyxy[1], 0.0, height)
    x2 = _clamp(bbox_xyxy[2], 0.0, width)
    y2 = _clamp(bbox_xyxy[3], 0.0, height)
    if x2 <= x1 or y2 <= y1:
        return None
    return (x1, y1, x2, y2)


def align_gt_joints(
    gt_joints: np.ndarray,
    pred: PredRecord | None,
) -> tuple[np.ndarray, bool]:
    """Lật trái/phải GT theo dự đoán nếu lỗi trung bình giảm quá 20% (`err_flip < 0.8 * err_orig`)."""
    if pred is None or not pred.detected or pred.joints is None:
        return gt_joints, False
    flipped = flip_lr(gt_joints)
    # Chỉ so trên khớp v = 2 ở cả hai hướng để đồng bộ tập khớp như `pose_accuracy.orient_gt_to_pred`.
    common = scored_mask(gt_joints) & scored_mask(flipped)
    if not np.any(common):
        return gt_joints, False
    pred_arr = np.asarray(pred.joints, dtype=np.float64)
    err_orig = float(np.mean(np.linalg.norm(pred_arr[common, :2] - gt_joints[common, :2], axis=1)))
    err_flip = float(np.mean(np.linalg.norm(pred_arr[common, :2] - flipped[common, :2], axis=1)))
    if err_flip < LR_ALIGN_IMPROVEMENT_RATIO * err_orig:
        return flipped, True
    return gt_joints, False


def _format_keypoint(x: float, y: float, vis: int, size: tuple[int, int]) -> str:
    if vis == 0:
        return "0 0 0"
    x_norm = _clamp(x / size[0], 0.0, 1.0)
    y_norm = _clamp(y / size[1], 0.0, 1.0)
    return f"{x_norm:.6f} {y_norm:.6f} {vis}"


def format_yolo_pose_line(
    joints: np.ndarray,
    bbox: BBoxXyxy,
    size: tuple[int, int],
) -> str:
    """Định dạng một dòng nhãn YOLO-pose (class 0, bbox chuẩn hoá, 5 điểm mặt `0 0 0`, 12 khớp SW12)."""
    width, height = float(size[0]), float(size[1])
    x1, y1, x2, y2 = bbox
    cx = _clamp(((x1 + x2) / 2.0) / width, 0.0, 1.0)
    cy = _clamp(((y1 + y2) / 2.0) / height, 0.0, 1.0)
    bw = _clamp((x2 - x1) / width, 0.0, 1.0)
    bh = _clamp((y2 - y1) / height, 0.0, 1.0)
    kpt_tokens = ["0 0 0"] * COCO17_COUNT
    for sw_idx, coco_idx in enumerate(COCO17_IDX):
        jx = float(joints[sw_idx, 0])
        jy = float(joints[sw_idx, 1])
        jv = int(joints[sw_idx, 2])
        kpt_tokens[coco_idx] = _format_keypoint(jx, jy, jv, size)
    return f"0 {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f} {' '.join(kpt_tokens)}"


def build_label_line(
    record: GtRecord,
    pred: PredRecord | None,
) -> tuple[str | None, bool]:
    """Dựng dòng nhãn YOLO-pose và cờ lật trái/phải; trả `(None, False)` khi khung phải bỏ qua."""
    raw_joints = np.asarray(record.joints, dtype=np.float64)
    if not np.any(raw_joints[:, 2] > 0):
        return None, False
    size = (record.width, record.height)
    bbox = resolve_bbox(record.bbox_xyxy, raw_joints, size)
    if bbox is None:
        return None, False
    aligned_joints, is_flipped = align_gt_joints(raw_joints, pred)
    return format_yolo_pose_line(aligned_joints, bbox, size), is_flipped

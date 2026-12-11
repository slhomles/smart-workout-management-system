"""Tính toán ở mức từng khung cho đánh giá độ chính xác khớp (spec §2.3)."""

from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np

from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_accuracy.stats import cluster_key
from app.eval.pose_data.joints import SW12, SW12_COUNT, flip_lr
from app.eval.pose_data.records import GtRecord

PCK_THRESHOLDS: tuple[float, ...] = (0.05, 0.1, 0.2)
PCK_THRESHOLD_KEYS: tuple[str, ...] = ("0.05", "0.1", "0.2")
NORMALIZERS: tuple[str, ...] = ("torso", "bbox")
PCK_PER_JOINT_THRESHOLD = 0.2
PCK_PER_JOINT_KEY = "0.2"
PDJ_TORSO_FRACTION = 0.2
PDJ_VISIBLE_SCORE = 0.5
STRATUM_MIN_VIDEOS = 2

_LEFT_SHOULDER = SW12.index("left_shoulder")
_RIGHT_SHOULDER = SW12.index("right_shoulder")
_LEFT_HIP = SW12.index("left_hip")
_RIGHT_HIP = SW12.index("right_hip")
_TORSO_INDICES: tuple[int, ...] = (_LEFT_SHOULDER, _RIGHT_SHOULDER, _LEFT_HIP, _RIGHT_HIP)


@dataclass(frozen=True)
class FrameEval:
    """Kết quả trung gian cho một cặp khung `(gt, pred)` phục vụ tổng hợp độ chính xác khớp."""

    cluster: str
    action: str
    view: str | None
    is_detected: bool
    is_flipped: bool
    mask: np.ndarray
    oriented_mask: np.ndarray
    errors_px: np.ndarray | None
    oriented_errors_px: np.ndarray | None
    pred_scores: np.ndarray | None
    gt_vis: np.ndarray
    norms: Mapping[str, float | None]
    pdj_mask: np.ndarray
    pdj_correct: np.ndarray


def gt_array(gt: GtRecord) -> np.ndarray:
    """Chuyển 12 khớp GT thành mảng `float64` shape `(12, 3)` gồm `[x, y, v]`."""
    return np.asarray(gt.joints, dtype=np.float64)


def pred_array(pred: PredRecord) -> np.ndarray | None:
    """Chuyển 12 khớp dự đoán thành mảng `float64` `(12, 3)` gồm `[x, y, score]`, hoặc `None` nếu không phát hiện."""
    if not pred.detected or pred.joints is None:
        return None
    return np.asarray(pred.joints, dtype=np.float64)


def scored_mask(gt_joints: np.ndarray, include_occluded: bool = False) -> np.ndarray:
    """Mặt nạ 12 khớp được chấm PCK/NME (`v = 2`, hoặc `v >= 1` khi `include_occluded=True`; `v = 0` luôn loại)."""
    vis = gt_joints[:, 2]
    return vis >= 1 if include_occluded else vis == 2


def torso_norm(gt: GtRecord | np.ndarray) -> float | None:
    """Đường chéo vai–hông dài hơn trên GT (`max(‖LS−RH‖, ‖RS−LH‖)`); `None` nếu thiếu khớp thân (`v < 1`)."""
    joints = gt_array(gt) if isinstance(gt, GtRecord) else np.asarray(gt, dtype=np.float64)
    if np.any(joints[list(_TORSO_INDICES), 2] < 1):
        return None
    diag_lr = float(np.linalg.norm(joints[_LEFT_SHOULDER, :2] - joints[_RIGHT_HIP, :2]))
    diag_rl = float(np.linalg.norm(joints[_RIGHT_SHOULDER, :2] - joints[_LEFT_HIP, :2]))
    size = max(diag_lr, diag_rl)
    return size if size > 0.0 else None


def bbox_norm(gt: GtRecord) -> float | None:
    """Cạnh lớn hơn `max(x2 - x1, y2 - y1)` của `bbox_xyxy` trên GT; `None` khi GT không có bbox."""
    if gt.bbox_xyxy is None:
        return None
    x1, y1, x2, y2 = gt.bbox_xyxy
    size = float(max(x2 - x1, y2 - y1))
    return size if size > 0.0 else None


def _pixel_errors(gt_joints: np.ndarray, pred_joints: np.ndarray | None) -> np.ndarray | None:
    if pred_joints is None:
        return None
    return np.linalg.norm(pred_joints[:, :2] - gt_joints[:, :2], axis=1)


def orient_gt_to_pred(
    gt_joints: np.ndarray,
    pred_joints: np.ndarray | None,
    include_occluded: bool = False,
) -> tuple[np.ndarray, bool]:
    """Định hướng trái/phải của GT theo dự đoán ở mức cả khung; chỉ lật khi lỗi trung bình nhỏ hơn hẳn."""
    gt = np.asarray(gt_joints, dtype=np.float64)
    if pred_joints is None:
        return gt.copy(), False
    pred = np.asarray(pred_joints, dtype=np.float64)
    flipped = flip_lr(gt)
    # Chỉ so trên khớp chấm được ở cả hai hướng để hai giá trị lỗi trung bình dùng chung tập khớp.
    common = scored_mask(gt, include_occluded) & scored_mask(flipped, include_occluded)
    if not np.any(common):
        return gt.copy(), False
    err_orig = float(np.mean(np.linalg.norm(pred[common, :2] - gt[common, :2], axis=1)))
    err_flip = float(np.mean(np.linalg.norm(pred[common, :2] - flipped[common, :2], axis=1)))
    if err_flip < err_orig:
        return flipped, True
    return gt.copy(), False


def _pdj_outcomes(
    gt_joints: np.ndarray,
    pred_joints: np.ndarray | None,
    errors_px: np.ndarray | None,
    torso: float | None,
) -> tuple[np.ndarray, np.ndarray]:
    if torso is None:
        empty = np.zeros(SW12_COUNT, dtype=bool)
        return empty, empty.copy()
    gt_vis = gt_joints[:, 2]
    pdj_mask = gt_vis >= 1
    if pred_joints is None or errors_px is None:
        return pdj_mask, np.zeros(SW12_COUNT, dtype=bool)
    pred_visible = pred_joints[:, 2] >= PDJ_VISIBLE_SCORE
    gt_visible = gt_vis == 2
    within_radius = errors_px <= PDJ_TORSO_FRACTION * torso
    pdj_correct = pdj_mask & (pred_visible == gt_visible) & within_radius
    return pdj_mask, pdj_correct


def evaluate_frame(
    gt: GtRecord,
    pred: PredRecord,
    include_occluded: bool = False,
) -> FrameEval:
    """Tính đầy đủ đại lượng trung gian của một khung để phục vụ tổng hợp PCK/NME/PDJ/chịu lật."""
    gt_joints = gt_array(gt)
    pred_joints = pred_array(pred)
    torso = torso_norm(gt_joints)
    bbox = bbox_norm(gt)
    oriented_gt, is_flipped = orient_gt_to_pred(gt_joints, pred_joints, include_occluded)
    errors_px = _pixel_errors(gt_joints, pred_joints)
    oriented_errors_px = _pixel_errors(oriented_gt, pred_joints)
    pdj_mask, pdj_correct = _pdj_outcomes(gt_joints, pred_joints, errors_px, torso)
    return FrameEval(
        cluster=cluster_key(gt.video_id, gt.sample_id),
        action=gt.action,
        view=gt.view,
        is_detected=pred_joints is not None,
        is_flipped=is_flipped,
        mask=scored_mask(gt_joints, include_occluded),
        oriented_mask=scored_mask(oriented_gt, include_occluded),
        errors_px=errors_px,
        oriented_errors_px=oriented_errors_px,
        pred_scores=None if pred_joints is None else pred_joints[:, 2].copy(),
        gt_vis=gt_joints[:, 2].copy(),
        norms={"torso": torso, "bbox": bbox},
        pdj_mask=pdj_mask,
        pdj_correct=pdj_correct,
    )


def frame_pck_hits(
    frame: FrameEval,
    scale: float,
    threshold: float,
    *,
    use_oriented: bool = False,
) -> list[float]:
    """Trả danh sách `1.0`/`0.0` cho từng khớp được chấm trong một khung ở ngưỡng `threshold * scale`."""
    mask = frame.oriented_mask if use_oriented else frame.mask
    count = int(np.sum(mask))
    if count == 0:
        return []
    errors = frame.oriented_errors_px if use_oriented else frame.errors_px
    if errors is None:
        return [0.0] * count
    return (errors[mask] <= threshold * scale).astype(np.float64).tolist()

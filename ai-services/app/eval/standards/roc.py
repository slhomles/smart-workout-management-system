"""Thống kê ROC cho hiệu chỉnh ngưỡng E6: AUC Mann–Whitney và chọn ngưỡng Youden/F1 (spec §2.6)."""

from collections.abc import Iterable
from dataclasses import asdict, dataclass
from fractions import Fraction

import numpy as np

VALID_DIRECTIONS: tuple[str, ...] = ("greater", "less")
VALID_CRITERIA: tuple[str, ...] = ("youden", "f1")


@dataclass(frozen=True)
class RocResult:
    """Kết quả AUC và các chỉ số phân loại tại ngưỡng tối ưu."""

    auc: float
    threshold: float
    tpr: float
    fpr: float
    precision: float
    recall: float
    f1: float
    n_pos: int
    n_neg: int

    def to_dict(self) -> dict[str, float | int]:
        """Chuyển kết quả thành dict đúng các khoá hợp đồng."""
        return asdict(self)


def _to_finite_1d(values: Iterable[float], name: str) -> np.ndarray:
    arr = np.asarray(list(values), dtype=np.float64)
    if arr.ndim != 1 or arr.size == 0:
        raise ValueError(f"{name} phải là dãy số 1 chiều không rỗng")
    if not np.all(np.isfinite(arr)):
        raise ValueError(f"{name} chỉ được chứa số hữu hạn")
    return arr


def auc(pos: Iterable[float], neg: Iterable[float]) -> float:
    """Tính AUC theo thống kê Mann–Whitney: `P(pos > neg) + 0.5 * P(pos == neg)`."""
    pos_arr = _to_finite_1d(pos, "pos")
    neg_sorted = np.sort(_to_finite_1d(neg, "neg"))
    # `left` là số mẫu neg < p, `right` là số mẫu neg <= p; trung bình của chúng bằng `(#<) + 0.5*(#==)`.
    left = np.searchsorted(neg_sorted, pos_arr, side="left")
    right = np.searchsorted(neg_sorted, pos_arr, side="right")
    numerator = int(np.sum(left + right))
    denominator = 2 * pos_arr.size * neg_sorted.size
    return numerator / denominator


def _counts_at_threshold(
    pos_arr: np.ndarray, neg_arr: np.ndarray, threshold: float, direction: str
) -> tuple[int, int]:
    if direction == "greater":
        return int(np.sum(pos_arr >= threshold)), int(np.sum(neg_arr >= threshold))
    return int(np.sum(pos_arr <= threshold)), int(np.sum(neg_arr <= threshold))


def _criterion_score(
    counts: tuple[int, int], totals: tuple[int, int], criterion: str
) -> Fraction:
    # Dùng phân số chính xác để tránh lệch dấu phẩy động khi phá hoà giữa các ngưỡng bằng điểm nhau.
    tp, fp = counts
    n_pos, n_neg = totals
    if criterion == "youden":
        return Fraction(tp * n_neg - fp * n_pos, n_pos * n_neg)
    return Fraction(2 * tp, n_pos + tp + fp)


def _build_roc_result(
    roc_auc: float, threshold: float, counts: tuple[int, int], totals: tuple[int, int]
) -> RocResult:
    tp, fp = counts
    n_pos, n_neg = totals
    tpr = tp / n_pos
    fpr = fp / n_neg
    predicted_pos = tp + fp
    precision = tp / predicted_pos if predicted_pos > 0 else 0.0
    recall = tpr
    f1 = (2.0 * precision * recall / (precision + recall)) if (precision + recall) > 0.0 else 0.0
    return RocResult(
        auc=roc_auc,
        threshold=threshold,
        tpr=tpr,
        fpr=fpr,
        precision=precision,
        recall=recall,
        f1=f1,
        n_pos=n_pos,
        n_neg=n_neg,
    )


def best_threshold(
    pos: Iterable[float],
    neg: Iterable[float],
    direction: str = "greater",
    criterion: str = "youden",
) -> RocResult:
    """Tìm ngưỡng quan sát tối ưu theo Youden hoặc F1; hoà điểm chọn ngưỡng nhỏ nhất."""
    if direction not in VALID_DIRECTIONS:
        raise ValueError(f"direction không hợp lệ: {direction!r}")
    if criterion not in VALID_CRITERIA:
        raise ValueError(f"criterion không hợp lệ: {criterion!r}")
    pos_arr = _to_finite_1d(pos, "pos")
    neg_arr = _to_finite_1d(neg, "neg")
    totals = (int(pos_arr.size), int(neg_arr.size))
    roc_auc = auc(pos_arr, neg_arr) if direction == "greater" else auc(-pos_arr, -neg_arr)

    candidates = np.unique(np.concatenate([pos_arr, neg_arr]))
    best_t = float(candidates[0])
    best_counts = _counts_at_threshold(pos_arr, neg_arr, best_t, direction)
    best_score = _criterion_score(best_counts, totals, criterion)
    for raw_t in candidates[1:]:
        candidate_t = float(raw_t)
        counts = _counts_at_threshold(pos_arr, neg_arr, candidate_t, direction)
        score = _criterion_score(counts, totals, criterion)
        if score > best_score:
            best_score = score
            best_t = candidate_t
            best_counts = counts
    return _build_roc_result(roc_auc, best_t, best_counts, totals)

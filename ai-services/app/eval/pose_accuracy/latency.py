"""Tóm tắt độ trễ suy luận từ danh sách dự đoán C3, loại bỏ khung warm-up (spec §2.9, PKEV-13)."""

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from app.eval.pose_accuracy.predictions import PredRecord


@dataclass(frozen=True)
class LatencySummary:
    """Thống kê độ trễ (ms) phục vụ khối `latency_ms` của hợp đồng C7 `sw-metrics/v1`."""

    p50: float | None
    p95: float | None
    mean: float | None
    n: int
    warmup_excluded: int

    def to_json_dict(self) -> dict[str, float | int | None]:
        """Xuất dict đúng thứ tự 5 khoá của khối `latency_ms` trong spec §2.9."""
        return {
            "p50": self.p50,
            "p95": self.p95,
            "mean": self.mean,
            "n": self.n,
            "warmup_excluded": self.warmup_excluded,
        }


def summarize_latency(predictions: Sequence[PredRecord]) -> LatencySummary:
    """Tính p50, p95, mean độ trễ trên các dòng không warm-up có `latency_ms` khác null."""
    warmup_excluded = sum(1 for record in predictions if record.is_warmup)
    # Độ trễ phản ánh thời gian gọi model nên vẫn giữ các khung `detected = false` không phải warm-up.
    values = [
        record.latency_ms
        for record in predictions
        if not record.is_warmup and record.latency_ms is not None
    ]
    if not values:
        return LatencySummary(
            p50=None,
            p95=None,
            mean=None,
            n=0,
            warmup_excluded=warmup_excluded,
        )

    arr = np.asarray(values, dtype=np.float64)
    p50, p95 = np.percentile(arr, [50, 95])
    return LatencySummary(
        p50=float(p50),
        p95=float(p95),
        mean=float(np.mean(arr)),
        n=len(values),
        warmup_excluded=warmup_excluded,
    )

"""Hàm lấy mẫu khung theo bước nhảy và chia tập theo video tất định (spec §2.10)."""

import math
import random
from collections.abc import Iterable

from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.records import GtRecord
from app.video_worker.geometry import round_half_up


def _is_valid_positive_int(value: object) -> bool:
    return not isinstance(value, bool) and isinstance(value, int) and value >= 1


def _validate_sampling_args(stride: int, max_per_video: int | None) -> None:
    if not _is_valid_positive_int(stride):
        raise EvalConfigError(f"stride phải là số nguyên >= 1, nhận {stride!r}")
    if max_per_video is not None and not _is_valid_positive_int(max_per_video):
        raise EvalConfigError(
            f"max_per_video phải là None hoặc số nguyên >= 1, nhận {max_per_video!r}"
        )


def sample_frames(
    records: Iterable[GtRecord], stride: int, max_per_video: int | None
) -> list[GtRecord]:
    """Giữ khung có `frame_idx % stride == 0` (giữ nguyên khi null), cắt tối đa mỗi `video_id`."""
    _validate_sampling_args(stride, max_per_video)
    counts_by_video: dict[str, int] = {}
    selected: list[GtRecord] = []
    for record in records:
        if record.frame_idx is not None and record.frame_idx % stride != 0:
            continue
        # Bản ghi đơn vị ảnh (video_id is None, vd COCO) không bị cắt bởi max_per_video.
        if record.video_id is not None and max_per_video is not None:
            kept = counts_by_video.get(record.video_id, 0)
            if kept >= max_per_video:
                continue
            counts_by_video[record.video_id] = kept + 1
        selected.append(record)
    return selected


def split_videos(
    video_ids: Iterable[str], val_frac: float, seed: int
) -> tuple[frozenset[str], frozenset[str]]:
    """Tách tập `video_ids` thành `(train, val)` rời nhau, tất định theo `seed`."""
    is_valid_frac = (
        not isinstance(val_frac, bool)
        and isinstance(val_frac, int | float)
        and math.isfinite(val_frac)
        and 0.0 <= val_frac <= 1.0
    )
    if not is_valid_frac:
        raise EvalConfigError(f"val_frac phải là số hữu hạn trong [0, 1], nhận {val_frac!r}")
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise EvalConfigError(f"seed phải là số nguyên, nhận {seed!r}")
    ids = sorted(set(video_ids))
    # Dùng PRNG chuẩn chỉ để chia tập đánh giá tất định theo seed, không dùng cho bảo mật.
    random.Random(seed).shuffle(ids)
    n_val = int(round_half_up(len(ids) * val_frac))
    return frozenset(ids[n_val:]), frozenset(ids[:n_val])

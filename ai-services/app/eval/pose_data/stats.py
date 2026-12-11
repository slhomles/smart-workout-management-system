"""Tính thống kê thuần cho tập bản ghi GT `sw-gt/v1` (spec ai-pose-eval-data §2.12)."""

from collections.abc import Iterable
from typing import Any

from app.eval.pose_data.joints import SW12, SW12_COUNT
from app.eval.pose_data.records import GtRecord
from app.video_worker.geometry import round_half_up

RATIO_DIGITS = 4
VISIBLE_CLEAR = 2

_CountKey = tuple[str, str, str, str | None]
_SplitKey = tuple[str, str]


def _accumulate_visible(vis_counts: list[int], record: GtRecord) -> None:
    for idx, (_x, _y, vis) in enumerate(record.joints):
        if vis == VISIBLE_CLEAR:
            vis_counts[idx] += 1


def _format_counts(counts: dict[_CountKey, int]) -> list[dict[str, Any]]:
    ordered_keys = sorted(counts, key=lambda k: (k[0], k[1], k[2], k[3] or ""))
    return [
        {
            "dataset": dataset,
            "split": split,
            "action": action,
            "view": view,
            "records": counts[(dataset, split, action, view)],
        }
        for dataset, split, action, view in ordered_keys
    ]


def _format_visible_ratio(
    split_totals: dict[_SplitKey, int],
    split_vis: dict[_SplitKey, list[int]],
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for key in sorted(split_totals):
        dataset, split = key
        total = split_totals[key]
        vis_counts = split_vis[key]
        joints = {
            name: round_half_up(vis_counts[idx] / total, RATIO_DIGITS)
            for idx, name in enumerate(SW12)
        }
        rows.append({
            "dataset": dataset,
            "split": split,
            "records": total,
            "joints": joints,
        })
    return rows


def compute_gt_stats(records: Iterable[GtRecord]) -> dict[str, Any]:
    """Tổng hợp số bản ghi theo `dataset × split × action × view` và tỉ lệ khớp `v = 2` theo SW12."""
    total = 0
    counts: dict[_CountKey, int] = {}
    split_totals: dict[_SplitKey, int] = {}
    split_vis: dict[_SplitKey, list[int]] = {}

    for record in records:
        total += 1
        count_key = (record.dataset, record.split, record.action, record.view)
        counts[count_key] = counts.get(count_key, 0) + 1
        split_key = (record.dataset, record.split)
        split_totals[split_key] = split_totals.get(split_key, 0) + 1
        vis_counts = split_vis.setdefault(split_key, [0] * SW12_COUNT)
        _accumulate_visible(vis_counts, record)

    return {
        "records": total,
        "counts": _format_counts(counts),
        "visible_ratio": _format_visible_ratio(split_totals, split_vis),
    }

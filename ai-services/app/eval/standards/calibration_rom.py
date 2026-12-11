"""Hiệu chỉnh ngưỡng đếm rep bằng phân vị ROM trên tập GT Penn Action train (spec §2.6)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

import app.eval.calibrate as calibrate
from app.eval.pose_accuracy import angles
from app.eval.pose_accuracy.angles import Measurement
from app.eval.pose_data.joints import SW12_COUNT, sw12_to_coco17
from app.eval.pose_data.penn import PENN_ACTION_TO_SLUG
from app.eval.pose_data.records import GtRecord
from app.eval.standards.calibration_roc import round4
from app.video_worker.rules import PoseRules

PENN_DATASET = "penn_action"
PENN_SPLIT = "train"
PENN_VIEW = "side"
GT_VISIBLE_FLAG = 2


def _gt_joints_to_coco17(record: GtRecord) -> np.ndarray:
    sw12 = np.zeros((SW12_COUNT, 3), dtype=np.float64)
    for idx, (x_val, y_val, vis) in enumerate(record.joints):
        sw12[idx, 0], sw12[idx, 1] = float(x_val), float(y_val)
        # Quy ước C2/§2.6: chỉ khớp thấy rõ (v == 2) có điểm tin cậy 1.0 khi đo góc GT.
        sw12[idx, 2] = 1.0 if vis == GT_VISIBLE_FLAG else 0.0
    return sw12_to_coco17(sw12)


def _group_penn_records(
    records: Sequence[GtRecord], rules: PoseRules
) -> dict[str, dict[str, list[GtRecord]]]:
    grouped: dict[str, dict[str, list[GtRecord]]] = {}
    for rec in records:
        if rec.dataset != PENN_DATASET or rec.split != PENN_SPLIT or rec.view != PENN_VIEW:
            continue
        slug = PENN_ACTION_TO_SLUG.get(rec.action)
        rule = None if slug is None else rules.exercises.get(slug)
        if slug is None or rule is None or rule.rep is None:
            continue
        video_key = rec.sample_id if rec.video_id is None else rec.video_id
        grouped.setdefault(slug, {}).setdefault(video_key, []).append(rec)
    return grouped


def _video_angle_series(
    frames: Sequence[GtRecord], measurement: Measurement, min_visibility: float
) -> list[float]:
    ordered = sorted(frames, key=lambda rec: (0 if rec.frame_idx is None else rec.frame_idx, rec.sample_id))
    series: list[float] = []
    for rec in ordered:
        measured = angles.measure(_gt_joints_to_coco17(rec), measurement, min_visibility)
        if measured is not None:
            series.append(measured.value)
    return series


def _rom_dict(n_videos: int, suggestion: calibrate.ThresholdSuggestion) -> dict[str, Any]:
    return {
        "dataset": PENN_DATASET,
        "split": PENN_SPLIT,
        "n_videos": n_videos,
        "n_samples": suggestion.stats.count,
        "p10": round4(suggestion.stats.p10),
        "p50": round4(suggestion.stats.p50),
        "p90": round4(suggestion.stats.p90),
        "suggested": {
            "extended_deg": round4(float(suggestion.suggested_extended)),
            "flexed_deg": round4(float(suggestion.suggested_flexed)),
            "partial_deg": round4(float(suggestion.suggested_partial)),
        },
    }


def compute_rom_by_slug(
    records: Sequence[GtRecord], rules: PoseRules, catalog: Mapping[str, Measurement]
) -> tuple[dict[str, dict[str, Any]], frozenset[str]]:
    """Gom khung Penn train quay nghiêng theo video và gọi `calibrate.suggest_rep_thresholds`."""
    grouped = _group_penn_records(records, rules)
    rom_by_slug: dict[str, dict[str, Any]] = {}
    insufficient: set[str] = set()
    for slug in sorted(grouped):
        rep_rule = rules.exercises[slug].rep
        if rep_rule is None:
            continue
        measurement = catalog[angles.measurement_id(rep_rule)]
        by_video = grouped[slug]
        series_list = [
            series
            for vid in sorted(by_video)
            if (series := _video_angle_series(by_video[vid], measurement, rules.min_visibility))
        ]
        if not series_list:
            insufficient.add(slug)
            continue
        # Gọi qua thuộc tính module `calibrate` để test có thể gắn spy kiểm chứng.
        suggestion = calibrate.suggest_rep_thresholds(series_list, rep_rule, calibrate.DEFAULT_MARGIN_DEG)
        if suggestion is None:
            insufficient.add(slug)
        else:
            rom_by_slug[slug] = _rom_dict(len(series_list), suggestion)
    return rom_by_slug, frozenset(insufficient)

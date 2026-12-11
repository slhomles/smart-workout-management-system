"""Chỉ số đánh giá đếm rep: MAE, nMAE, OBO, exact, theo lớp và CI 95% bootstrap (spec §2.2)."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

import numpy as np

from app.eval.pose_accuracy.stats import CI, bootstrap_ci
from app.eval.pose_data.replay import ReplayPrediction
from app.eval.pose_data.sequences import LandmarkSequence
from app.eval.rep_form.repcount import RepCountRecord

OBO_TOLERANCE = 1
BOOTSTRAP_N = 1000
BOOTSTRAP_SEED = 0


@dataclass(frozen=True)
class RepTruth:
    """Nhãn số rep thật và tên lớp/bài tập của một video để chấm đếm rep."""

    count: int
    action: str


def _mean_stat(values: np.ndarray) -> float:
    return float(np.mean(values))


def _ci_to_dict(ci: CI) -> dict[str, object]:
    return {**ci.to_json_dict(), "insufficient": ci.insufficient}


def _compute_group_metrics(pairs: list[tuple[int, int]]) -> dict[str, object]:
    n_videos = len(pairs)
    if n_videos == 0:
        return {
            "n_videos": 0,
            "mae": None,
            "nmae": None,
            "obo": None,
            "exact": None,
        }
    abs_errors = [abs(pred_count - gt_count) for pred_count, gt_count in pairs]
    # nMAE kiểu TransRAC chỉ tính trên mẫu có gt > 0 để tránh chia cho 0 (spec §2.2).
    nmae_terms = [
        abs(pred_count - gt_count) / gt_count for pred_count, gt_count in pairs if gt_count > 0
    ]
    return {
        "n_videos": n_videos,
        "mae": float(sum(abs_errors) / n_videos),
        "nmae": float(sum(nmae_terms) / len(nmae_terms)) if nmae_terms else None,
        "obo": float(sum(1 for err in abs_errors if err <= OBO_TOLERANCE) / n_videos),
        "exact": float(sum(1 for err in abs_errors if err == 0) / n_videos),
    }


def _compute_bootstrap_ci(scored: list[tuple[str, int, RepTruth]]) -> dict[str, dict[str, object]]:
    # Mỗi video là một cụm độc lập cho bootstrap 95% (spec §2.2, D13).
    mae_clusters = {vid: [float(abs(pred_c - truth.count))] for vid, pred_c, truth in scored}
    obo_clusters = {
        vid: [1.0 if abs(pred_c - truth.count) <= OBO_TOLERANCE else 0.0]
        for vid, pred_c, truth in scored
    }
    exact_clusters = {
        vid: [1.0 if pred_c == truth.count else 0.0] for vid, pred_c, truth in scored
    }
    return {
        "mae": _ci_to_dict(
            bootstrap_ci(mae_clusters, _mean_stat, n_boot=BOOTSTRAP_N, seed=BOOTSTRAP_SEED)
        ),
        "obo": _ci_to_dict(
            bootstrap_ci(obo_clusters, _mean_stat, n_boot=BOOTSTRAP_N, seed=BOOTSTRAP_SEED)
        ),
        "exact": _ci_to_dict(
            bootstrap_ci(exact_clusters, _mean_stat, n_boot=BOOTSTRAP_N, seed=BOOTSTRAP_SEED)
        ),
    }


def rep_count_metrics(
    pred: Mapping[str, int],
    gt: Mapping[str, RepTruth],
) -> dict[str, object]:
    """Tính MAE, nMAE, OBO, exact, phân theo lớp và CI 95% bootstrap theo video trên tập `gt`."""
    scored: list[tuple[str, int, RepTruth]] = []
    n_missing = 0
    for video_id in sorted(gt):
        if video_id not in pred:
            n_missing += 1
            continue
        scored.append((video_id, int(pred[video_id]), gt[video_id]))

    overall = _compute_group_metrics([(pred_c, truth.count) for _, pred_c, truth in scored])
    by_action: dict[str, list[tuple[int, int]]] = defaultdict(list)
    for _, pred_c, truth in scored:
        by_action[truth.action].append((pred_c, truth.count))
    per_class = {
        action: _compute_group_metrics(by_action[action]) for action in sorted(by_action)
    }

    return {
        "n_videos": overall["n_videos"],
        "n_missing": n_missing,
        "mae": overall["mae"],
        "nmae": overall["nmae"],
        "obo": overall["obo"],
        "exact": overall["exact"],
        "per_class": per_class,
        "ci95": _compute_bootstrap_ci(scored),
    }


def rep_truth_from_records(records: Iterable[RepCountRecord]) -> dict[str, RepTruth]:
    """Dựng bản đồ ground truth `video_id -> RepTruth` từ danh sách bản ghi RepCount-A."""
    return {
        record.video_id: RepTruth(count=record.count, action=record.action_type)
        for record in records
    }


def rep_truth_from_sequences(sequences: Mapping[str, LandmarkSequence]) -> dict[str, RepTruth]:
    """Dựng ground truth `sequence_id -> RepTruth` từ tập chuỗi C4, bỏ chuỗi thiếu `rep_count`."""
    return {
        seq.sequence_id: RepTruth(count=seq.labels.rep_count, action=seq.exercise_slug)
        for seq in sequences.values()
        if seq.labels.rep_count is not None
    }


def pred_counts(predictions: Mapping[str, ReplayPrediction]) -> dict[str, int]:
    """Trích bản đồ `sequence_id -> rep_count` từ tập kết quả replay C5."""
    return {pred.sequence_id: pred.rep_count for pred in predictions.values()}

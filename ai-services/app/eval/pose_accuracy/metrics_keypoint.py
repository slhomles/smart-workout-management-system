"""Ghép cặp GT–dự đoán và tổng hợp chỉ số độ chính xác khớp kèm CI bootstrap theo cụm (spec §2.3, §2.9)."""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from app.eval.pose_accuracy.keypoint_frames import (
    NORMALIZERS,
    PCK_PER_JOINT_KEY,
    PCK_PER_JOINT_THRESHOLD,
    PCK_THRESHOLD_KEYS,
    PCK_THRESHOLDS,
    STRATUM_MIN_VIDEOS,
    FrameEval,
    evaluate_frame,
    frame_pck_hits,
)
from app.eval.pose_accuracy.predictions import PredRecord
from app.eval.pose_accuracy.stats import CI, bootstrap_ci
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import SW12, SW12_COUNT
from app.eval.pose_data.records import GtRecord


@dataclass(frozen=True)
class ScoreOptions:
    """Tuỳ chọn chấm độ chính xác khớp và cấu hình bootstrap theo cụm."""

    include_occluded: bool = False
    n_boot: int = 1000
    seed: int = 0


@dataclass(frozen=True)
class Stratum:
    """Kết quả phân tầng theo cặp `(action, view)` của GT (spec §2.3, §2.9)."""

    action: str
    view: str | None
    n_videos: int
    pck_torso_02: float | None
    insufficient: bool

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự trường của một tầng trong hợp đồng C7."""
        return {
            "action": self.action,
            "view": self.view,
            "n_videos": self.n_videos,
            "pck_torso_02": self.pck_torso_02,
            "insufficient": self.insufficient,
        }


@dataclass(frozen=True)
class _PckMode:
    detected_only: bool = False
    use_oriented: bool = False


def _ci_matrix_to_json(
    matrix: Mapping[str, Mapping[str, CI]],
) -> dict[str, dict[str, dict[str, float | None]]]:
    return {
        norm: {key: matrix[norm][key].to_json_dict() for key in PCK_THRESHOLD_KEYS}
        for norm in NORMALIZERS
    }


@dataclass(frozen=True)
class KeypointMetrics:
    """Toàn bộ phần độ chính xác khớp của hợp đồng C7 `sw-metrics/v1` (spec §2.9)."""

    n_videos: int
    n_frames: int
    n_excluded_torso: int
    detection_rate: CI
    pck: dict[str, dict[str, CI]]
    pck_detected: dict[str, dict[str, CI]]
    pck_fliptol: dict[str, dict[str, CI]]
    n_flipped_frames: int
    pdj: CI
    pck_per_joint: dict[str, dict[str, dict[str, float | None]]]
    nme: dict[str, CI]
    nme_per_joint: dict[str, dict[str, float | None]]
    strata: tuple[Stratum, ...]

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất đúng 13 khoá phần độ chính xác khớp của C7 theo đúng thứ tự spec §2.9."""
        return {
            "n_videos": self.n_videos,
            "n_frames": self.n_frames,
            "n_excluded_torso": self.n_excluded_torso,
            "detection_rate": self.detection_rate.to_json_dict(),
            "pck": _ci_matrix_to_json(self.pck),
            "pck_detected": _ci_matrix_to_json(self.pck_detected),
            "pck_fliptol": _ci_matrix_to_json(self.pck_fliptol),
            "n_flipped_frames": self.n_flipped_frames,
            "pdj": self.pdj.to_json_dict(),
            "pck_per_joint": {
                norm: {
                    PCK_PER_JOINT_KEY: {
                        name: self.pck_per_joint[norm][PCK_PER_JOINT_KEY][name] for name in SW12
                    }
                }
                for norm in NORMALIZERS
            },
            "nme": {norm: self.nme[norm].to_json_dict() for norm in NORMALIZERS},
            "nme_per_joint": {
                "torso": {name: self.nme_per_joint["torso"][name] for name in SW12},
            },
            "strata": [stratum.to_json_dict() for stratum in self.strata],
        }


def pair_with_gt(
    gt_records: Sequence[GtRecord],
    predictions: Sequence[PredRecord],
) -> list[tuple[GtRecord, PredRecord]]:
    """Ghép dự đoán với GT theo `sample_id` và giữ thứ tự dự đoán; báo `EvalConfigError` nếu lạ hoặc trùng."""
    gt_by_id: dict[str, GtRecord] = {}
    for gt in gt_records:
        if gt.sample_id in gt_by_id:
            raise EvalConfigError(f'sample_id bị trùng trong GT: "{gt.sample_id}"')
        gt_by_id[gt.sample_id] = gt

    pairs: list[tuple[GtRecord, PredRecord]] = []
    seen_pred_ids: set[str] = set()
    for pred in predictions:
        if pred.sample_id in seen_pred_ids:
            raise EvalConfigError(f'sample_id bị trùng trong dự đoán: "{pred.sample_id}"')
        seen_pred_ids.add(pred.sample_id)
        matched = gt_by_id.get(pred.sample_id)
        if matched is None:
            raise EvalConfigError(f'sample_id dự đoán không tồn tại trong GT: "{pred.sample_id}"')
        pairs.append((matched, pred))
    return pairs


def _mean(values: np.ndarray) -> float:
    return float(np.mean(values))


def _pck_by_cluster(
    frames: Sequence[FrameEval],
    norm: str,
    threshold: float,
    mode: _PckMode,
) -> dict[str, list[float]]:
    by_cluster: dict[str, list[float]] = defaultdict(list)
    for frame in frames:
        if mode.detected_only and not frame.is_detected:
            continue
        scale = frame.norms[norm]
        if scale is None:
            continue
        hits = frame_pck_hits(frame, scale, threshold, use_oriented=mode.use_oriented)
        if hits:
            by_cluster[frame.cluster].extend(hits)
    return by_cluster


def _pck_matrix(
    frames: Sequence[FrameEval], options: ScoreOptions, mode: _PckMode
) -> dict[str, dict[str, CI]]:
    return {
        norm: {
            key: bootstrap_ci(_pck_by_cluster(frames, norm, threshold, mode), _mean, options.n_boot, options.seed)
            for key, threshold in zip(PCK_THRESHOLD_KEYS, PCK_THRESHOLDS, strict=True)
        }
        for norm in NORMALIZERS
    }


def _pck_per_joint_for_norm(
    frames: Sequence[FrameEval],
    norm: str,
    threshold: float,
) -> dict[str, float | None]:
    correct = np.zeros(SW12_COUNT, dtype=np.int64)
    total = np.zeros(SW12_COUNT, dtype=np.int64)
    for frame in frames:
        scale = frame.norms[norm]
        if scale is None:
            continue
        total += frame.mask.astype(np.int64)
        if frame.errors_px is not None:
            hits = frame.mask & (frame.errors_px <= threshold * scale)
            correct += hits.astype(np.int64)
    return {
        name: (float(correct[idx] / total[idx]) if total[idx] > 0 else None)
        for idx, name in enumerate(SW12)
    }


def _nme_by_cluster(frames: Sequence[FrameEval], norm: str) -> dict[str, list[float]]:
    by_cluster: dict[str, list[float]] = defaultdict(list)
    for frame in frames:
        scale = frame.norms[norm]
        if scale is None or frame.errors_px is None or not np.any(frame.mask):
            continue
        by_cluster[frame.cluster].extend((frame.errors_px[frame.mask] / scale).tolist())
    return by_cluster


def _nme_per_joint_torso(frames: Sequence[FrameEval]) -> dict[str, float | None]:
    sums = np.zeros(SW12_COUNT, dtype=np.float64)
    counts = np.zeros(SW12_COUNT, dtype=np.int64)
    for frame in frames:
        scale = frame.norms["torso"]
        if scale is None or frame.errors_px is None:
            continue
        sums[frame.mask] += frame.errors_px[frame.mask] / scale
        counts += frame.mask.astype(np.int64)
    return {
        name: (float(sums[idx] / counts[idx]) if counts[idx] > 0 else None)
        for idx, name in enumerate(SW12)
    }


def _detection_rate_ci(frames: Sequence[FrameEval], options: ScoreOptions) -> CI:
    by_cluster: dict[str, list[float]] = defaultdict(list)
    for frame in frames:
        by_cluster[frame.cluster].append(1.0 if frame.is_detected else 0.0)
    return bootstrap_ci(by_cluster, _mean, options.n_boot, options.seed)


def _pdj_ci(frames: Sequence[FrameEval], options: ScoreOptions) -> CI:
    by_cluster: dict[str, list[float]] = defaultdict(list)
    for frame in frames:
        if frame.norms["torso"] is None or not np.any(frame.pdj_mask):
            continue
        hits = frame.pdj_correct[frame.pdj_mask].astype(np.float64).tolist()
        by_cluster[frame.cluster].extend(hits)
    return bootstrap_ci(by_cluster, _mean, options.n_boot, options.seed)


def _stratum_pck_torso_02(frames: Sequence[FrameEval]) -> float | None:
    by_cluster = _pck_by_cluster(frames, "torso", PCK_PER_JOINT_THRESHOLD, _PckMode())
    values = [val for cluster_vals in by_cluster.values() for val in cluster_vals]
    return float(np.mean(values)) if values else None


def _compute_strata(frames: Sequence[FrameEval]) -> tuple[Stratum, ...]:
    grouped: dict[tuple[str, str | None], list[FrameEval]] = defaultdict(list)
    for frame in frames:
        grouped[(frame.action, frame.view)].append(frame)

    ordered_keys = sorted(grouped, key=lambda key: (key[0], key[1] or ""))
    strata: list[Stratum] = []
    for action, view in ordered_keys:
        group = grouped[(action, view)]
        n_videos = len({frame.cluster for frame in group})
        strata.append(
            Stratum(
                action=action,
                view=view,
                n_videos=n_videos,
                pck_torso_02=_stratum_pck_torso_02(group),
                insufficient=n_videos < STRATUM_MIN_VIDEOS,
            )
        )
    return tuple(strata)


def score_keypoints(
    pairs: Sequence[tuple[GtRecord, PredRecord]],
    options: ScoreOptions = ScoreOptions(),
) -> KeypointMetrics:
    """Tính toàn bộ chỉ số độ chính xác khớp (PCK, NME, tỉ lệ phát hiện, PDJ, chịu lật, phân tầng)."""
    frames = [evaluate_frame(gt, pred, options.include_occluded) for gt, pred in pairs]
    return KeypointMetrics(
        n_videos=len({frame.cluster for frame in frames}),
        n_frames=len(frames),
        n_excluded_torso=sum(1 for frame in frames if frame.norms["torso"] is None),
        detection_rate=_detection_rate_ci(frames, options),
        pck=_pck_matrix(frames, options, _PckMode()),
        pck_detected=_pck_matrix(frames, options, _PckMode(detected_only=True)),
        pck_fliptol=_pck_matrix(frames, options, _PckMode(use_oriented=True)),
        n_flipped_frames=sum(1 for frame in frames if frame.is_flipped),
        pdj=_pdj_ci(frames, options),
        pck_per_joint={
            norm: {PCK_PER_JOINT_KEY: _pck_per_joint_for_norm(frames, norm, PCK_PER_JOINT_THRESHOLD)}
            for norm in NORMALIZERS
        },
        nme={
            norm: bootstrap_ci(_nme_by_cluster(frames, norm), _mean, options.n_boot, options.seed)
            for norm in NORMALIZERS
        },
        nme_per_joint={"torso": _nme_per_joint_torso(frames)},
        strata=_compute_strata(frames),
    )

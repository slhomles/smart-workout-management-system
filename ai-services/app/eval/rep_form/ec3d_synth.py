"""Sinh chuỗi landmark C4 2D có nhiễu thực tế từ chuỗi 3D EC3D, tất định theo seed (spec §2.5, D11, D14)."""

from __future__ import annotations

import hashlib
import math
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.eval.pose_accuracy.keypoint_frames import torso_norm
from app.eval.pose_accuracy.metrics_schema import parse_metrics
from app.eval.pose_data.checks import as_number
from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.joints import SW12, SW12_COUNT, sw12_to_blazepose33
from app.eval.pose_data.sequences import (
    SEQUENCE_LAYOUT,
    SEQUENCE_SCHEMA,
    LandmarkPoint,
    LandmarkSequence,
    SequenceFrame,
    SequenceLabels,
    SequenceOrigin,
    parse_landmark_sequence,
)
from app.eval.rep_form.mistakes_map import MistakesMap, expected_codes
from app.eval.standards.cli_io import read_required_json
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.projection import CameraSpec, build_body_frame, project_2d
from app.video_worker.analyzer import frame_time_ms

# Nguồn C4 dành riêng cho chuỗi sinh từ EC3D (spec ai-pose-eval-data §2.11).
SYNTH_SOURCE = "ec3d_synth"
# Khung vẽ 16:9 cố định và lề 10 % để toạ độ chuẩn hoá nằm trong [0, 1] (plan D11, D14).
CANVAS_WIDTH = 1280
CANVAS_HEIGHT = 720
CANVAS_MARGIN_RATIO = 0.1
# Khoảng góc đặt camera quay nghiêng theo spec ai-pose-rep-form-eval §2.5.
YAW_RANGE_DEG: tuple[float, float] = (-15.0, 15.0)
PITCH_RANGE_DEG: tuple[float, float] = (0.0, 15.0)
# Mỗi chuỗi EC3D là đúng một rep (spec ai-pose-rep-form-eval §2.5).
EC3D_REP_COUNT = 1
SYNTH_VISIBILITY = 1.0
# Sai số Euclid 2D của nhiễu Gauss đẳng hướng N(0, σ²) có trung bình σ·√(π/2), nên σ_j = NME_j × L / √(π/2).
RAYLEIGH_MEAN_FACTOR = math.sqrt(math.pi / 2.0)

_SEED_HASH_BYTES = 4
_CANVAS_CENTER_X = CANVAS_WIDTH / 2.0
_CANVAS_CENTER_Y = CANVAS_HEIGHT / 2.0
_AVAIL_WIDTH = CANVAS_WIDTH * (1.0 - 2.0 * CANVAS_MARGIN_RATIO)
_AVAIL_HEIGHT = CANVAS_HEIGHT * (1.0 - 2.0 * CANVAS_MARGIN_RATIO)
_MAX_PITCH_ABS_DEG = 90.0


@dataclass(frozen=True)
class NoiseProfile:
    """Hồ sơ nhiễu theo từng khớp SW12 và tỉ lệ phát hiện trích từ C7."""

    nme_per_joint: tuple[float, ...]
    detection_rate: float


@dataclass(frozen=True)
class SynthConfig:
    """Cấu hình sinh chuỗi C4 từ EC3D: seed, tập split, trục hướng lên và dải góc camera."""

    seed: int
    split: str = "test"
    up_axis: int = 2
    yaw_range_deg: tuple[float, float] = YAW_RANGE_DEG
    pitch_range_deg: tuple[float, float] = PITCH_RANGE_DEG


def _extract_nme_per_joint(metrics: Mapping[str, Any]) -> tuple[float, ...]:
    nme_block = metrics.get("nme_per_joint")
    if not isinstance(nme_block, Mapping):
        raise EvalConfigError("C7 thiếu khối nme_per_joint hợp lệ")
    torso = nme_block.get("torso")
    if not isinstance(torso, Mapping):
        raise EvalConfigError("C7 thiếu khối nme_per_joint.torso hợp lệ")
    values: list[float] = []
    for joint in SW12:
        raw_val = torso.get(joint)
        num = as_number(raw_val)
        if num is None or not math.isfinite(num) or num < 0.0:
            raise EvalConfigError(f"C7 thiếu hoặc có giá trị NME không hợp lệ ở khớp {joint!r}")
        values.append(num)
    return tuple(values)


def _extract_detection_rate(metrics: Mapping[str, Any]) -> float:
    det_block = metrics.get("detection_rate")
    if not isinstance(det_block, Mapping):
        raise EvalConfigError("C7 thiếu khối detection_rate hợp lệ")
    det = as_number(det_block.get("value"))
    if det is None or not math.isfinite(det) or not (0.0 <= det <= 1.0):
        raise EvalConfigError("C7 thiếu hoặc có detection_rate.value không nằm trong [0, 1]")
    return det


def noise_profile_from_metrics(metrics: Mapping[str, Any]) -> NoiseProfile:
    """Trích `NoiseProfile` (12 giá trị NME theo thứ tự `SW12` và tỉ lệ phát hiện) từ dict C7."""
    return NoiseProfile(
        nme_per_joint=_extract_nme_per_joint(metrics),
        detection_rate=_extract_detection_rate(metrics),
    )


def load_noise_profile(path: Path) -> NoiseProfile:
    """Đọc tệp C7 `sw-metrics/v1` và trích `NoiseProfile`; thiếu/null ném `EvalConfigError`."""
    return noise_profile_from_metrics(parse_metrics(read_required_json(path)))


def sequence_rng(seed: int, sequence_id: str) -> np.random.Generator:
    """Tạo bộ sinh số ngẫu nhiên riêng cho từng `sequence_id`, không phụ thuộc thứ tự chuỗi."""
    if isinstance(seed, bool) or not isinstance(seed, int) or seed < 0:
        raise EvalConfigError(f"seed phải là số nguyên không âm, nhận {seed!r}")
    digest = hashlib.sha256(sequence_id.encode("utf-8")).digest()
    seq_hash = int.from_bytes(digest[:_SEED_HASH_BYTES], "big")
    return np.random.default_rng([seed, seq_hash])


def _validate_angle_range(
    bounds: tuple[float, float],
    name: str,
    max_abs: float | None = None,
) -> None:
    lo, hi = bounds
    if not (math.isfinite(lo) and math.isfinite(hi)) or lo > hi:
        raise EvalConfigError(f"{name} phải là khoảng hữu hạn [lo, hi] với lo <= hi, nhận {bounds!r}")
    if max_abs is not None and (abs(lo) >= max_abs or abs(hi) >= max_abs):
        raise EvalConfigError(f"{name} phải nằm trong (-{max_abs}, {max_abs}), nhận {bounds!r}")


def _validate_profile(profile: NoiseProfile) -> np.ndarray:
    if len(profile.nme_per_joint) != SW12_COUNT:
        raise EvalConfigError(f"nme_per_joint phải có đúng {SW12_COUNT} giá trị")
    nme_arr = np.asarray(profile.nme_per_joint, dtype=np.float64)
    if not np.all(np.isfinite(nme_arr)) or bool(np.any(nme_arr < 0.0)):
        raise EvalConfigError("mọi giá trị trong nme_per_joint phải hữu hạn và không âm")
    if not math.isfinite(profile.detection_rate) or not (0.0 <= profile.detection_rate <= 1.0):
        raise EvalConfigError("detection_rate phải hữu hạn và nằm trong [0, 1]")
    return nme_arr


def place_on_canvas(points2d: np.ndarray) -> np.ndarray:
    """Co giãn đều và tịnh tiến cả chuỗi 2D `(T, 12, 2)` vào giữa khung `CANVAS_WIDTH × CANVAS_HEIGHT`."""
    arr = np.asarray(points2d, dtype=np.float64)
    if arr.ndim != 3 or arr.shape[0] < 1 or arr.shape[1:] != (SW12_COUNT, 2):
        fail("points2d", f"phải có shape (T >= 1, {SW12_COUNT}, 2)")
    if not np.all(np.isfinite(arr)):
        fail("points2d", "chứa toạ độ không hữu hạn")
    min_xy = arr.min(axis=(0, 1))
    max_xy = arr.max(axis=(0, 1))
    span_x = float(max_xy[0] - min_xy[0])
    span_y = float(max_xy[1] - min_xy[1])
    scales: list[float] = []
    if span_x > 0.0:
        scales.append(_AVAIL_WIDTH / span_x)
    if span_y > 0.0:
        scales.append(_AVAIL_HEIGHT / span_y)
    if not scales:
        fail("points2d", "mọi điểm chiếu trùng nhau, không thể co giãn lên khung vẽ")
    center_xy = 0.5 * (min_xy + max_xy)
    canvas_center = np.array([_CANVAS_CENTER_X, _CANVAS_CENTER_Y], dtype=np.float64)
    return (arr - center_xy) * min(scales) + canvas_center


def _project_clean_frames(
    seq3d: Sequence3D,
    yaw: float,
    pitch: float,
    up_axis: int,
) -> dict[int, np.ndarray]:
    joints3d = np.asarray(seq3d.joints3d, dtype=np.float64)
    if joints3d.ndim != 3 or joints3d.shape[0] < 1 or joints3d.shape[1:] != (SW12_COUNT, 3):
        fail(f"{seq3d.sequence_id}.joints3d", f"phải có shape (T >= 1, {SW12_COUNT}, 3)")
    finite_indices = np.flatnonzero(np.all(np.isfinite(joints3d), axis=(1, 2)))
    if finite_indices.size == 0:
        fail(f"{seq3d.sequence_id}.joints3d", "không có khung hình hữu hạn nào")
    body = build_body_frame(np.mean(joints3d[finite_indices], axis=0), up_axis=up_axis)
    if body is None:
        fail(f"{seq3d.sequence_id}.joints3d", "không dựng được khung thân từ tư thế trung bình")
    # Dùng chiếu trực giao (không focal/distance) cho toàn bộ chuỗi với camera cố định (D14).
    camera = CameraSpec(yaw_deg=yaw, pitch_deg=pitch)
    projected: list[np.ndarray] = []
    for idx in finite_indices:
        pts2d = project_2d(joints3d[int(idx)], body, camera)
        if pts2d is None:
            fail(f"{seq3d.sequence_id}.joints3d[{int(idx)}]", "chiếu 2D thất bại")
        projected.append(pts2d)
    placed = place_on_canvas(np.stack(projected, axis=0))
    return {int(frame_idx): placed[pos] for pos, frame_idx in enumerate(finite_indices)}


def _landmarks_from_sw12(noisy_xy: np.ndarray) -> tuple[LandmarkPoint, ...]:
    sw12 = np.column_stack((noisy_xy, np.full(SW12_COUNT, SYNTH_VISIBILITY, dtype=np.float64)))
    bp33 = sw12_to_blazepose33(sw12, CANVAS_WIDTH, CANVAS_HEIGHT)
    return tuple((float(row[0]), float(row[1]), float(row[2]), float(row[3])) for row in bp33)


def _synth_frame(
    pixel_t: np.ndarray | None,
    nme_arr: np.ndarray,
    detection_rate: float,
    rng: np.random.Generator,
) -> tuple[LandmarkPoint, ...] | None:
    # Luôn rút đủ cả drop và noise cho mọi khung để số lần rút không phụ thuộc việc bỏ khung (D14).
    drop_draw = float(rng.random())
    noise = rng.standard_normal((SW12_COUNT, 2))
    if pixel_t is None or drop_draw >= detection_rate:
        return None
    torso_px = torso_norm(np.column_stack((pixel_t, np.ones(SW12_COUNT, dtype=np.float64))))
    if torso_px is None:
        return None
    sigma = nme_arr * torso_px / RAYLEIGH_MEAN_FACTOR
    return _landmarks_from_sw12(pixel_t + noise * sigma[:, None])


def _assemble_sequence(
    seq3d: Sequence3D,
    frames: tuple[SequenceFrame, ...],
    outcome: str,
    origin: SequenceOrigin,
) -> LandmarkSequence:
    seq = LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=seq3d.sequence_id,
        exercise_slug=seq3d.exercise_slug,
        source=SYNTH_SOURCE,
        fps=float(seq3d.fps),
        width=CANVAS_WIDTH,
        height=CANVAS_HEIGHT,
        layout=SEQUENCE_LAYOUT,
        model_id=None,
        frames=frames,
        labels=SequenceLabels(
            rep_count=EC3D_REP_COUNT,
            rep_bounds_ms=None,
            dataset_mistakes=(seq3d.label_name,),
            expected_codes=expected_codes(outcome),
        ),
        origin=origin,
    )
    return parse_landmark_sequence(seq.to_json_dict())


def synth_sequence(
    seq3d: Sequence3D,
    profile: NoiseProfile,
    config: SynthConfig,
    mistakes: MistakesMap,
) -> LandmarkSequence:
    """Chuyển một chuỗi `Sequence3D` EC3D sang `LandmarkSequence` C4 có nhiễu thực tế theo seed."""
    # Kiểm nhãn và hồ sơ nhiễu trước khi rút số ngẫu nhiên.
    outcome = mistakes.expected(seq3d.act, seq3d.label_name, f"{seq3d.sequence_id}.label")
    nme_arr = _validate_profile(profile)
    _validate_angle_range(config.yaw_range_deg, "yaw_range_deg")
    _validate_angle_range(config.pitch_range_deg, "pitch_range_deg", max_abs=_MAX_PITCH_ABS_DEG)

    rng = sequence_rng(config.seed, seq3d.sequence_id)
    # Rút cố định yaw trước rồi pitch để đảm bảo tính tái lập theo seed (D14).
    yaw = float(rng.uniform(*config.yaw_range_deg))
    pitch = float(rng.uniform(*config.pitch_range_deg))
    placed_by_frame = _project_clean_frames(seq3d, yaw, pitch, config.up_axis)

    total_frames = int(np.asarray(seq3d.joints3d).shape[0])
    frames = tuple(
        SequenceFrame(
            t_ms=frame_time_ms(idx, seq3d.fps),
            landmarks=_synth_frame(placed_by_frame.get(idx), nme_arr, profile.detection_rate, rng),
        )
        for idx in range(total_frames)
    )
    origin = SequenceOrigin(
        dataset_sample_id=seq3d.sequence_id,
        yaw_deg=yaw,
        pitch_deg=pitch,
        noise_seed=config.seed,
    )
    return _assemble_sequence(seq3d, frames, outcome, origin)


def synth_sequences(
    sequences: Iterable[Sequence3D],
    profile: NoiseProfile,
    config: SynthConfig,
    mistakes: MistakesMap,
) -> list[LandmarkSequence]:
    """Lọc các chuỗi thuộc `config.split`, sắp theo `sequence_id` và sinh lần lượt sang C4."""
    _validate_profile(profile)
    sequence_rng(config.seed, "")
    selected = sorted(
        (seq for seq in sequences if seq.split == config.split),
        key=lambda seq: seq.sequence_id,
    )
    return [synth_sequence(seq, profile, config, mistakes) for seq in selected]

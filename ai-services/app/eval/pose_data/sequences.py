"""Validator chuỗi landmark `sw-landmarks/v1` (C4), ghi JSON và tái xuất C5 (spec §2.11)."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.pose_data.checks import (
    expect_enum,
    expect_finite_number,
    expect_int,
    expect_list,
    expect_number_in_range,
    expect_object,
    expect_optional_finite_number,
    expect_optional_int,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import fail
from app.eval.pose_data.joints import BLAZEPOSE33_COLS, LAYOUT_SIZES
from app.eval.pose_data.replay import (
    ANGLE_MAX_DEG,
    ANGLE_MIN_DEG,
    COUNT_UNITS,
    REPLAY_ENGINES,
    REPLAY_SCHEMA,
    RepEvent,
    ReplayPrediction,
    parse_replay_prediction,
)

SEQUENCE_SCHEMA = "sw-landmarks/v1"
SEQUENCE_SOURCES: tuple[str, ...] = ("repcount_a", "ec3d_synth", "penn_action")
SEQUENCE_LAYOUT = "blazepose33"
BLAZEPOSE33_COUNT = LAYOUT_SIZES[SEQUENCE_LAYOUT]
VISIBILITY_MIN = 0.0
VISIBILITY_MAX = 1.0
REP_BOUND_LEN = 2

LandmarkPoint = tuple[float, float, float, float]
RepBoundMs = tuple[int, int]

__all__ = [
    "ANGLE_MAX_DEG", "ANGLE_MIN_DEG", "BLAZEPOSE33_COUNT", "COUNT_UNITS",
    "LandmarkPoint", "LandmarkSequence", "REPLAY_ENGINES", "REPLAY_SCHEMA",
    "RepBoundMs", "RepEvent", "ReplayPrediction", "SEQUENCE_LAYOUT",
    "SEQUENCE_SCHEMA", "SEQUENCE_SOURCES", "SequenceFrame", "SequenceLabels",
    "SequenceOrigin", "parse_landmark_sequence", "parse_replay_prediction", "write_sequence",
]


@dataclass(frozen=True)
class SequenceFrame:
    """Một khung thời gian trong chuỗi landmark `sw-landmarks/v1`."""

    t_ms: int
    landmarks: tuple[LandmarkPoint, ...] | None

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict khung gồm `t_ms` và `landmarks`."""
        points = None if self.landmarks is None else [list(pt) for pt in self.landmarks]
        return {"t_ms": self.t_ms, "landmarks": points}


@dataclass(frozen=True)
class SequenceLabels:
    """Nhãn ground truth đi kèm chuỗi landmark."""

    rep_count: int | None
    rep_bounds_ms: tuple[RepBoundMs, ...] | None
    dataset_mistakes: tuple[str, ...]
    expected_codes: tuple[str, ...]

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict nhãn theo đúng thứ tự trường trong spec §2.11."""
        bounds = None if self.rep_bounds_ms is None else [list(pair) for pair in self.rep_bounds_ms]
        return {
            "rep_count": self.rep_count,
            "rep_bounds_ms": bounds,
            "dataset_mistakes": list(self.dataset_mistakes),
            "expected_codes": list(self.expected_codes),
        }


@dataclass(frozen=True)
class SequenceOrigin:
    """Nguồn gốc tạo chuỗi landmark (mẫu gốc, góc nhìn, seed nhiễu)."""

    dataset_sample_id: str
    yaw_deg: float | None
    pitch_deg: float | None
    noise_seed: int | None

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict nguồn gốc theo đúng thứ tự trường trong spec §2.11."""
        return {
            "dataset_sample_id": self.dataset_sample_id,
            "yaw_deg": self.yaw_deg,
            "pitch_deg": self.pitch_deg,
            "noise_seed": self.noise_seed,
        }


@dataclass(frozen=True)
class LandmarkSequence:
    """Chuỗi landmark chuẩn `sw-landmarks/v1` dùng cho replay ở app và worker."""

    schema: str
    sequence_id: str
    exercise_slug: str
    source: str
    fps: float
    width: int
    height: int
    layout: str
    model_id: str | None
    frames: tuple[SequenceFrame, ...]
    labels: SequenceLabels
    origin: SequenceOrigin

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 12 trường trong bảng C4 spec §2.11."""
        return {
            "schema": self.schema,
            "sequence_id": self.sequence_id,
            "exercise_slug": self.exercise_slug,
            "source": self.source,
            "fps": self.fps,
            "width": self.width,
            "height": self.height,
            "layout": self.layout,
            "model_id": self.model_id,
            "frames": [frame.to_json_dict() for frame in self.frames],
            "labels": self.labels.to_json_dict(),
            "origin": self.origin.to_json_dict(),
        }


def _parse_landmark(item: object, path: str) -> LandmarkPoint:
    coords = expect_list(item, path, length=BLAZEPOSE33_COLS)
    # MediaPipe có thể trả x, y nằm ngoài [0, 1] khi khớp ra ngoài khung ảnh, nên chỉ giới hạn visibility.
    x = expect_finite_number(coords[0], f"{path}[0]")
    y = expect_finite_number(coords[1], f"{path}[1]")
    z = expect_finite_number(coords[2], f"{path}[2]")
    vis = expect_number_in_range(
        coords[3], f"{path}[3]", min_value=VISIBILITY_MIN, max_value=VISIBILITY_MAX
    )
    return (x, y, z, vis)


def _parse_frame(item: object, path: str, prev_t_ms: int | None) -> SequenceFrame:
    raw = expect_object(item, path)
    t_ms_path = f"{path}.t_ms"
    t_ms = expect_int(require_key(raw, "t_ms", t_ms_path), t_ms_path, min_value=0)
    if prev_t_ms is not None and t_ms <= prev_t_ms:
        fail(t_ms_path, "phải tăng nghiêm ngặt so với khung trước")
    lm_path = f"{path}.landmarks"
    raw_landmarks = require_key(raw, "landmarks", lm_path)
    if raw_landmarks is None:
        return SequenceFrame(t_ms=t_ms, landmarks=None)
    items = expect_list(raw_landmarks, lm_path, length=BLAZEPOSE33_COUNT)
    landmarks = tuple(_parse_landmark(lm, f"{lm_path}[{idx}]") for idx, lm in enumerate(items))
    return SequenceFrame(t_ms=t_ms, landmarks=landmarks)


def _parse_frames(value: object) -> tuple[SequenceFrame, ...]:
    raw_frames = expect_list(value, "frames")
    if not raw_frames:
        fail("frames", "phải có ít nhất 1 phần tử")
    frames: list[SequenceFrame] = []
    prev_t_ms: int | None = None
    for idx, item in enumerate(raw_frames):
        frame = _parse_frame(item, f"frames[{idx}]", prev_t_ms)
        frames.append(frame)
        prev_t_ms = frame.t_ms
    return tuple(frames)


def _parse_rep_bound(item: object, path: str) -> RepBoundMs:
    pair = expect_list(item, path, length=REP_BOUND_LEN)
    start = expect_int(pair[0], f"{path}[0]", min_value=0)
    end = expect_int(pair[1], f"{path}[1]", min_value=0)
    if start >= end:
        fail(path, "phải thoả start < end")
    return (start, end)


def _parse_str_list(value: object, path: str) -> tuple[str, ...]:
    items = expect_list(value, path)
    return tuple(expect_str(item, f"{path}[{idx}]", allow_empty=True) for idx, item in enumerate(items))


def _parse_labels(value: object) -> SequenceLabels:
    raw = expect_object(value, "labels")
    rep_count = expect_optional_int(
        require_key(raw, "rep_count", "labels.rep_count"), "labels.rep_count", min_value=0
    )
    raw_bounds = require_key(raw, "rep_bounds_ms", "labels.rep_bounds_ms")
    rep_bounds: tuple[RepBoundMs, ...] | None = None
    if raw_bounds is not None:
        items = expect_list(raw_bounds, "labels.rep_bounds_ms")
        rep_bounds = tuple(_parse_rep_bound(item, f"labels.rep_bounds_ms[{i}]") for i, item in enumerate(items))
    mistakes = _parse_str_list(
        require_key(raw, "dataset_mistakes", "labels.dataset_mistakes"), "labels.dataset_mistakes"
    )
    codes = _parse_str_list(
        require_key(raw, "expected_codes", "labels.expected_codes"), "labels.expected_codes"
    )
    return SequenceLabels(rep_count, rep_bounds, mistakes, codes)


def _parse_origin(value: object) -> SequenceOrigin:
    raw = expect_object(value, "origin")
    sample_id = expect_str(
        require_key(raw, "dataset_sample_id", "origin.dataset_sample_id"),
        "origin.dataset_sample_id",
        allow_empty=True,
    )
    yaw_deg = expect_optional_finite_number(require_key(raw, "yaw_deg", "origin.yaw_deg"), "origin.yaw_deg")
    pitch_deg = expect_optional_finite_number(require_key(raw, "pitch_deg", "origin.pitch_deg"), "origin.pitch_deg")
    noise_seed = expect_optional_int(require_key(raw, "noise_seed", "origin.noise_seed"), "origin.noise_seed")
    return SequenceOrigin(sample_id, yaw_deg, pitch_deg, noise_seed)


def _parse_identity(raw: dict[str, object]) -> tuple[str, str, str, str]:
    schema = require_key(raw, "schema")
    if schema != SEQUENCE_SCHEMA:
        fail("schema", f'phải bằng "{SEQUENCE_SCHEMA}"')
    sequence_id = expect_str(require_key(raw, "sequence_id"), "sequence_id")
    exercise_slug = expect_str(require_key(raw, "exercise_slug"), "exercise_slug")
    source = expect_enum(require_key(raw, "source"), SEQUENCE_SOURCES, "source")
    return SEQUENCE_SCHEMA, sequence_id, exercise_slug, source


def _parse_video_meta(raw: dict[str, object]) -> tuple[float, int, int, str, str | None]:
    fps = expect_finite_number(require_key(raw, "fps"), "fps")
    if fps <= 0:
        fail("fps", "phải lớn hơn 0")
    width = expect_int(require_key(raw, "width"), "width", min_value=1)
    height = expect_int(require_key(raw, "height"), "height", min_value=1)
    layout = require_key(raw, "layout")
    if layout != SEQUENCE_LAYOUT:
        fail("layout", f'phải bằng "{SEQUENCE_LAYOUT}"')
    raw_model_id = require_key(raw, "model_id")
    model_id = None if raw_model_id is None else expect_str(raw_model_id, "model_id", allow_empty=True)
    return fps, width, height, SEQUENCE_LAYOUT, model_id


def parse_landmark_sequence(obj: object) -> LandmarkSequence:
    """Kiểm và chuyển JSON object thành `LandmarkSequence`; bỏ qua key lạ, ném `EvalContractError` khi sai."""
    raw = expect_object(obj, "")
    schema, sequence_id, exercise_slug, source = _parse_identity(raw)
    fps, width, height, layout, model_id = _parse_video_meta(raw)
    frames = _parse_frames(require_key(raw, "frames"))
    labels = _parse_labels(require_key(raw, "labels"))
    origin = _parse_origin(require_key(raw, "origin"))
    return LandmarkSequence(
        schema=schema,
        sequence_id=sequence_id,
        exercise_slug=exercise_slug,
        source=source,
        fps=fps,
        width=width,
        height=height,
        layout=layout,
        model_id=model_id,
        frames=frames,
        labels=labels,
        origin=origin,
    )


def write_sequence(path: Path, seq: LandmarkSequence) -> None:
    """Ghi một chuỗi landmark ra tệp JSON UTF-8 gọn một dòng, tạo thư mục cha nếu thiếu."""
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(
        seq.to_json_dict(),
        ensure_ascii=False,
        separators=(",", ":"),
        allow_nan=False,
    )
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(f"{payload}\n")

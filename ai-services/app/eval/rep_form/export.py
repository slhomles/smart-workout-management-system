"""Xuất video RepCount-A sang chuỗi landmark C4 `sw-landmarks/v1` bằng PoseRunner (spec §2.5)."""

from __future__ import annotations

import logging
import re
from collections.abc import Generator, Iterable
from contextlib import ExitStack
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.eval.pose_accuracy.runners import PoseRunner
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.joints import sw12_to_blazepose33
from app.eval.pose_data.sequences import (
    SEQUENCE_LAYOUT,
    SEQUENCE_SCHEMA,
    LandmarkPoint,
    LandmarkSequence,
    SequenceFrame,
    SequenceLabels,
    SequenceOrigin,
    parse_landmark_sequence,
    write_sequence,
)
from app.eval.rep_form.repcount import RepCountRecord
from app.video_worker.analyzer import frame_time_ms
from app.video_worker.video_io import VideoCodec

logger = logging.getLogger(__name__)

REPCOUNT_SOURCE = "repcount_a"
# Quy tắc tên tệp an toàn giống `replay_io.replay_file_name`: ký tự ngoài whitelist đổi thành `_`.
_UNSAFE_FILENAME_CHARS = re.compile(r"[^A-Za-z0-9._-]")


@dataclass(frozen=True)
class ExportDeps:
    """Phụ thuộc tiêm vào để xuất video sang C4 mà không nạp model cứng trong module."""

    codec: VideoCodec
    runner: PoseRunner


@dataclass(frozen=True)
class ExportSummary:
    """Thống kê số chuỗi đã ghi và số bản ghi bị bỏ qua khi xuất hàng loạt sang C4."""

    written: int
    skipped_no_rule: int
    skipped_missing_video: int


def sequence_file_name(sequence_id: str) -> str:
    """Tạo tên tệp JSON C4 an toàn `<safe_sequence_id>.json`."""
    safe_id = _UNSAFE_FILENAME_CHARS.sub("_", sequence_id)
    return f"{safe_id}.json"


def _joints_to_landmarks(
    joints: np.ndarray | None,
    width: int,
    height: int,
) -> tuple[LandmarkPoint, ...] | None:
    if joints is None:
        return None
    bp33 = sw12_to_blazepose33(joints, width, height)
    return tuple(
        (float(row[0]), float(row[1]), float(row[2]), float(row[3])) for row in bp33
    )


def _extract_sequence_frames(
    video_path: Path,
    video_id: str,
    deps: ExportDeps,
) -> tuple[float, int, int, tuple[SequenceFrame, ...]]:
    source = deps.codec.open_source(video_path)
    deps.runner.start_video(video_id)
    frames: list[SequenceFrame] = []
    with ExitStack() as cleanup:
        raw_frames = source.frames()
        if isinstance(raw_frames, Generator):
            # Đảm bảo giải phóng VideoCapture kể cả khi runner ném lỗi giữa chừng.
            cleanup.callback(raw_frames.close)
        for frame_idx, frame_bgr in enumerate(raw_frames):
            t_ms = frame_time_ms(frame_idx, source.fps)
            # Đảo BGR -> RGB bằng numpy để không phải import `cv2` ở cấp module (D12).
            frame_rgb = np.ascontiguousarray(frame_bgr[..., ::-1])
            output = deps.runner.predict(frame_rgb, t_ms)
            landmarks = _joints_to_landmarks(output.joints, source.width, source.height)
            frames.append(SequenceFrame(t_ms=t_ms, landmarks=landmarks))
    return float(source.fps), int(source.width), int(source.height), tuple(frames)


def export_video(
    video_path: Path,
    record: RepCountRecord,
    deps: ExportDeps,
) -> LandmarkSequence:
    """Chạy `deps.runner` trên từng khung của `video_path` và trả chuỗi landmark C4 hợp lệ."""
    if record.exercise_slug is None:
        raise EvalConfigError(
            f"bản ghi {record.video_id!r} không có exercise_slug tương ứng để xuất C4"
        )
    fps, width, height, frames = _extract_sequence_frames(video_path, record.video_id, deps)
    rep_bounds_ms = tuple(
        (frame_time_ms(start, fps), frame_time_ms(end, fps)) for start, end in record.cycles
    )
    seq = LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=record.video_id,
        exercise_slug=record.exercise_slug,
        source=REPCOUNT_SOURCE,
        fps=fps,
        width=width,
        height=height,
        layout=SEQUENCE_LAYOUT,
        model_id=deps.runner.model_id,
        frames=frames,
        labels=SequenceLabels(
            rep_count=record.count,
            rep_bounds_ms=rep_bounds_ms,
            dataset_mistakes=(),
            expected_codes=(),
        ),
        origin=SequenceOrigin(
            dataset_sample_id=record.video_id,
            yaw_deg=None,
            pitch_deg=None,
            noise_seed=None,
        ),
    )
    return parse_landmark_sequence(seq.to_json_dict())


def export_records(
    records: Iterable[RepCountRecord],
    videos_root: Path,
    out_dir: Path,
    deps: ExportDeps,
) -> ExportSummary:
    """Xuất lần lượt các bản ghi RepCount-A theo `video_id` sang tệp C4 trong `out_dir`."""
    written = 0
    skipped_no_rule = 0
    skipped_missing_video = 0
    for record in sorted(records, key=lambda item: item.video_id):
        if record.exercise_slug is None:
            skipped_no_rule += 1
            logger.info("Bỏ qua bản ghi chưa có luật tư thế: video_id=%s", record.video_id)
            continue
        video_path = videos_root / record.video_path
        if not video_path.is_file():
            skipped_missing_video += 1
            logger.info("Bỏ qua video không tồn tại: video_id=%s", record.video_id)
            continue
        seq = export_video(video_path, record, deps)
        write_sequence(out_dir / sequence_file_name(record.video_id), seq)
        written += 1
    return ExportSummary(
        written=written,
        skipped_no_rule=skipped_no_rule,
        skipped_missing_video=skipped_missing_video,
    )

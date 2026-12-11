"""Các lệnh CLI sinh dữ liệu cho `python -m app.eval.rep_form` (spec §2.7, D8, D19)."""

from __future__ import annotations

import argparse
import hashlib
import logging
import statistics
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.eval.pose_accuracy.report import write_json_deterministic
from app.eval.pose_accuracy.runners import BLAZEPOSE_VARIANTS, BlazePoseRunner
from app.eval.pose_data.errors import EvalConfigError, EvalDependencyError
from app.eval.pose_data.paths import dataset_dirs, resolve_data_dir
from app.eval.pose_data.sequences import write_sequence
from app.eval.rep_form.ec3d_synth import SynthConfig, load_noise_profile, synth_sequences
from app.eval.rep_form.engine_py import (
    ENGINE_NAME,
    ENGINE_VERSION_RAW,
    ENGINE_VERSION_STABILIZED,
    WARMUP_FRAMES,
    PyEngineConfig,
    VideoEngineDeps,
    VideoRunResult,
    run_on_sequence,
    run_on_video,
)
from app.eval.rep_form.export import ExportDeps, export_records, sequence_file_name
from app.eval.rep_form.mistakes_map import load_mistakes_map
from app.eval.rep_form.repcount import load_records_jsonl, load_repcount_csv, write_records_jsonl
from app.eval.rep_form.replay_io import load_sequence_dir, replay_file_name, write_replay
from app.eval.standards.cli_io import load_rules_with_bytes, read_sequences_jsonl
from app.video_worker.pose_model import PoseEstimator, load_yolo_pose
from app.video_worker.rules import POSE_RULES_PATH
from app.video_worker.video_io import OpenCvCodec

logger = logging.getLogger(__name__)

# Trùng `cli.EXIT_OK`; không import từ `cli` để tránh vòng import.
_EXIT_OK = 0

REPCOUNT_DATASET = "repcount_a"
REPCOUNT_ANNOTATION_DIR = "annotation"
REPCOUNT_SPLITS: tuple[str, ...] = ("train", "valid", "test")
DEFAULT_REPCOUNT_SPLIT = "test"
DEFAULT_REPCOUNT_CLASSES = "squat,push_up,pull_up,bench_pressing"
DEFAULT_BLAZEPOSE_VARIANT = "full"
BLAZEPOSE_VIDEO_MODE = "video"
DEFAULT_SYNTH_SEED = 0
DEFAULT_SYNTH_SPLIT = "test"
VIDEO_SUFFIXES: tuple[str, ...] = (".mp4", ".mov", ".avi", ".mkv", ".webm")
SPEED_FILE_NAME = "_speed.json"

_CommandHandler = Callable[[argparse.Namespace], int]


def _add_repcount_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    conv = sub.add_parser("convert-repcount", help="Đổi CSV nhãn RepCount-A sang JSONL chuẩn hoá ngoài repo.")
    conv.add_argument("--raw", required=True, help="Thư mục gốc RepCount-A (chứa `annotation/<split>.csv`).")
    conv.add_argument("--split", choices=REPCOUNT_SPLITS, default=DEFAULT_REPCOUNT_SPLIT, help="Tập chia (mặc định: test).")
    conv.add_argument("--classes", default=DEFAULT_REPCOUNT_CLASSES, help="Danh sách lớp RepCount-A cách nhau bằng dấu phẩy.")
    conv.add_argument("--data-dir", default=None, help="Thư mục dữ liệu ngoài repo (hoặc `AI_EVAL_PUBLIC_DATA_DIR`).")

    exp = sub.add_parser("export-landmarks", help="Xuất video RepCount-A sang chuỗi landmark C4 bằng BlazePose.")
    exp.add_argument("--task", required=True, help="Đường dẫn tệp trọng số `.task` của BlazePose.")
    exp.add_argument("--videos", required=True, help="Thư mục gốc RepCount-A; `video_path` tương đối (`video/<split>/<name>`).")
    exp.add_argument("--labels", required=True, help="Tệp JSONL bản ghi RepCount-A từ `convert-repcount`.")
    exp.add_argument("--out", required=True, help="Thư mục ghi các tệp chuỗi landmark C4.")
    exp.add_argument("--variant", choices=BLAZEPOSE_VARIANTS, default=DEFAULT_BLAZEPOSE_VARIANT, help="Biến thể BlazePose.")


def _add_synth_and_run_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    synth = sub.add_parser("synth-ec3d", help="Sinh chuỗi landmark C4 2D có nhiễu từ JSONL 3D EC3D và C7.")
    synth.add_argument("--ec3d", required=True, help="Tệp JSONL `Sequence3D` sinh từ `standards convert-ec3d`.")
    synth.add_argument("--metrics", required=True, help="Tệp C7 `metrics.json` của BlazePose Full.")
    synth.add_argument("--seed", type=int, default=DEFAULT_SYNTH_SEED, help="Hạt giống ngẫu nhiên cố định (mặc định: 0).")
    synth.add_argument("--split", default=DEFAULT_SYNTH_SPLIT, help="Tập chia EC3D cần lọc (mặc định: test).")
    synth.add_argument("--out", required=True, help="Thư mục ghi các tệp chuỗi landmark C4.")

    run_py = sub.add_parser("run-py", help="Chạy engine Python của worker trên thư mục video hoặc chuỗi C4, ghi C5.")
    source = run_py.add_mutually_exclusive_group(required=True)
    source.add_argument("--videos", default=None, help="Thư mục chứa video đầu vào (không duyệt đệ quy).")
    source.add_argument("--sequences", default=None, help="Thư mục chứa các tệp chuỗi landmark C4.")
    run_py.add_argument("--weights", default=None, help="Tệp trọng số YOLOv8-Pose `.pt` (bắt buộc khi dùng `--videos`).")
    run_py.add_argument("--exercise", default=None, help="Slug bài tập trong luật tư thế (bắt buộc khi dùng `--videos`).")
    run_py.add_argument("--rules", default=None, help="Tệp `pose-rules.json` tuỳ chọn (mặc định dùng luật hiện hành).")
    run_py.add_argument("--out", required=True, help="Thư mục ghi các tệp kết quả replay C5.")


def add_data_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    """Đăng ký 4 lệnh con sinh dữ liệu vào parser CLI `app.eval.rep_form` theo thứ tự spec §2.7."""
    _add_repcount_parsers(sub)
    _add_synth_and_run_parsers(sub)


def _parse_classes(raw: str) -> tuple[str, ...]:
    classes = tuple(part.strip() for part in raw.split(",") if part.strip())
    if not classes:
        raise EvalConfigError("tham số --classes phải chứa ít nhất một lớp hợp lệ")
    return classes


def _cmd_convert_repcount(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    classes = _parse_classes(args.classes)
    csv_path = Path(args.raw) / REPCOUNT_ANNOTATION_DIR / f"{args.split}.csv"
    records = load_repcount_csv(csv_path, classes)
    out_path = dataset_dirs(data_dir, REPCOUNT_DATASET).gt / f"{args.split}.jsonl"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    write_records_jsonl(out_path, records)
    mismatch_count = sum(1 for rec in records if rec.count_mismatch)
    sys.stdout.write(f"convert-repcount\t{len(records)}\t{mismatch_count}\t{out_path}\n")
    return _EXIT_OK


def _cmd_export_landmarks(args: argparse.Namespace) -> int:
    records = load_records_jsonl(Path(args.labels))
    videos_root = Path(args.videos)
    if not videos_root.is_dir():
        raise EvalConfigError("thư mục --videos không tồn tại hoặc không phải thư mục")
    runner = BlazePoseRunner(Path(args.task), args.variant, BLAZEPOSE_VIDEO_MODE)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    summary = export_records(records, videos_root, out_dir, ExportDeps(codec=OpenCvCodec(), runner=runner))
    sys.stdout.write(
        f"export-landmarks\t{summary.written}\t{summary.skipped_no_rule}\t"
        f"{summary.skipped_missing_video}\t{out_dir}\n"
    )
    return _EXIT_OK


def _cmd_synth_ec3d(args: argparse.Namespace) -> int:
    profile = load_noise_profile(Path(args.metrics))
    seqs3d = read_sequences_jsonl(Path(args.ec3d))
    cfg = SynthConfig(seed=args.seed, split=args.split)
    sequences = synth_sequences(seqs3d, profile, cfg, load_mistakes_map())
    if not sequences:
        raise EvalConfigError(f"không có chuỗi EC3D nào thuộc split {args.split!r}")
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    for seq in sequences:
        write_sequence(out_dir / sequence_file_name(seq.sequence_id), seq)
    sys.stdout.write(f"synth-ec3d\t{len(sequences)}\t{out_dir}\n")
    return _EXIT_OK


def _validate_run_py_args(args: argparse.Namespace) -> None:
    if args.videos is not None:
        if not args.weights or not args.exercise:
            raise EvalConfigError("chế độ --videos bắt buộc phải truyền cả --weights và --exercise")
        return
    if args.weights is not None or args.exercise is not None:
        raise EvalConfigError("chế độ --sequences không nhận --weights hoặc --exercise")


def _load_py_config(raw_rules: str | None) -> PyEngineConfig:
    rules_path = POSE_RULES_PATH if raw_rules is None else Path(raw_rules)
    rules, rules_bytes = load_rules_with_bytes(rules_path)
    return PyEngineConfig(
        rules=rules,
        rules_sha256=hashlib.sha256(rules_bytes).hexdigest(),
        use_stabilizer=get_settings().AI_POSE_STABILIZE,
    )


def _list_video_files(videos_dir: Path) -> list[Path]:
    if not videos_dir.is_dir():
        raise EvalConfigError("thư mục --videos không tồn tại hoặc không phải thư mục")
    files = sorted(
        (p for p in videos_dir.iterdir() if p.is_file() and p.suffix.lower() in VIDEO_SUFFIXES),
        key=lambda p: p.name,
    )
    if not files:
        raise EvalConfigError("thư mục --videos không chứa tệp video hợp lệ nào")
    seen_stems: set[str] = set()
    for entry in files:
        if entry.stem in seen_stems:
            raise EvalConfigError(f"trùng tên gốc video trong --videos: {entry.stem!r}")
        seen_stems.add(entry.stem)
    return files


def _load_video_estimator(weights_path: Path) -> PoseEstimator:
    if not weights_path.is_file():
        raise EvalConfigError(f"không tìm thấy tệp trọng số: {weights_path.name}")
    try:
        return load_yolo_pose(str(weights_path))
    except ImportError as exc:
        raise EvalDependencyError("thiếu thư viện để chạy YOLOv8-Pose; cài requirements-ml.txt") from exc


def _build_speed_payload(weights_name: str, config: PyEngineConfig, results: list[VideoRunResult]) -> dict[str, Any]:
    valid_speeds = [item.sec_per_video_min for item in results if item.sec_per_video_min is not None]
    engine_version = ENGINE_VERSION_STABILIZED if config.use_stabilizer else ENGINE_VERSION_RAW
    videos = [
        {
            "sequence_id": item.prediction.sequence_id,
            "frame_count": item.frame_count,
            "sec_per_video_min": item.sec_per_video_min,
        }
        for item in results
    ]
    return {
        "weights": weights_name,
        "engine_version": engine_version,
        "warmup_frames": WARMUP_FRAMES,
        "videos": videos,
        "sec_per_video_min_mean": statistics.mean(valid_speeds) if valid_speeds else None,
        "sec_per_video_min_median": statistics.median(valid_speeds) if valid_speeds else None,
    }


def _run_py_sequences(seq_dir: Path, out_dir: Path, config: PyEngineConfig) -> int:
    sequences = load_sequence_dir(seq_dir)
    if not sequences:
        raise EvalConfigError("thư mục --sequences không chứa chuỗi C4 nào")
    out_dir.mkdir(parents=True, exist_ok=True)
    for seq_id in sorted(sequences):
        pred = run_on_sequence(sequences[seq_id], config)
        write_replay(out_dir / replay_file_name(seq_id, ENGINE_NAME), pred)
    sys.stdout.write(f"run-py\t{len(sequences)}\t{out_dir}\n")
    return _EXIT_OK


def _run_py_videos(args: argparse.Namespace, out_dir: Path, config: PyEngineConfig) -> int:
    exercise_slug = str(args.exercise)
    if exercise_slug not in config.rules.exercises:
        raise EvalConfigError(f"không có luật tư thế cho bài tập: {exercise_slug!r}")
    video_files = _list_video_files(Path(args.videos))
    weights_path = Path(args.weights)
    estimator = _load_video_estimator(weights_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    deps = VideoEngineDeps(codec=OpenCvCodec(), estimator=estimator)
    results: list[VideoRunResult] = []
    for video_path in video_files:
        logger.info("run-py video: %s", video_path.name)
        result = run_on_video(video_path, exercise_slug, config, deps)
        write_replay(out_dir / replay_file_name(result.prediction.sequence_id, ENGINE_NAME), result.prediction)
        results.append(result)
    speed_path = write_json_deterministic(
        out_dir / SPEED_FILE_NAME,
        _build_speed_payload(weights_path.name, config, results),
    )
    sys.stdout.write(f"run-py\t{len(results)}\t{out_dir}\n")
    sys.stdout.write(f"wrote\t{speed_path}\n")
    return _EXIT_OK


def _cmd_run_py(args: argparse.Namespace) -> int:
    _validate_run_py_args(args)
    config = _load_py_config(args.rules)
    out_dir = Path(args.out)
    if args.videos is not None:
        return _run_py_videos(args, out_dir, config)
    return _run_py_sequences(Path(args.sequences), out_dir, config)


DATA_COMMANDS: dict[str, _CommandHandler] = {
    "convert-repcount": _cmd_convert_repcount,
    "export-landmarks": _cmd_export_landmarks,
    "synth-ec3d": _cmd_synth_ec3d,
    "run-py": _cmd_run_py,
}

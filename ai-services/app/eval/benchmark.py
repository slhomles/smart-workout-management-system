"""Chạy benchmark AI thật (YOLOv8-Pose + OpenCV + ffmpeg + YOLOv8-cls) trên video/ảnh thật và nhiều mức nhiễu.

So sánh trực tiếp trên CÙNG một chuỗi frame đầu ra YOLOv8 giữa:
- BEFORE (`raw`): chọn box lớn nhất mỗi frame, không lọc góc, không debounce lỗi.
- AFTER (`stabilized`): `SubjectTracker` + `PoseStabilizer` + chuyển mã H.264 (`yuv420p` + `faststart`).
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from time import perf_counter
from typing import Any

import numpy as np

from app.core.config import get_settings
from app.eval.fetch_samples import DEFAULT_DATASETS_DIR
from app.eval.noise import IMAGE_NOISE_PRESETS, VIDEO_NOISE_PRESETS, corrupt_image_bytes, corrupt_video
from app.eval.report import BenchmarkReport, EquipmentEvalRow, ModeMetrics, VideoEvalRow, render_markdown, to_json_dict
from app.video_worker.analyzer import AnalysisSummary, PoseAnalyzer
from app.video_worker.pose_model import DEFAULT_WEIGHTS, POSE_WEIGHTS_DIR
from app.video_worker.rules import ExerciseRule, PoseRules, load_pose_rules
from app.video_worker.stabilizer import PoseStabilizer
from app.video_worker.tracker import SubjectTracker
from app.video_worker.video_io import OpenCvCodec

logger = logging.getLogger(__name__)
VIOLATION_CODE_RE = re.compile(r"\b[A-Z][A-Z0-9_]{3,}\b")


def probe_video_codec(path: Path) -> tuple[str | None, str | None]:
    """Đọc `(codec_name, pix_fmt)` của luồng video bằng `ffprobe` để xác minh chuẩn H.264 phát web/mobile."""
    if not path.is_file() or not shutil.which("ffprobe"):
        return None, None
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=codec_name,pix_fmt", "-of", "json", str(path),
        ],
        capture_output=True, text=True, timeout=15, check=False,
    )
    if proc.returncode != 0:
        return None, None
    streams = json.loads(proc.stdout or "{}").get("streams", [])
    if not streams:
        return None, None
    return streams[0].get("codec_name"), streams[0].get("pix_fmt")


def verify_h264_output(sample_video: Path, tmp_dir: Path) -> bool:
    """Ghi thử tối đa 30 frame bằng `OpenCvCodec(transcode_h264=True)` và kiểm tra đầu ra đúng H.264 yuv420p."""
    codec = OpenCvCodec(transcode_h264=True)
    source = codec.open_source(sample_video)
    out_path = tmp_dir / "h264_check.mp4"
    sink = codec.open_sink(out_path, source.fps, (source.width, source.height))
    try:
        for idx, frame in enumerate(source.frames()):
            sink.write(frame)
            if idx >= 29:
                break
    finally:
        sink.close()
    codec_name, pix_fmt = probe_video_codec(out_path)
    return codec_name == "h264" and pix_fmt == "yuv420p"


def _largest_index(boxes: np.ndarray) -> int:
    areas = np.maximum(boxes[:, 2], 0.0) * np.maximum(boxes[:, 3], 0.0)
    return int(np.argmax(areas))


def _resolve_pose_weights() -> str:
    local = get_settings().MODELS_DIR / POSE_WEIGHTS_DIR / DEFAULT_WEIGHTS
    return str(local) if local.is_file() else DEFAULT_WEIGHTS


def _extract_detections(
    yolo_model: Any,
    video_path: Path,
    max_frames: int = 0,
) -> tuple[float, list[tuple[np.ndarray, np.ndarray | None]], float]:
    """Chạy YOLOv8-Pose đúng 1 lượt trên video, trả `(fps, [(people_kp, boxes_xywh), ...], ms_per_frame)`."""
    codec = OpenCvCodec(transcode_h264=False)
    source = codec.open_source(video_path)
    detections: list[tuple[np.ndarray, np.ndarray | None]] = []
    started = perf_counter()
    for idx, frame in enumerate(source.frames()):
        if max_frames > 0 and idx >= max_frames:
            break
        res = yolo_model.predict(frame, verbose=False)[0]
        if res.keypoints is None:
            detections.append((np.zeros((0, 17, 3), dtype=float), None))
            continue
        people = np.asarray(res.keypoints.data.cpu().numpy(), dtype=float)
        boxes = None
        if res.boxes is not None and getattr(res.boxes, "xywh", None) is not None:
            boxes = np.asarray(res.boxes.xywh.cpu().numpy(), dtype=float)
        detections.append((people, boxes))
    elapsed_ms = (perf_counter() - started) * 1000.0
    ms_per_frame = elapsed_ms / max(1, len(detections))
    return source.fps, detections, round(ms_per_frame, 2)


def _summary_to_metrics(summary: AnalysisSummary, total_frames: int) -> ModeMetrics:
    codes = tuple(sorted(set(VIOLATION_CODE_RE.findall(summary.feedback_summary))))
    return ModeMetrics(
        reps=len(summary.rep_events),
        full_rom_reps=sum(1 for rep in summary.rep_events if rep.is_full_rom),
        measured_frames=summary.measured_frames,
        total_frames=total_frames,
        correct_form_pct=summary.correct_form_pct,
        overall_score=summary.overall_score,
        violations=codes,
    )


def _select_pose(people: np.ndarray, boxes: np.ndarray | None, tracker: SubjectTracker | None) -> np.ndarray | None:
    if people.shape[0] == 0:
        if tracker is not None:
            tracker.note_empty()
        return None
    valid_boxes = boxes is not None and boxes.ndim == 2 and boxes.shape[0] == people.shape[0] and boxes.shape[1] >= 4
    if not valid_boxes or boxes is None:
        return people[0]
    idx = tracker.select(boxes) if tracker is not None else _largest_index(boxes)
    return people[idx]


def evaluate_detections(
    rule: ExerciseRule,
    min_vis: float,
    fps: float,
    detections: list[tuple[np.ndarray, np.ndarray | None]],
) -> tuple[ModeMetrics, ModeMetrics]:
    """Chạy song song chế độ thô (raw) và chế độ ổn định (tracker + stabilizer) trên cùng dữ liệu YOLOv8."""
    raw_analyzer = PoseAnalyzer(rule, min_vis, fps, stabilizer=None)
    stab_analyzer = PoseAnalyzer(rule, min_vis, fps, stabilizer=PoseStabilizer(fps))
    tracker = SubjectTracker()
    for people, boxes in detections:
        raw_analyzer.add_frame(_select_pose(people, boxes, tracker=None))
        stab_analyzer.add_frame(_select_pose(people, boxes, tracker=tracker))
    total = len(detections)
    return _summary_to_metrics(raw_analyzer.finish(), total), _summary_to_metrics(stab_analyzer.finish(), total)


def _run_pose_entries(
    pose_dir: Path,
    entries: list[dict[str, Any]],
    presets: tuple[str, ...],
    max_frames: int,
) -> tuple[str, bool | None, tuple[VideoEvalRow, ...]]:
    from ultralytics import YOLO

    weights = _resolve_pose_weights()
    model = YOLO(weights)
    rules: PoseRules = load_pose_rules()
    rows: list[VideoEvalRow] = []
    h264_ok: bool | None = None

    with tempfile.TemporaryDirectory(prefix="ai_eval_") as tmp_name:
        tmp = Path(tmp_name)
        for entry in entries:
            video_path = pose_dir / entry["file"]
            slug = entry["exercise_slug"]
            if not video_path.is_file() or slug not in rules.exercises:
                continue
            if h264_ok is None:
                h264_ok = verify_h264_output(video_path, tmp)
            rule = rules.exercises[slug]
            for condition in ("clean", *presets):
                target = video_path if condition == "clean" else corrupt_video(
                    video_path, tmp / f"{entry['id']}_{condition}.mp4", condition
                )
                fps, detections, ms_f = _extract_detections(model, target, max_frames=max_frames)
                raw_m, stab_m = evaluate_detections(rule, rules.min_visibility, fps, detections)
                rows.append(
                    VideoEvalRow(
                        sample_id=entry["id"], exercise_slug=slug, condition=condition, fps=round(fps, 2),
                        expected_reps=entry.get("expected_reps"), raw=raw_m, stabilized=stab_m, ms_per_frame=ms_f,
                    )
                )
    return weights, h264_ok, tuple(rows)


def _run_equipment_entries(
    equip_dir: Path,
    entries: list[dict[str, Any]],
    presets: tuple[str, ...],
) -> tuple[str | None, tuple[EquipmentEvalRow, ...]]:
    from app.equipment.service import classify_image

    rows: list[EquipmentEvalRow] = []
    model_id: str | None = None
    for entry in entries:
        img_path = equip_dir / entry["file"]
        if not img_path.is_file():
            continue
        raw_bytes = img_path.read_bytes()
        expected = entry["expected_label"]
        for condition in ("clean", *presets):
            payload = raw_bytes if condition == "clean" else corrupt_image_bytes(raw_bytes, condition)
            res = classify_image(payload)
            model_id = f"{res.model_name}@{res.model_version}"
            top1 = res.predictions[0] if res.predictions else None
            top3_labels = {p.label for p in res.predictions[:3]}
            rows.append(
                EquipmentEvalRow(
                    sample_id=entry["id"], expected_label=expected, condition=condition,
                    top1_label=None if top1 is None else top1.label,
                    top1_conf=0.0 if top1 is None else round(top1.confidence, 4),
                    top3_hit=expected in top3_labels, latency_ms=res.latency_ms or 0,
                )
            )
    return model_id, tuple(rows)


def _load_manifest(path: Path, key: str) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    return list(json.loads(path.read_text(encoding="utf-8")).get(key, []))


def run_benchmark(
    datasets_dir: Path,
    video_presets: tuple[str, ...] = VIDEO_NOISE_PRESETS,
    image_presets: tuple[str, ...] = IMAGE_NOISE_PRESETS,
    max_frames: int = 0,
) -> BenchmarkReport:
    """Chạy toàn bộ benchmark pose video và equipment image từ `datasets_dir`."""
    pose_dir = datasets_dir / "pose-references"
    equip_dir = datasets_dir / "gym-equipment"
    video_entries = _load_manifest(pose_dir / "manifest.json", "videos")
    image_entries = _load_manifest(equip_dir / "manifest.json", "images")

    pose_weights, h264_ok, video_rows = (
        _run_pose_entries(pose_dir, video_entries, video_presets, max_frames)
        if video_entries else (_resolve_pose_weights(), None, ())
    )
    equip_model, equip_rows = (
        _run_equipment_entries(equip_dir, image_entries, image_presets)
        if image_entries else (None, ())
    )
    return BenchmarkReport(
        pose_weights=pose_weights, equipment_model=equip_model, h264_verified=h264_ok,
        videos=video_rows, equipment=equip_rows,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Chạy AI benchmark trên video/ảnh thật và nhiều mức nhiễu.")
    parser.add_argument("--datasets-dir", type=Path, default=DEFAULT_DATASETS_DIR)
    parser.add_argument("--presets", type=str, default=",".join(VIDEO_NOISE_PRESETS))
    parser.add_argument("--max-frames", type=int, default=0, help="Giới hạn số frame/clip (0 = toàn bộ)")
    parser.add_argument("--out-md", type=Path, default=None)
    parser.add_argument("--out-json", type=Path, default=None)
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    presets = tuple(p.strip() for p in args.presets.split(",") if p.strip())
    report = run_benchmark(args.datasets_dir, video_presets=presets, max_frames=args.max_frames)
    md = render_markdown(report)
    print(md)
    if args.out_md is not None:
        args.out_md.parent.mkdir(parents=True, exist_ok=True)
        args.out_md.write_text(md, encoding="utf-8")
    if args.out_json is not None:
        args.out_json.parent.mkdir(parents=True, exist_ok=True)
        args.out_json.write_text(json.dumps(to_json_dict(report), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

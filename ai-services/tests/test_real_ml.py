"""Test tích hợp AI thật với YOLOv8, OpenCV, ffmpeg và dataset video/ảnh thật (đánh dấu `@pytest.mark.real_ml`).

Trong CI nhẹ (không cài `torch`/`ultralytics`/`cv2`) hoặc khi chưa chạy `python -m app.eval.fetch_samples`,
các test này tự động `skip` sạch sẽ để không làm đỏ CI.
Chạy đầy đủ trong môi trường ML:
    python -m app.eval.fetch_samples --out-dir ../datasets
    pytest -m real_ml -v
"""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

import numpy as np
import pytest

from app.eval.benchmark import probe_video_codec
from app.eval.fetch_samples import DEFAULT_DATASETS_DIR
from app.eval.noise import IMAGE_NOISE_PRESETS, corrupt_image_bytes, corrupt_video
from app.video_worker.analyzer import PoseAnalyzer
from app.video_worker.pose_model import load_pose_estimator
from app.video_worker.rules import load_pose_rules
from app.video_worker.stabilizer import PoseStabilizer
from app.video_worker.video_io import OpenCvCodec

pytestmark = pytest.mark.real_ml


def _datasets_dir() -> Path:
    env_dir = os.environ.get("AI_EVAL_DATASETS_DIR")
    return Path(env_dir) if env_dir else DEFAULT_DATASETS_DIR


def _require_cv2_and_ffmpeg() -> None:
    pytest.importorskip("cv2", reason="requires OpenCV (requirements-ml.txt)")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        pytest.skip("requires ffmpeg and ffprobe on PATH")


def _require_ultralytics() -> None:
    pytest.importorskip("ultralytics", reason="requires ultralytics + torch (requirements-ml.txt)")


@pytest.mark.real_ml
def test_opencv_codec_produces_browser_compatible_h264_mp4(tmp_path: Path) -> None:
    """Xác minh đầu ra `OpenCvCodec` thật được chuyển sang H.264 `yuv420p` để Web/iOS/Android phát được."""
    _require_cv2_and_ffmpeg()
    codec = OpenCvCodec(transcode_h264=True)
    out_path = tmp_path / "rendered.mp4"

    sink = codec.open_sink(out_path, fps=25.0, size=(320, 240))
    for i in range(25):
        frame = np.full((240, 320, 3), (i * 8) % 255, dtype=np.uint8)
        codec.draw(frame, [], rep_count=i // 10)
        sink.write(frame)
    sink.close()

    codec_name, pix_fmt = probe_video_codec(out_path)
    assert codec_name == "h264"
    assert pix_fmt == "yuv420p"

    source = codec.open_source(out_path)
    decoded = list(source.frames())
    assert len(decoded) == 25
    assert source.fps == pytest.approx(25.0, abs=0.5)


@pytest.mark.real_ml
def test_real_yolo_pose_on_real_videos_clean_and_noisy(tmp_path: Path) -> None:
    """Chạy YOLOv8n-Pose + SubjectTracker + PoseStabilizer thật trên video mẫu sạch và bản bị nhiễu nặng."""
    _require_cv2_and_ffmpeg()
    _require_ultralytics()

    pose_dir = _datasets_dir() / "pose-references"
    manifest_path = pose_dir / "manifest.json"
    if not manifest_path.is_file():
        pytest.skip(f"no real pose dataset at {manifest_path}; run `python -m app.eval.fetch_samples`")
    entries = json.loads(manifest_path.read_text(encoding="utf-8")).get("videos", [])
    if not entries:
        pytest.skip("pose-references/manifest.json has no video entries")

    rules = load_pose_rules()
    estimator = load_pose_estimator()
    codec = OpenCvCodec(transcode_h264=True)

    checked = 0
    for entry in entries:
        video_path = pose_dir / entry["file"]
        slug = entry["exercise_slug"]
        if not video_path.is_file() or slug not in rules.exercises:
            continue
        rule = rules.exercises[slug]

        # 1. Video sạch + render H.264 thật.
        reset_fn = getattr(estimator, "reset", None)
        if callable(reset_fn):
            reset_fn()
        src = codec.open_source(video_path)
        out_mp4 = tmp_path / f"{entry['id']}_out.mp4"
        sink = codec.open_sink(out_mp4, src.fps, (src.width, src.height))
        analyzer = PoseAnalyzer(rule, rules.min_visibility, src.fps, stabilizer=PoseStabilizer(src.fps))
        total_frames = 0
        try:
            for frame in src.frames():
                mark = analyzer.add_frame(estimator.predict(frame))
                sink.write(codec.draw(frame, mark.segments, mark.rep_count))
                total_frames += 1
        finally:
            sink.close()
        summary = analyzer.finish()
        assert total_frames > 0
        assert summary.measured_frames > 0, f"no person detected in {entry['id']}"
        assert probe_video_codec(out_mp4) == ("h264", "yuv420p")

        # 2. Bản nhiễu kết hợp (thiếu sáng + rung tay + che khuất).
        noisy_path = corrupt_video(video_path, tmp_path / f"{entry['id']}_noisy.mp4", "combined_gym")
        if callable(reset_fn):
            reset_fn()
        noisy_src = codec.open_source(noisy_path)
        noisy_analyzer = PoseAnalyzer(rule, rules.min_visibility, noisy_src.fps, stabilizer=PoseStabilizer(noisy_src.fps))
        for frame in noisy_src.frames():
            noisy_analyzer.add_frame(estimator.predict(frame))
        noisy_summary = noisy_analyzer.finish()
        assert noisy_summary.measured_frames > 0, f"lost person completely under combined_gym noise in {entry['id']}"
        checked += 1

    assert checked > 0


@pytest.mark.real_ml
def test_real_equipment_classifier_on_real_images_clean_and_noisy() -> None:
    """Chạy YOLOv8-cls thật trên ảnh thiết bị gym sạch và ảnh bị thiếu sáng/mờ/xoay-nén."""
    _require_ultralytics()
    from app.equipment.service import classify_image

    equip_dir = _datasets_dir() / "gym-equipment"
    manifest_path = equip_dir / "manifest.json"
    if not manifest_path.is_file():
        pytest.skip(f"no real equipment dataset at {manifest_path}; run `python -m app.eval.fetch_samples`")
    entries = json.loads(manifest_path.read_text(encoding="utf-8")).get("images", [])
    if not entries:
        pytest.skip("gym-equipment/manifest.json has no image entries")

    checked = 0
    for entry in entries:
        img_path = equip_dir / entry["file"]
        if not img_path.is_file():
            continue
        raw = img_path.read_bytes()
        for condition in ("clean", *IMAGE_NOISE_PRESETS):
            payload = raw if condition == "clean" else corrupt_image_bytes(raw, condition)
            result = classify_image(payload)
            assert result.model_name
            assert result.latency_ms is not None and result.latency_ms >= 0
            for pred in result.predictions:
                assert 0.0 <= pred.confidence <= 1.0
        checked += 1

    assert checked > 0

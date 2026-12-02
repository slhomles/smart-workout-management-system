"""Unit test nhẹ cho package `app.eval` (không cần `cv2`/`ultralytics`/`torch`, chạy trực tiếp trong CI)."""

from __future__ import annotations

import ast
import io
import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

import app.eval
from app.eval.benchmark import evaluate_detections
from app.eval.fetch_samples import scan_user_videos, write_manifest
from app.eval.noise import IMAGE_NOISE_PRESETS, FrameContext, corrupt_frame, corrupt_image_bytes
from app.eval.report import BenchmarkReport, EquipmentEvalRow, VideoEvalRow, compute_noise_drift, render_markdown
from tests.test_video_worker_analyzer import SQ_RULE
from tests.test_video_worker_robustness import _squat_wave
from tests.test_video_worker_rules import KP

HEAVY_ROOTS = {"ultralytics", "torch", "torchvision", "cv2"}


def _top_level_imports(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    found: list[str] = []

    def visit(node: ast.AST) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            if isinstance(child, ast.Import):
                found.extend(alias.name.split(".")[0] for alias in child.names)
            elif isinstance(child, ast.ImportFrom) and child.module:
                found.append(child.module.split(".")[0])
            visit(child)

    visit(tree)
    return found


def test_eval_package_never_imports_heavy_ml_libs_at_top_level() -> None:
    files = sorted(Path(app.eval.__file__).parent.glob("*.py"))
    assert files
    offenders = {f.name: [m for m in _top_level_imports(f) if m in HEAVY_ROOTS] for f in files}
    assert {k: v for k, v in offenders.items() if v} == {}


def test_corrupt_image_bytes_produces_valid_jpegs_for_all_presets() -> None:
    buf = io.BytesIO()
    Image.new("RGB", (120, 90), color=(180, 120, 60)).save(buf, format="JPEG")
    raw = buf.getvalue()

    for preset in IMAGE_NOISE_PRESETS:
        corrupted = corrupt_image_bytes(raw, preset, seed=7)
        decoded = Image.open(io.BytesIO(corrupted))
        assert decoded.format == "JPEG"
        assert decoded.size[0] > 0 and decoded.size[1] > 0

    with pytest.raises(ValueError):
        corrupt_image_bytes(raw, "unknown_preset")


def test_corrupt_frame_non_cv2_presets_preserve_shape_and_dtype() -> None:
    frame = np.full((64, 80, 3), 180, dtype=np.uint8)
    patch = np.full((50, 40, 3), 30, dtype=np.uint8)
    rng = np.random.default_rng(1)

    dark = corrupt_frame(frame, "low_light", rng)
    occ = corrupt_frame(frame, "occlusion", rng, FrameContext(progress=0.45))
    pb = corrupt_frame(frame, "passerby", rng, FrameContext(progress=0.45, anchor_patch=patch))

    for out in (dark, occ, pb):
        assert out.shape == frame.shape
        assert out.dtype == np.uint8
    assert float(dark.mean()) < float(frame.mean()) * 0.6
    assert float(occ.mean()) < float(frame.mean())
    assert int(pb.min()) == 30


def test_scan_user_videos_and_write_manifest_preserves_custom_entries(tmp_path: Path) -> None:
    (tmp_path / "barbell-back-squat__my_gym_clip.mp4").write_bytes(b"mp4")
    (tmp_path / "ignored_without_slug.mp4").write_bytes(b"mp4")
    (tmp_path / "existing.mp4").write_bytes(b"mp4")

    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text(json.dumps({"version": 1, "videos": [{"id": "old", "file": "existing.mp4"}]}), encoding="utf-8")

    found = scan_user_videos(tmp_path, existing_files={"existing.mp4"})
    assert len(found) == 1
    assert found[0]["exercise_slug"] == "barbell-back-squat"

    write_manifest(manifest_path, "videos", found)
    saved = json.loads(manifest_path.read_text(encoding="utf-8"))["videos"]
    assert {item["file"] for item in saved} == {"barbell-back-squat__my_gym_clip.mp4", "existing.mp4"}


def test_evaluate_detections_and_report_markdown() -> None:
    angles = _squat_wave(num_reps=3, fps=30.0)
    # Chèn passerby box to hơn ở giữa bài (đứng thẳng 170° không squat).
    detections: list[tuple[np.ndarray, np.ndarray | None]] = []
    lifter_box = np.array([200.0, 240.0, 80.0, 160.0])
    passerby_box = np.array([500.0, 240.0, 180.0, 300.0])
    for i, knee in enumerate(angles):
        kp_lifter = KP(knee)
        if 65 <= i <= 125:
            kp_passerby = KP(172.0)
            detections.append((np.stack([kp_passerby, kp_lifter]), np.stack([passerby_box, lifter_box])))
        else:
            detections.append((np.stack([kp_lifter]), np.stack([lifter_box])))

    raw_m, stab_m = evaluate_detections(SQ_RULE, 0.5, 30.0, detections)
    assert stab_m.reps == 3
    assert raw_m.reps < 3

    clean_row = VideoEvalRow("sq", "barbell-back-squat", "clean", 30.0, 3, stab_m, stab_m, 12.0)
    noisy_row = VideoEvalRow("sq", "barbell-back-squat", "passerby", 30.0, 3, raw_m, stab_m, 13.0)
    drift = compute_noise_drift((clean_row, noisy_row))
    assert drift["stabilized_mean_rep_drift"] == 0.0
    assert drift["raw_mean_rep_drift"] > 0.0

    report = BenchmarkReport(
        pose_weights="yolov8n-pose.pt",
        equipment_model="yolov8n_cls_imagenet@1.0.0-fallback",
        h264_verified=True,
        videos=(clean_row, noisy_row),
        equipment=(EquipmentEvalRow("db", "dumbbell", "clean", "dumbbell", 0.91, True, 25),),
    )
    md = render_markdown(report)
    assert "PASS (h264 / yuv420p)" in md
    assert "barbell-back-squat" in md
    assert "dumbbell" in md


def test_decode_image_accepts_mpo_camera_jpeg(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ảnh JPEG từ điện thoại/DSLR (được Pillow nhận diện là MPO) phải được giải mã thành công."""
    from app.equipment.image_io import decode_image

    buf = io.BytesIO()
    Image.new("RGB", (40, 30), color=(100, 120, 140)).save(buf, format="JPEG")
    raw = buf.getvalue()

    real_open = Image.open

    def open_as_mpo(fp: io.BytesIO) -> Image.Image:
        img = real_open(fp)
        img.format = "MPO"
        return img

    monkeypatch.setattr("app.equipment.image_io.Image.open", open_as_mpo)
    decoded = decode_image(raw)
    assert decoded.mode == "RGB"
    assert decoded.size == (40, 30)

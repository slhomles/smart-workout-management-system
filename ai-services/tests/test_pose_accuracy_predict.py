"""Unit test cho điều kiện nhiễu E4 (`conditions`) và luồng chạy dự đoán (`predict`) (PKEV-10)."""

import hashlib
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from app.eval.pose_accuracy.conditions import apply_condition, seed_for
from app.eval.pose_accuracy.predict import (
    GtSelection,
    PredictJob,
    crop_box,
    load_image_rgb,
    predict_to_file,
    select_gt_records,
)
from app.eval.pose_accuracy.predictions import WARMUP_CALLS, read_predictions
from app.eval.pose_accuracy.runners import RunnerOutput
from app.eval.pose_data.errors import EvalConfigError, EvalDependencyError
from app.eval.pose_data.records import GtRecord, write_jsonl
from tests.pose_accuracy_fixtures import make_gt, torso_100_gt_joints

FAKE_MODEL_ID = "fake-pose@1.0+nohash"
DEFAULT_JOINTS = np.tile(np.array([10.0, 20.0, 0.9], dtype=np.float64), (12, 1))


class _FakeRunner:
    """Runner giả ghi lại `start_video` và bản sao ảnh RGB đầu vào để kiểm chứng."""

    def __init__(self, none_on_calls: set[int] | None = None) -> None:
        self.model_id = FAKE_MODEL_ID
        self.started_videos: list[str] = []
        self.received_images: list[np.ndarray] = []
        self.received_t_ms: list[int | None] = []
        self._none_on_calls = none_on_calls or set()

    def start_video(self, video_id: str) -> None:
        self.started_videos.append(video_id)

    def predict(self, image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput:
        call_idx = len(self.received_images)
        self.received_images.append(image_rgb.copy())
        self.received_t_ms.append(t_ms)
        joints = None if call_idx in self._none_on_calls else DEFAULT_JOINTS.copy()
        return RunnerOutput(joints=joints, latency_ms=1.0)


def _write_png_images(
    data_dir: Path,
    count: int = 6,
    size: tuple[int, int] = (64, 48),
) -> list[str]:
    rng = np.random.default_rng(0)
    width, height = size
    rel_paths: list[str] = []
    for idx in range(count):
        rel = f"extracted/penn_action/frames/0001/{idx:04d}.png"
        full = data_dir / rel
        full.parent.mkdir(parents=True, exist_ok=True)
        arr = rng.integers(0, 256, size=(height, width, 3), dtype=np.uint8)
        Image.fromarray(arr).save(full, format="PNG")
        rel_paths.append(rel)
    return rel_paths


def _write_penn_gt(data_dir: Path, records: list[GtRecord], split: str = "test") -> Path:
    gt_path = data_dir / "gt" / "penn_action" / f"{split}.jsonl"
    write_jsonl(gt_path, records)
    return gt_path


def _make_two_video_records(image_paths: list[str]) -> list[GtRecord]:
    joints = torso_100_gt_joints()
    records: list[GtRecord] = []
    for video_id in ("0001", "0002"):
        for idx, rel_path in enumerate(image_paths):
            records.append(
                make_gt(
                    joints,
                    video_id=video_id,
                    frame_idx=idx,
                    image_path=rel_path,
                    width=64,
                    height=48,
                )
            )
    return records


def _make_coco_record(rel_path: str, sample_id: str, bbox: list[float]) -> GtRecord:
    return make_gt(
        torso_100_gt_joints(),
        dataset="coco_val2017",
        split="val",
        sample_id=sample_id,
        video_id=None,
        frame_idx=None,
        t_ms=None,
        image_path=rel_path,
        width=200,
        height=160,
        bbox_xyxy=bbox,
        action="coco_person",
        exercise_slug=None,
        view=None,
    )


@pytest.mark.tc("PKEV-10")
def test_predict_clean_full_frame_writes_ordered_c3_with_warmup_flags(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path)
    ordered = _make_two_video_records(image_paths)
    # Xáo trộn thứ tự trong file GT để kiểm `select_gt_records` sắp đúng theo `(video_id, frame_idx)`.
    shuffled = ordered[7:] + list(reversed(ordered[:7]))
    _write_penn_gt(tmp_path, shuffled)

    runner = _FakeRunner(none_on_calls={11})
    out_path = predict_to_file(
        runner,
        tmp_path,
        GtSelection(dataset="penn_action", split="test"),
        PredictJob(run_id="20261213-e1", condition="clean", protocol="full_frame"),
    )

    rows = read_predictions(out_path)
    assert out_path == tmp_path / "runs" / "20261213-e1" / "pred-fake-pose-clean-full_frame.jsonl"
    assert [(r.video_id, r.frame_idx) for r in rows] == [(r.video_id, r.frame_idx) for r in ordered]
    assert [r.is_warmup for r in rows] == [idx < WARMUP_CALLS for idx in range(12)]
    assert runner.started_videos == ["0001", "0002"]


@pytest.mark.tc("PKEV-10")
def test_predict_clean_full_frame_preserves_metadata_and_handles_no_detection(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path, count=2)
    records = _make_two_video_records(image_paths)[:2]
    _write_penn_gt(tmp_path, records)

    runner = _FakeRunner(none_on_calls={1})
    out_path = predict_to_file(
        runner,
        tmp_path,
        GtSelection(dataset="penn_action", split="test"),
        PredictJob(run_id="20261213-meta", condition="clean", protocol="full_frame"),
    )

    first, second = read_predictions(out_path)
    assert (first.sample_id, first.model_id, first.condition, first.protocol) == (
        records[0].sample_id,
        FAKE_MODEL_ID,
        "clean",
        "full_frame",
    )
    assert first.detected is True
    assert first.joints is not None
    assert first.joints[0] == (10.0, 20.0, 0.9)
    assert second.detected is False
    assert second.joints is None


@pytest.mark.tc("PKEV-10")
def test_conditions_low_light_and_downscale_differ_and_are_deterministic(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path)
    records = _make_two_video_records(image_paths)[:6]
    _write_penn_gt(tmp_path, records)

    sample = records[0].sample_id
    expected_seed = int.from_bytes(hashlib.sha256(sample.encode("utf-8")).digest()[:4], "big")
    assert seed_for(sample) == expected_seed

    selection = GtSelection(dataset="penn_action", split="test")
    clean_runner, low1_runner, low2_runner, down_runner = (
        _FakeRunner(),
        _FakeRunner(),
        _FakeRunner(),
        _FakeRunner(),
    )
    predict_to_file(clean_runner, tmp_path, selection, PredictJob("20261213-clean", "clean", "full_frame"))
    predict_to_file(low1_runner, tmp_path, selection, PredictJob("20261213-low1", "low_light", "full_frame"))
    predict_to_file(low2_runner, tmp_path, selection, PredictJob("20261213-low2", "low_light", "full_frame"))
    predict_to_file(down_runner, tmp_path, selection, PredictJob("20261213-down", "downscale_0.5", "full_frame"))

    for idx in range(6):
        clean_img = clean_runner.received_images[idx]
        low1_img = low1_runner.received_images[idx]
        low2_img = low2_runner.received_images[idx]
        down_img = down_runner.received_images[idx]
        assert low1_img.shape == clean_img.shape == down_img.shape
        assert not np.array_equal(low1_img, clean_img)
        assert not np.array_equal(down_img, clean_img)
        assert np.array_equal(low1_img, low2_img)


@pytest.mark.tc("PKEV-10")
def test_crop_box_expands_center_and_clamps_to_image_edges() -> None:
    assert crop_box((60.0, 40.0, 140.0, 120.0), 200, 160) == (50, 30, 150, 130)
    assert crop_box((0.0, 0.0, 40.0, 40.0), 200, 160) == (0, 0, 45, 45)
    assert crop_box(None, 200, 160) == (0, 0, 200, 160)


@pytest.mark.tc("PKEV-10")
def test_predict_gt_crop_crops_bbox_and_shifts_joints_to_original_coords(tmp_path: Path) -> None:
    rel = "extracted/coco_val2017/val2017/000001.png"
    full = tmp_path / rel
    full.parent.mkdir(parents=True, exist_ok=True)
    orig = np.random.default_rng(7).integers(0, 256, size=(160, 200, 3), dtype=np.uint8)
    Image.fromarray(orig).save(full, format="PNG")

    rec_center = _make_coco_record(rel, "coco:1:10", [60.0, 40.0, 140.0, 120.0])
    rec_edge = _make_coco_record(rel, "coco:1:20", [0.0, 0.0, 40.0, 40.0])
    write_jsonl(tmp_path / "gt" / "coco_val2017" / "val.jsonl", [rec_center, rec_edge])

    runner = _FakeRunner()
    out_path = predict_to_file(
        runner,
        tmp_path,
        GtSelection(dataset="coco_val2017", split="val"),
        PredictJob(run_id="20261213-coco", condition="clean", protocol="gt_crop"),
    )

    rows = read_predictions(out_path)
    assert runner.started_videos == ["coco:1:10", "coco:1:20"]
    assert runner.received_images[0].shape == (100, 100, 3)
    assert np.array_equal(runner.received_images[0], orig[30:130, 50:150])
    assert np.array_equal(runner.received_images[1], orig[0:45, 0:45])
    assert rows[0].joints is not None
    assert rows[1].joints is not None
    assert (rows[0].joints[0], rows[1].joints[0]) == ((60.0, 50.0, 0.9), (10.0, 20.0, 0.9))


@pytest.mark.tc("PKEV-10")
def test_unknown_condition_raises_config_error_without_calling_runner(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path, count=1)
    _write_penn_gt(tmp_path, _make_two_video_records(image_paths)[:1])
    img = np.zeros((32, 32, 3), dtype=np.uint8)

    with pytest.raises(EvalConfigError):
        apply_condition(img, "fog", "sample:1")

    runner = _FakeRunner()
    with pytest.raises(EvalConfigError):
        predict_to_file(
            runner,
            tmp_path,
            GtSelection(dataset="penn_action", split="test"),
            PredictJob(run_id="20261213-bad", condition="fog", protocol="full_frame"),
        )
    assert runner.received_images == []
    assert runner.started_videos == []


def test_condition_jpeg_q10_differs_from_clean_same_shape() -> None:
    img = np.random.default_rng(1).integers(0, 256, size=(48, 64, 3), dtype=np.uint8)

    out = apply_condition(img, "jpeg_q10", "sample:1")

    assert out.shape == img.shape
    assert out.dtype == np.uint8
    assert not np.array_equal(out, img)


def test_select_gt_records_fitness_only_excludes_non_fitness_actions(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path, count=2)
    joints = torso_100_gt_joints()
    records = [
        make_gt(joints, video_id="0001", frame_idx=0, image_path=image_paths[0], action="squat"),
        make_gt(
            joints,
            video_id="0002",
            frame_idx=0,
            image_path=image_paths[1],
            action="golf_swing",
            exercise_slug=None,
        ),
    ]
    _write_penn_gt(tmp_path, records)

    selected = select_gt_records(
        tmp_path,
        GtSelection(dataset="penn_action", split="test", fitness_only=True),
    )

    assert [r.action for r in selected] == ["squat"]


def test_select_gt_records_applies_stride_max_per_video_and_limit(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path)
    _write_penn_gt(tmp_path, _make_two_video_records(image_paths))

    strided = select_gt_records(
        tmp_path,
        GtSelection(dataset="penn_action", split="test", stride=2, max_per_video=2),
    )
    limited = select_gt_records(
        tmp_path,
        GtSelection(dataset="penn_action", split="test", stride=2, max_per_video=2, limit=3),
    )

    assert [(r.video_id, r.frame_idx) for r in strided] == [
        ("0001", 0),
        ("0001", 2),
        ("0002", 0),
        ("0002", 2),
    ]
    assert len(limited) == 3


def test_select_gt_records_empty_result_raises_config_error(tmp_path: Path) -> None:
    image_paths = _write_png_images(tmp_path, count=1)
    rec = make_gt(
        torso_100_gt_joints(),
        video_id="0001",
        frame_idx=0,
        image_path=image_paths[0],
        action="golf_swing",
        exercise_slug=None,
    )
    _write_penn_gt(tmp_path, [rec])

    with pytest.raises(EvalConfigError):
        select_gt_records(
            tmp_path,
            GtSelection(dataset="penn_action", split="test", fitness_only=True),
        )


def test_load_image_rgb_path_traversal_raises_config_error(tmp_path: Path) -> None:
    outside = tmp_path / "secret.png"
    Image.fromarray(np.zeros((8, 8, 3), dtype=np.uint8)).save(outside, format="PNG")
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    rec = make_gt(torso_100_gt_joints(), image_path="../secret.png")

    with pytest.raises(EvalConfigError):
        load_image_rgb(data_dir, rec)


def test_condition_motion_blur_without_cv2_raises_dependency_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(sys.modules, "cv2", None)
    img = np.zeros((32, 32, 3), dtype=np.uint8)

    with pytest.raises(EvalDependencyError):
        apply_condition(img, "motion_blur", "sample:1")

"""Unit test cho `BlazePoseRunner`, `YoloRunner` và `build_model_id` (PKEV-08, PKEV-09)."""

import hashlib
import sys
import types
from collections.abc import Sequence
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from app.eval.pose_accuracy import runners
from app.eval.pose_accuracy.runners import (
    BlazePoseRunner,
    YoloRunner,
    build_model_id,
)
from app.eval.pose_data.errors import EvalConfigError, EvalDependencyError
from app.eval.pose_data.joints import BLAZEPOSE33_IDX, COCO17_IDX
from app.video_worker import pose_model
from app.video_worker.pose_model import MODEL_VERSION

MP_FAKE_VERSION = "0.10.30"
IMG_HEIGHT = 480
IMG_WIDTH = 640


class _FakeMpImage:
    def __init__(self, image_format: Any, data: np.ndarray) -> None:
        self.image_format = image_format
        self.data = data


class _FakeBaseOptions:
    def __init__(self, model_asset_path: str) -> None:
        self.model_asset_path = model_asset_path


class _FakeLandmarkerOptions:
    def __init__(self, **kwargs: Any) -> None:
        for key, value in kwargs.items():
            setattr(self, key, value)


def _make_mp_landmarks(
    vis_overrides: dict[int, float | None] | None = None,
) -> list[SimpleNamespace]:
    overrides = vis_overrides or {}
    return [
        SimpleNamespace(
            x=(idx + 1) / 100.0,
            y=(idx + 2) / 100.0,
            visibility=overrides.get(idx, (idx + 1) / 40.0),
        )
        for idx in range(33)
    ]


def _mp_result(people: list[list[SimpleNamespace]]) -> SimpleNamespace:
    return SimpleNamespace(pose_landmarks=people)


def _make_fake_landmarker_cls(queue: list[SimpleNamespace]) -> Any:
    class FakeLandmarker:
        instances: list["FakeLandmarker"] = []

        def __init__(self, options: Any) -> None:
            self.options = options
            self.closed = False
            self.calls: list[tuple[str, int | None]] = []
            self.images: list[_FakeMpImage] = []

        @classmethod
        def create_from_options(cls, options: Any) -> "FakeLandmarker":
            inst = cls(options)
            cls.instances.append(inst)
            return inst

        def detect(self, mp_image: _FakeMpImage) -> SimpleNamespace:
            self.calls.append(("detect", None))
            self.images.append(mp_image)
            return queue.pop(0)

        def detect_for_video(self, mp_image: _FakeMpImage, timestamp_ms: int) -> SimpleNamespace:
            self.calls.append(("detect_for_video", timestamp_ms))
            self.images.append(mp_image)
            return queue.pop(0)

        def close(self) -> None:
            self.closed = True

    return FakeLandmarker


def _install_fake_mediapipe(
    monkeypatch: pytest.MonkeyPatch,
    results: Sequence[SimpleNamespace],
) -> Any:
    """Đặt module `mediapipe` giả vào `sys.modules` và trả lớp `FakeLandmarker` để kiểm chứng."""
    fake_cls = _make_fake_landmarker_cls(list(results))
    module = types.ModuleType("mediapipe")
    setattr(module, "__version__", MP_FAKE_VERSION)
    setattr(module, "Image", _FakeMpImage)
    setattr(module, "ImageFormat", SimpleNamespace(SRGB="srgb"))
    setattr(
        module,
        "tasks",
        SimpleNamespace(
            BaseOptions=_FakeBaseOptions,
            vision=SimpleNamespace(
                PoseLandmarker=fake_cls,
                PoseLandmarkerOptions=_FakeLandmarkerOptions,
                RunningMode=SimpleNamespace(IMAGE="IMAGE", VIDEO="VIDEO", LIVE_STREAM="LIVE_STREAM"),
            ),
        ),
    )
    monkeypatch.setitem(sys.modules, "mediapipe", module)
    return fake_cls


class _FakeTensor:
    """Tensor giả mô phỏng `.cpu().numpy()` cho kết quả ultralytics."""

    def __init__(self, array: np.ndarray) -> None:
        self._array = array

    def cpu(self) -> "_FakeTensor":
        return self

    def numpy(self) -> np.ndarray:
        return self._array


def _yolo_result(kp: np.ndarray | None, boxes: list[list[float]]) -> SimpleNamespace:
    keypoints = None if kp is None else SimpleNamespace(data=_FakeTensor(kp))
    return SimpleNamespace(
        keypoints=keypoints,
        boxes=SimpleNamespace(xywh=_FakeTensor(np.array(boxes, dtype=float))),
    )


def _install_fake_ultralytics(
    monkeypatch: pytest.MonkeyPatch,
    results: Sequence[SimpleNamespace],
) -> Any:
    """Đặt module `ultralytics` giả ghi lại trọng số nạp và bản sao các frame nhận được."""
    queue = list(results)

    class FakeYOLO:
        weights_loaded: list[str] = []
        frames: list[np.ndarray] = []

        def __init__(self, weights: str) -> None:
            FakeYOLO.weights_loaded.append(weights)

        def predict(self, frame: np.ndarray, **_kwargs: Any) -> list[SimpleNamespace]:
            FakeYOLO.frames.append(frame.copy())
            return [queue.pop(0)]

    module = types.ModuleType("ultralytics")
    setattr(module, "YOLO", FakeYOLO)
    monkeypatch.setitem(sys.modules, "ultralytics", module)
    return FakeYOLO


@pytest.mark.tc("PKEV-08")
def test_blazepose_video_mode_sets_options_and_model_id(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_bytes = b"fake-blazepose-full-task-payload"
    task_file = tmp_path / "pose_landmarker_full.task"
    task_file.write_bytes(task_bytes)
    fake_cls = _install_fake_mediapipe(monkeypatch, [])

    runner = BlazePoseRunner(task_file, variant="full", mode="video")

    opts = fake_cls.instances[0].options
    assert opts.base_options.model_asset_path == str(task_file)
    assert opts.running_mode == "VIDEO"
    assert opts.num_poses == 1
    assert (
        opts.min_pose_detection_confidence,
        opts.min_pose_presence_confidence,
        opts.min_tracking_confidence,
    ) == (0.5, 0.5, 0.5)
    assert opts.output_segmentation_masks is False
    sha12 = hashlib.sha256(task_bytes).hexdigest()[:12]
    assert runner.model_id == f"blazepose-full@{MP_FAKE_VERSION}+{sha12}"


@pytest.mark.tc("PKEV-08")
def test_blazepose_video_mode_timestamps_mapping_and_empty_frame(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_file = tmp_path / "pose_landmarker_full.task"
    task_file.write_bytes(b"task-payload")
    landmarks = _make_mp_landmarks()
    fake_cls = _install_fake_mediapipe(
        monkeypatch,
        [_mp_result([landmarks]), _mp_result([landmarks]), _mp_result([landmarks]), _mp_result([])],
    )

    runner = BlazePoseRunner(task_file, variant="full", mode="video")
    image = np.zeros((IMG_HEIGHT, IMG_WIDTH, 3), dtype=np.uint8)
    outputs = [runner.predict(image, ts) for ts in (0, 33, 33, None)]

    assert fake_cls.instances[0].calls == [
        ("detect_for_video", 0),
        ("detect_for_video", 33),
        ("detect_for_video", 34),
        ("detect_for_video", 35),
    ]
    expected = np.array(
        [[landmarks[i].x * IMG_WIDTH, landmarks[i].y * IMG_HEIGHT, landmarks[i].visibility] for i in BLAZEPOSE33_IDX],
        dtype=np.float64,
    )
    assert outputs[0].joints is not None
    assert outputs[0].joints.shape == (12, 3)
    np.testing.assert_allclose(outputs[0].joints, expected)
    assert outputs[-1].joints is None
    assert all(out.latency_ms >= 0.0 for out in outputs)


@pytest.mark.tc("PKEV-08")
def test_blazepose_start_video_recreates_landmarker_and_resets_timestamp(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_file = tmp_path / "pose_landmarker_lite.task"
    task_file.write_bytes(b"lite-task")
    fake_cls = _install_fake_mediapipe(monkeypatch, [_mp_result([]), _mp_result([])])

    runner = BlazePoseRunner(task_file, variant="lite", mode="video")
    image = np.zeros((16, 16, 3), dtype=np.uint8)
    runner.predict(image, 120)
    runner.start_video("v2")
    runner.predict(image, 0)

    assert len(fake_cls.instances) == 2
    assert fake_cls.instances[0].closed is True
    assert fake_cls.instances[1].closed is False
    assert fake_cls.instances[1].calls == [("detect_for_video", 0)]


def test_blazepose_image_mode_uses_detect_and_keeps_landmarker(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_file = tmp_path / "pose_landmarker_heavy.task"
    task_file.write_bytes(b"heavy-task")
    fake_cls = _install_fake_mediapipe(monkeypatch, [_mp_result([]), _mp_result([])])

    runner = BlazePoseRunner(task_file, variant="heavy", mode="image")
    image = np.zeros((16, 16, 3), dtype=np.uint8)
    runner.predict(image, 10)
    runner.start_video("v2")
    runner.predict(image, 20)

    assert len(fake_cls.instances) == 1
    assert fake_cls.instances[0].options.running_mode == "IMAGE"
    assert fake_cls.instances[0].closed is False
    assert fake_cls.instances[0].calls == [("detect", None), ("detect", None)]


@pytest.mark.parametrize(
    ("variant", "mode", "create_file"),
    [
        ("tiny", "video", True),
        ("full", "live", True),
        ("full", "video", False),
    ],
)
def test_blazepose_invalid_config_raises_config_error(
    tmp_path: Path,
    variant: str,
    mode: str,
    create_file: bool,
) -> None:
    task_file = tmp_path / "model.task"
    if create_file:
        task_file.write_bytes(b"data")

    with pytest.raises(EvalConfigError):
        BlazePoseRunner(task_file, variant=variant, mode=mode)


def test_blazepose_missing_mediapipe_raises_dependency_error(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_file = tmp_path / "model.task"
    task_file.write_bytes(b"data")
    monkeypatch.setitem(sys.modules, "mediapipe", None)

    with pytest.raises(EvalDependencyError):
        BlazePoseRunner(task_file, variant="full", mode="image")


def test_blazepose_visibility_out_of_range_or_none_is_clamped(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_file = tmp_path / "model.task"
    task_file.write_bytes(b"data")
    landmarks = _make_mp_landmarks({11: 1.5, 12: -0.2, 13: None})
    _install_fake_mediapipe(monkeypatch, [_mp_result([landmarks])])

    runner = BlazePoseRunner(task_file, variant="full", mode="image")
    out = runner.predict(np.zeros((100, 100, 3), dtype=np.uint8), None)

    assert out.joints is not None
    assert (out.joints[0, 2], out.joints[1, 2], out.joints[2, 2]) == (1.0, 0.0, 0.0)


def _spy_yolo_loader_and_reset(monkeypatch: pytest.MonkeyPatch) -> tuple[list[str], list[int]]:
    load_calls: list[str] = []
    reset_calls: list[int] = []
    real_load = pose_model.load_yolo_pose
    real_reset = pose_model._UltralyticsPoseEstimator.reset

    def spy_load(weights: str) -> Any:
        load_calls.append(weights)
        return real_load(weights)

    def spy_reset(self: Any) -> None:
        reset_calls.append(1)
        real_reset(self)

    monkeypatch.setattr(runners, "load_yolo_pose", spy_load)
    monkeypatch.setattr(pose_model._UltralyticsPoseEstimator, "reset", spy_reset)
    return load_calls, reset_calls


@pytest.mark.tc("PKEV-09")
def test_yolo_runner_calls_load_yolo_pose_resets_per_video_and_builds_model_id(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    weights_bytes = b"fake-yolo-weights"
    weights_file = tmp_path / "w.pt"
    weights_file.write_bytes(weights_bytes)
    kp = np.zeros((1, 17, 3), dtype=float)
    res = _yolo_result(kp, [[100.0, 100.0, 80.0, 160.0]])
    fake_yolo = _install_fake_ultralytics(monkeypatch, [res, res, res])
    load_calls, reset_calls = _spy_yolo_loader_and_reset(monkeypatch)

    runner = YoloRunner(str(weights_file))
    rgb = np.zeros((16, 16, 3), dtype=np.uint8)
    runner.start_video("v1")
    runner.predict(rgb, 0)
    runner.predict(rgb, 33)
    runner.start_video("v2")
    runner.predict(rgb, 0)

    assert load_calls == [str(weights_file)]
    assert fake_yolo.weights_loaded == [str(weights_file)]
    assert len(reset_calls) == 2
    sha12 = hashlib.sha256(weights_bytes).hexdigest()[:12]
    assert runner.model_id == f"w@{MODEL_VERSION}+{sha12}"


@pytest.mark.tc("PKEV-09")
def test_yolo_runner_converts_rgb_to_bgr_and_maps_coco17_to_sw12(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    weights_file = tmp_path / "w.pt"
    weights_file.write_bytes(b"weights")
    kp = np.array([[i * 10.0 + 1.0, i * 10.0 + 2.0, (i + 1) / 20.0] for i in range(17)], dtype=float)
    fake_yolo = _install_fake_ultralytics(
        monkeypatch, [_yolo_result(kp[None, :, :], [[100.0, 100.0, 80.0, 160.0]])]
    )

    runner = YoloRunner(str(weights_file))
    rgb = np.full((32, 48, 3), [10, 20, 30], dtype=np.uint8)
    out = runner.predict(rgb, 0)

    bgr_frame = fake_yolo.frames[0]
    assert np.array_equal(bgr_frame[0, 0], np.array([30, 20, 10], dtype=np.uint8))
    assert np.all(bgr_frame[..., 0] == 30) and np.all(bgr_frame[..., 2] == 10)
    assert out.joints is not None
    assert out.joints.shape == (12, 3)
    np.testing.assert_allclose(out.joints, kp[list(COCO17_IDX)])
    assert out.latency_ms >= 0.0


def test_yolo_runner_nonlocal_weights_uses_nohash(monkeypatch: pytest.MonkeyPatch) -> None:
    _install_fake_ultralytics(monkeypatch, [])

    runner = YoloRunner("yolov8n-pose.pt")

    assert runner.model_id == f"yolov8n-pose@{MODEL_VERSION}+nohash"


@pytest.mark.parametrize(
    "empty_kp",
    [np.zeros((0, 17, 3)), np.zeros((1, 0, 3))],
    ids=["zero-people", "ultralytics-empty-keypoints"],
)
def test_yolo_runner_empty_detection_returns_none_joints(
    monkeypatch: pytest.MonkeyPatch,
    empty_kp: np.ndarray,
) -> None:
    _install_fake_ultralytics(monkeypatch, [_yolo_result(empty_kp, [])])
    runner = YoloRunner("yolov8n-pose.pt")

    out = runner.predict(np.zeros((16, 16, 3), dtype=np.uint8), None)

    assert out.joints is None
    assert out.latency_ms >= 0.0


def test_yolo_runner_missing_ultralytics_raises_dependency_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(sys.modules, "ultralytics", None)

    with pytest.raises(EvalDependencyError):
        YoloRunner("yolov8n-pose.pt")


def test_build_model_id_with_invalid_chars_raises_config_error() -> None:
    with pytest.raises(EvalConfigError):
        build_model_id("bad@name", "1.0", "nohash")

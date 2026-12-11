"""Test nạp trọng số fine-tune, `PREDICT_PARAMS` và `model_version` (PFTN-10, PFTN-11)."""

from __future__ import annotations

import hashlib
import json
import sys
import types
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from app.core.config import get_settings
from app.eval import benchmark
from app.video_worker import pose_model
from app.video_worker.worker import Outcome, run_once
from tests.test_video_worker_client import multipart_parts
from tests.test_video_worker_loop import FakeEstimator, make_deps, seq16_estimator

EXPECTED_PREDICT_PARAMS: dict[str, object] = {
    "imgsz": 640,
    "conf": 0.25,
    "iou": 0.7,
    "max_det": 300,
    "half": False,
    "verbose": False,
}
DUMMY_FRAME = np.zeros((4, 4, 3), dtype=np.uint8)


class _TensorStub:
    """Tensor giả tối giản trả đúng mảng NumPy qua `.cpu().numpy()`."""

    def __init__(self, array: np.ndarray) -> None:
        self._array = array

    def cpu(self) -> _TensorStub:
        return self

    def numpy(self) -> np.ndarray:
        return self._array


def _empty_pose_result() -> SimpleNamespace:
    return SimpleNamespace(
        keypoints=SimpleNamespace(data=_TensorStub(np.zeros((0, 17, 3), dtype=float))),
        boxes=SimpleNamespace(xywh=_TensorStub(np.zeros((0, 4), dtype=float))),
    )


def _install_fake_ultralytics(monkeypatch: pytest.MonkeyPatch) -> Any:
    """Đặt module `ultralytics` giả ghi lại đường dẫn trọng số và kwargs của `predict`."""

    class FakeYOLO:
        loaded_weights: list[str] = []
        predict_calls: list[tuple[Any, dict[str, Any]]] = []

        def __init__(self, weights: str) -> None:
            FakeYOLO.loaded_weights.append(weights)

        def predict(self, frame: Any, **kwargs: Any) -> list[SimpleNamespace]:
            FakeYOLO.predict_calls.append((frame, kwargs))
            return [_empty_pose_result()]

    fake_module = types.ModuleType("ultralytics")
    fake_module.YOLO = FakeYOLO  # type: ignore[attr-defined]  # module giả tối giản thay cho gói ultralytics
    monkeypatch.setitem(sys.modules, "ultralytics", fake_module)
    return FakeYOLO


class _VersionedFakeEstimator(FakeEstimator):
    """Estimator giả có thuộc tính `model_version` theo định dạng fine-tune."""

    def __init__(self, base: FakeEstimator, model_version: str) -> None:
        super().__init__(base.poses)
        self.model_version = model_version


@pytest.mark.tc("PFTN-10")
def test_resolve_pose_weights_prefers_best_then_default_then_name(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)
    pose_dir = tmp_path / "pose"
    pose_dir.mkdir(parents=True)
    default_file = pose_dir / "yolov8n-pose.pt"
    best_file = pose_dir / "best.pt"

    assert pose_model.resolve_pose_weights() == "yolov8n-pose.pt"

    default_file.write_bytes(b"default-weights")
    assert pose_model.resolve_pose_weights() == str(default_file)

    best_file.write_bytes(b"finetuned-weights")
    assert pose_model.resolve_pose_weights() == str(best_file)


@pytest.mark.tc("PFTN-10")
def test_load_pose_estimator_with_best_weights_loads_finetuned_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fake_yolo = _install_fake_ultralytics(monkeypatch)
    monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)
    pose_dir = tmp_path / "pose"
    pose_dir.mkdir(parents=True)
    (pose_dir / "yolov8n-pose.pt").write_bytes(b"default-weights")
    best_file = pose_dir / "best.pt"
    best_file.write_bytes(b"finetuned-weights")

    pose_model.load_pose_estimator()

    assert fake_yolo.loaded_weights == [str(best_file)]


@pytest.mark.tc("PFTN-10")
def test_benchmark_resolve_pose_weights_matches_pose_model_resolver(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)
    pose_dir = tmp_path / "pose"
    pose_dir.mkdir(parents=True)

    assert benchmark._resolve_pose_weights() == pose_model.resolve_pose_weights() == "yolov8n-pose.pt"

    default_file = pose_dir / "yolov8n-pose.pt"
    default_file.write_bytes(b"default-weights")
    assert benchmark._resolve_pose_weights() == pose_model.resolve_pose_weights() == str(default_file)

    best_file = pose_dir / "best.pt"
    best_file.write_bytes(b"finetuned-weights")
    assert benchmark._resolve_pose_weights() == pose_model.resolve_pose_weights() == str(best_file)


@pytest.mark.tc("PFTN-11")
def test_load_pose_estimator_from_local_file_sets_hashed_model_version(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _install_fake_ultralytics(monkeypatch)
    monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)
    weights_bytes = b"known-finetuned-pose-weights-bytes"
    best_file = tmp_path / "pose" / "best.pt"
    best_file.parent.mkdir(parents=True)
    best_file.write_bytes(weights_bytes)

    estimator = pose_model.load_pose_estimator()
    version = getattr(estimator, "model_version")
    expected_sha12 = hashlib.sha256(weights_bytes).hexdigest()[:12]

    assert version == f"8.2.0+{expected_sha12}"
    assert len(version) <= 50


@pytest.mark.tc("PFTN-11")
def test_load_pose_estimator_by_name_sets_base_model_version(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _install_fake_ultralytics(monkeypatch)
    monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)

    estimator = pose_model.load_pose_estimator()

    assert getattr(estimator, "model_version") == "8.2.0"


@pytest.mark.tc("PFTN-11")
def test_pose_estimator_predict_forwards_pinned_predict_params(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_yolo = _install_fake_ultralytics(monkeypatch)

    assert pose_model.PREDICT_PARAMS == EXPECTED_PREDICT_PARAMS

    estimator = pose_model.load_yolo_pose("yolov8n-pose.pt")
    assert estimator.predict(DUMMY_FRAME) is None

    assert len(fake_yolo.predict_calls) == 1
    frame, kwargs = fake_yolo.predict_calls[0]
    assert frame is DUMMY_FRAME
    assert kwargs == pose_model.PREDICT_PARAMS


@pytest.mark.tc("PFTN-11")
def test_worker_run_once_submits_default_version_when_estimator_has_no_model_version(tmp_path: Path) -> None:
    estimator = seq16_estimator()
    assert not hasattr(estimator, "model_version")
    deps, backend, _ = make_deps(tmp_path, estimator=estimator)

    assert run_once(deps) == Outcome.completed

    (request,) = backend.calls("result")
    result = json.loads(multipart_parts(request)["result"][1])
    assert result["model_version"] == "8.2.0"


@pytest.mark.tc("PFTN-11")
def test_worker_run_once_submits_estimator_model_version_when_present(tmp_path: Path) -> None:
    custom_version = "8.2.0+abcdef012345"
    estimator = _VersionedFakeEstimator(seq16_estimator(), custom_version)
    deps, backend, _ = make_deps(tmp_path, estimator=estimator)

    assert run_once(deps) == Outcome.completed

    (request,) = backend.calls("result")
    result = json.loads(multipart_parts(request)["result"][1])
    assert result["model_version"] == custom_version

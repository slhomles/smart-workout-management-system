"""Test adapter YOLOv8-Pose (AVW-17) và OpenCV (AVW-18) bằng module giả trong `sys.modules`.

Môi trường test không có `ultralytics`, `torch`, `cv2` (spec docs/features/ai-video-worker.md §1), nên mọi test thay
chúng bằng module giả ghi lại lời gọi; AVW-17 (e) kiểm bằng `ast` rằng thư viện nặng chỉ được import trong hàm.
"""

import ast
import math
import sys
import types
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

import app.video_worker
from app.core.config import get_settings
from app.video_worker.pose_model import DEFAULT_WEIGHTS, load_pose_estimator, load_yolo_pose
from app.video_worker.skeleton import Segment
from app.video_worker.video_io import OpenCvCodec, VideoDecodeError, VideoEncodeError

HEAVY_ROOTS = {"ultralytics", "torch", "torchvision", "cv2"}
FRAME = np.zeros((4, 4, 3), dtype=np.uint8)
FOURCC = 1983148141
RED_BGR = (0, 0, 255)
GREEN_BGR = (0, 255, 0)


class T:
    """Tensor giả: `T(arr).cpu().numpy()` trả đúng `arr`."""

    def __init__(self, array: np.ndarray) -> None:
        self.array = array

    def cpu(self) -> "T":
        return self

    def numpy(self) -> np.ndarray:
        return self.array


def _pose_result(kp: np.ndarray | None, box: list[list[float]]) -> SimpleNamespace:
    keypoints = None if kp is None else SimpleNamespace(data=T(kp))
    return SimpleNamespace(keypoints=keypoints, boxes=SimpleNamespace(xywh=T(np.array(box, dtype=float))))


def _install_fake_ultralytics(monkeypatch: pytest.MonkeyPatch, result: SimpleNamespace | None = None) -> Any:
    """Đặt module `ultralytics` giả; `FakeYOLO` ghi `instances` (trọng số) và `predict_calls` (frame, kw)."""

    class FakeYOLO:
        instances: list[str] = []
        predict_calls: list[tuple[Any, dict[str, Any]]] = []

        def __init__(self, weights: str) -> None:
            FakeYOLO.instances.append(weights)

        def predict(self, frame: Any, **kw: Any) -> list[SimpleNamespace]:
            FakeYOLO.predict_calls.append((frame, kw))
            assert result is not None
            return [result]

    fake_module = types.ModuleType("ultralytics")
    fake_module.YOLO = FakeYOLO
    monkeypatch.setitem(sys.modules, "ultralytics", fake_module)
    return FakeYOLO


def _two_people_keypoints() -> np.ndarray:
    return np.arange(2 * 17 * 3, dtype=float).reshape(2, 17, 3)


@pytest.mark.tc("AVW-17")
def test_predict_with_two_people_returns_person_with_largest_box(monkeypatch: pytest.MonkeyPatch) -> None:
    kp = _two_people_keypoints()
    fake_yolo = _install_fake_ultralytics(monkeypatch, _pose_result(kp, [[0, 0, 50, 50], [0, 0, 100, 200]]))

    pose = load_yolo_pose("w.pt").predict(FRAME)

    assert fake_yolo.instances == ["w.pt"]
    assert pose is not None
    assert pose.shape == (17, 3)
    assert np.array_equal(pose, kp[1])
    assert len(fake_yolo.predict_calls) == 1
    frame, kw = fake_yolo.predict_calls[0]
    assert frame is FRAME
    assert kw["verbose"] is False


@pytest.mark.tc("AVW-17")
def test_predict_with_two_people_largest_box_first_returns_first_person(monkeypatch: pytest.MonkeyPatch) -> None:
    kp = _two_people_keypoints()
    _install_fake_ultralytics(monkeypatch, _pose_result(kp, [[0, 0, 100, 200], [0, 0, 50, 50]]))

    pose = load_yolo_pose("w.pt").predict(FRAME)

    assert pose is not None
    assert np.array_equal(pose, kp[0])


@pytest.mark.tc("AVW-17")
@pytest.mark.parametrize(
    "kp",
    [np.zeros((0, 17, 3)), np.zeros((1, 0, 3)), None],
    ids=["no-person", "empty-keypoints-axis", "keypoints-none"],
)
def test_predict_without_person_returns_none(monkeypatch: pytest.MonkeyPatch, kp: np.ndarray | None) -> None:
    _install_fake_ultralytics(monkeypatch, _pose_result(kp, []))

    assert load_yolo_pose("w.pt").predict(FRAME) is None


@pytest.mark.tc("AVW-17")
def test_load_pose_estimator_with_and_without_local_weights_picks_weights(
        monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    fake_yolo = _install_fake_ultralytics(monkeypatch)
    monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)
    weights_path = tmp_path / "pose" / "yolov8n-pose.pt"
    weights_path.parent.mkdir(parents=True)
    weights_path.write_bytes(b"fake-weights")

    load_pose_estimator()
    weights_path.unlink()
    load_pose_estimator()

    assert DEFAULT_WEIGHTS == "yolov8n-pose.pt"
    assert fake_yolo.instances == [str(weights_path), "yolov8n-pose.pt"]


def _imports_outside_functions(tree: ast.Module) -> list[str]:
    """Tên module của mọi `Import`/`ImportFrom` không nằm trong `FunctionDef`/`AsyncFunctionDef`."""
    found: list[str] = []

    def visit(node: ast.AST) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            if isinstance(child, ast.Import):
                found.extend(alias.name for alias in child.names)
            elif isinstance(child, ast.ImportFrom):
                found.append(child.module or "")
            visit(child)

    visit(tree)
    return found


def _imported_modules(tree: ast.Module) -> list[str]:
    """Mọi module được import ở bất kỳ đâu; `from app import api` tính là `app.api`."""
    modules: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules.append(node.module)
            modules.extend(f"{node.module}.{alias.name}" for alias in node.names)
    return modules


def _forbidden_imports(path: Path) -> list[str]:
    """Thư viện nặng import ngoài hàm, cộng mọi import `app.api` (ở bất kỳ đâu) trong file `path`."""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    top_level_heavy = [name for name in _imports_outside_functions(tree) if name.split(".")[0] in HEAVY_ROOTS]
    api_imports = [name for name in _imported_modules(tree) if name == "app.api" or name.startswith("app.api.")]
    return top_level_heavy + api_imports


@pytest.mark.tc("AVW-17")
def test_video_worker_package_imports_heavy_libraries_only_inside_functions() -> None:
    source_files = sorted(Path(app.video_worker.__file__).parent.glob("*.py"))
    assert {"pose_model.py", "video_io.py"} <= {path.name for path in source_files}

    found = {path.name: _forbidden_imports(path) for path in source_files}

    assert {name: imports for name, imports in found.items() if imports} == {}


class FakeCapture:
    """`cv2.VideoCapture` giả: trả lần lượt `frames` rồi `(False, None)`, đếm số lần `release()`."""

    def __init__(self, fake_cv2: "FakeCv2", path: str) -> None:
        self.path = path
        self.is_opened = fake_cv2.is_capture_opened
        self.properties = {fake_cv2.CAP_PROP_FPS: fake_cv2.fps, fake_cv2.CAP_PROP_FRAME_WIDTH: 640.0,
                           fake_cv2.CAP_PROP_FRAME_HEIGHT: 480.0}
        self.pending_frames = list(fake_cv2.frames)
        self.release_count = 0

    def isOpened(self) -> bool:  # noqa: N802  # tên theo API của OpenCV
        return self.is_opened

    def get(self, prop: int) -> float:
        return self.properties[prop]

    def read(self) -> tuple[bool, np.ndarray | None]:
        if not self.pending_frames:
            return False, None
        return True, self.pending_frames.pop(0)

    def release(self) -> None:
        self.release_count += 1


class FakeWriter:
    """`cv2.VideoWriter` giả: ghi tham số khởi tạo, frame đã `write` và số lần `release()`."""

    def __init__(self, args: tuple[Any, ...], is_opened: bool) -> None:
        self.args = args
        self.is_opened = is_opened
        self.written: list[np.ndarray] = []
        self.release_count = 0

    def isOpened(self) -> bool:  # noqa: N802  # tên theo API của OpenCV
        return self.is_opened

    def write(self, frame: np.ndarray) -> None:
        self.written.append(frame)

    def release(self) -> None:
        self.release_count += 1


class FakeCv2(types.ModuleType):
    """Module `cv2` giả; hành vi chỉnh qua `is_capture_opened`, `fps`, `frames`, `is_writer_opened`."""

    CAP_PROP_FRAME_WIDTH = 3
    CAP_PROP_FRAME_HEIGHT = 4
    CAP_PROP_FPS = 5
    FONT_HERSHEY_SIMPLEX = 0
    LINE_AA = 16

    def __init__(self) -> None:
        super().__init__("cv2")
        self.is_capture_opened = True
        self.fps = 30.0
        self.frames: list[np.ndarray] = []
        self.is_writer_opened = True
        self.captures: list[FakeCapture] = []
        self.writers: list[FakeWriter] = []
        self.calls: list[tuple[str, tuple[Any, ...]]] = []

    def VideoCapture(self, path: str) -> FakeCapture:  # noqa: N802  # tên theo API của OpenCV
        capture = FakeCapture(self, path)
        self.captures.append(capture)
        return capture

    def VideoWriter(self, *args: Any) -> FakeWriter:  # noqa: N802  # tên theo API của OpenCV
        writer = FakeWriter(args, self.is_writer_opened)
        self.writers.append(writer)
        return writer

    def VideoWriter_fourcc(self, *chars: str) -> int:  # noqa: N802  # tên theo API của OpenCV
        self.calls.append(("VideoWriter_fourcc", chars))
        return FOURCC

    def line(self, *args: Any) -> None:
        self.calls.append(("line", args))

    def circle(self, *args: Any) -> None:
        self.calls.append(("circle", args))

    def putText(self, *args: Any) -> None:  # noqa: N802  # tên theo API của OpenCV
        self.calls.append(("putText", args))

    def calls_of(self, name: str) -> list[tuple[Any, ...]]:
        return [args for call_name, args in self.calls if call_name == name]


@pytest.fixture
def fake_cv2(monkeypatch: pytest.MonkeyPatch) -> FakeCv2:
    """Module `cv2` giả đặt vào `sys.modules` cho riêng một test."""
    module = FakeCv2()
    monkeypatch.setitem(sys.modules, "cv2", module)
    return module


@pytest.mark.tc("AVW-18")
def test_open_source_unopened_capture_raises_decode_error(fake_cv2: FakeCv2, tmp_path: Path) -> None:
    fake_cv2.is_capture_opened = False
    path = tmp_path / "source.mp4"

    with pytest.raises(VideoDecodeError) as exc_info:
        OpenCvCodec().open_source(path)

    assert fake_cv2.captures[0].path == str(path)
    assert fake_cv2.captures[0].release_count == 1
    assert str(path) not in str(exc_info.value)


@pytest.mark.tc("AVW-18")
@pytest.mark.parametrize("fps", [0.0, -1.0, math.nan, math.inf])
def test_open_source_with_invalid_fps_raises_decode_error(fake_cv2: FakeCv2, tmp_path: Path, fps: float) -> None:
    fake_cv2.fps = fps
    path = tmp_path / "source.mp4"

    with pytest.raises(VideoDecodeError) as exc_info:
        OpenCvCodec().open_source(path)

    assert fake_cv2.captures[0].release_count == 1
    assert str(path) not in str(exc_info.value)


@pytest.mark.tc("AVW-18")
def test_open_source_with_valid_video_yields_frames_and_releases(fake_cv2: FakeCv2, tmp_path: Path) -> None:
    first, second = np.zeros((2, 2, 3), dtype=np.uint8), np.ones((2, 2, 3), dtype=np.uint8)
    fake_cv2.frames = [first, second]

    source = OpenCvCodec().open_source(tmp_path / "source.mp4")
    frames = list(source.frames())

    assert source.fps == 30.0
    assert isinstance(source.fps, float)
    assert (source.width, source.height) == (640, 480)
    assert len(frames) == 2
    assert frames[0] is first
    assert frames[1] is second
    assert fake_cv2.captures[0].release_count == 1


@pytest.mark.tc("AVW-18")
def test_open_sink_writes_frames_and_releases_on_close(fake_cv2: FakeCv2, tmp_path: Path) -> None:
    path = tmp_path / "result.mp4"
    first, second = np.zeros((2, 2, 3), dtype=np.uint8), np.ones((2, 2, 3), dtype=np.uint8)

    sink = OpenCvCodec().open_sink(path, 30.0, (640, 480))
    sink.write(first)
    sink.write(second)
    writer = fake_cv2.writers[0]
    assert writer.release_count == 0
    sink.close()

    assert fake_cv2.calls_of("VideoWriter_fourcc") == [("m", "p", "4", "v")]
    assert writer.args == (str(path), FOURCC, 30.0, (640, 480))
    assert len(writer.written) == 2
    assert writer.written[0] is first
    assert writer.written[1] is second
    assert writer.release_count == 1


@pytest.mark.tc("AVW-18")
def test_open_sink_unopened_writer_raises_encode_error(fake_cv2: FakeCv2, tmp_path: Path) -> None:
    fake_cv2.is_writer_opened = False
    path = tmp_path / "result.mp4"

    with pytest.raises(VideoEncodeError) as exc_info:
        OpenCvCodec().open_sink(path, 30.0, (640, 480))

    assert str(path) not in str(exc_info.value)


@pytest.mark.tc("AVW-18")
def test_draw_segments_colors_violation_red_normal_green_and_writes_rep_count(fake_cv2: FakeCv2) -> None:
    frame = np.zeros((10, 10, 3), dtype=np.uint8)
    segments = [Segment((1, 2), (3, 4), True), Segment((5, 6), (7, 8), False)]

    drawn = OpenCvCodec().draw(frame, segments, 3)

    assert drawn is frame
    # Mỗi lời gọi rút về (vẽ đúng frame?, các tham số cần so) để so cả danh sách một lần.
    lines = [(args[0] is frame, *args[1:4]) for args in fake_cv2.calls_of("line")]
    assert lines == [(True, (1, 2), (3, 4), RED_BGR), (True, (5, 6), (7, 8), GREEN_BGR)]
    circles = [(args[0] is frame, args[1], args[3]) for args in fake_cv2.calls_of("circle")]
    assert circles == [(True, (1, 2), RED_BGR), (True, (3, 4), RED_BGR),
                       (True, (5, 6), GREEN_BGR), (True, (7, 8), GREEN_BGR)]
    texts = [(args[0] is frame, args[1], args[3]) for args in fake_cv2.calls_of("putText")]
    assert texts == [(True, "Rep: 3", fake_cv2.FONT_HERSHEY_SIMPLEX)]

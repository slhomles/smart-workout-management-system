"""Test vòng lặp worker video `app.video_worker.worker` (AVW-12, AVW-13, AVW-14, AVW-15, AVW-20).

Quy ước theo spec docs/features/ai-video-worker.md §5: backend giả qua `httpx.MockTransport`, `sleep` được tiêm vào
để ghi lại số giây chờ; `FakeCodec`/`FakeEstimator` thay OpenCV và YOLO. Token, job, byte video là dữ liệu giả lập.
"""

import json
import logging
import threading
from collections.abc import Callable, Iterator, Sequence
from pathlib import Path

import httpx
import numpy as np
import pytest

from app.video_worker import worker
from app.video_worker.backend_client import BackendClient, BackendUnavailableError, WorkerAuthError, create_backend_client
from app.video_worker.rules import PoseRules
from app.video_worker.schemas import VideoJobWorkerResult
from app.video_worker.skeleton import Segment
from app.video_worker.video_io import VideoDecodeError
from app.video_worker.worker import (
    MSG_DECODE_FAILED,
    MSG_INTERNAL,
    MSG_INVALID_RESULT,
    MSG_NO_PERSON,
    MSG_UNSUPPORTED_EXERCISE,
    Outcome,
    WorkerDeps,
    run_forever,
    run_once,
)
from tests.test_video_worker_analyzer import SEQ16, SEQ16_REP_1, SEQ16_REP_2, SQ_RULE, seq16_pose
from tests.test_video_worker_client import (
    BASE,
    CLAIM_SQ,
    OUT_MP4,
    SRC,
    UNAUTHORIZED_BODY,
    WT,
    J,
    multipart_parts,
)

RULES_T = PoseRules(version=1, min_visibility=0.5, exercises={"barbell-back-squat": SQ_RULE})
SEQ16_FEEDBACK = (
    "Đếm được 2 rep (2 rep đủ biên độ). Tempo trung bình: hạ 0,2 giây, lên 0,2 giây. "
    "Lỗi tư thế: SQUAT_BACK_ROUNDING (2 khung hình)."
)
RESULT_KEYS = {
    "model_name",
    "model_version",
    "overall_score",
    "correct_form_pct",
    "feedback_summary",
    "rep_events",
    "posture_issues",
}
SECRET_ERROR = RuntimeError("chi tiet noi bo C:/secret")
FPS = 10.0
SIZE = (640, 480)

Reply = httpx.Response | Exception


# --- Bản giả của codec, estimator và backend -------------------------------------------------------------------


class FakeSource:
    """Nguồn video giả 640×480 ở 10 fps, mỗi frame là ảnh đen."""

    def __init__(self, frame_count: int) -> None:
        self.fps = FPS
        self.width, self.height = SIZE
        self._frame_count = frame_count

    def frames(self) -> Iterator[np.ndarray]:
        for _ in range(self._frame_count):
            yield np.zeros((480, 640, 3), np.uint8)


class FakeSink:
    """Sink giả: đếm số frame ghi, `close()` ghi `OUT_MP4` vào path."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.write_count = 0

    def write(self, frame: np.ndarray) -> None:
        self.write_count += 1

    def close(self) -> None:
        self.path.write_bytes(OUT_MP4)


class FakeCodec:
    """Codec giả: ghi lại byte nguồn đã đọc, tham số mở sink và các lần vẽ."""

    def __init__(self, frame_count: int, open_error: Exception | None = None) -> None:
        self.frame_count = frame_count
        self.open_error = open_error
        self.source_bytes: list[bytes] = []
        self.sink_args: list[tuple[float, tuple[int, int]]] = []
        self.sinks: list[FakeSink] = []
        self.drawn: list[tuple[Sequence[Segment], int]] = []

    def open_source(self, path: Path) -> FakeSource:
        self.source_bytes.append(Path(path).read_bytes())
        if self.open_error is not None:
            raise self.open_error
        return FakeSource(self.frame_count)

    def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> FakeSink:
        self.sink_args.append((fps, size))
        sink = FakeSink(path)
        self.sinks.append(sink)
        return sink

    def draw(self, frame: np.ndarray, segments: Sequence[Segment], rep_count: int) -> np.ndarray:
        self.drawn.append((segments, rep_count))
        return frame


class FakeEstimator:
    """`predict` trả lần lượt từng pose của kịch bản và đếm số lần gọi."""

    def __init__(self, poses: list[np.ndarray | None]) -> None:
        self.poses = poses
        self.call_count = 0

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        self.call_count += 1
        return self.poses[self.call_count - 1]


class RaisingEstimator:
    """`predict` luôn ném lỗi có chi tiết nội bộ, để kiểm lỗi không lọt ra `failure`."""

    def __init__(self, error: Exception) -> None:
        self.error = error
        self.call_count = 0

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        self.call_count += 1
        raise self.error


def route_of(request: httpx.Request) -> str:
    """Tên route worker từ đoạn cuối path: `claim`, `source-video`, `result`, `failure`."""
    return request.url.path.rsplit("/", 1)[-1]


class RoutedBackend:
    """Backend giả theo route: mỗi route trả lần lượt từng phản hồi (lặp lại phản hồi cuối), ghi lại mọi request."""

    def __init__(self, routes: dict[str, list[Reply]]) -> None:
        self.routes = routes
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        route = route_of(request)
        replies = self.routes[route]
        reply = replies[min(len(self.calls(route)), len(replies)) - 1]
        if isinstance(reply, httpx.TransportError):
            raise type(reply)(str(reply), request=request)
        assert isinstance(reply, httpx.Response)
        return reply

    def calls(self, route: str) -> list[httpx.Request]:
        return [request for request in self.requests if route_of(request) == route]

    def route_sequence(self) -> list[str]:
        return [route_of(request) for request in self.requests]


def default_routes() -> dict[str, list[Reply]]:
    return {
        "claim": [httpx.Response(200, json=CLAIM_SQ)],
        "source-video": [httpx.Response(200, content=SRC, headers={"content-type": "video/mp4"})],
        "result": [httpx.Response(200, json={"id": J, "status": "completed"})],
        "failure": [httpx.Response(200, json={"id": J, "status": "failed"})],
    }


def make_backend(overrides: dict[str, list[Reply]] | None = None) -> tuple[BackendClient, RoutedBackend, list[float]]:
    """Client gắn backend giả; `rec` ghi lại số giây chờ thay cho `time.sleep`."""
    backend = RoutedBackend({**default_routes(), **(overrides or {})})
    rec: list[float] = []
    client = create_backend_client(BASE, WT, transport=httpx.MockTransport(backend), sleep=rec.append)
    return client, backend, rec


def seq16_estimator() -> FakeEstimator:
    return FakeEstimator([seq16_pose(index) for index in range(len(SEQ16))])


def make_deps(
    tmp_path: Path,
    overrides: dict[str, list[Reply]] | None = None,
    estimator: FakeEstimator | RaisingEstimator | None = None,
    codec: FakeCodec | None = None,
) -> tuple[WorkerDeps, RoutedBackend, list[float]]:
    client, backend, rec = make_backend(overrides)
    deps = WorkerDeps(
        client,
        estimator or seq16_estimator(),
        RULES_T,
        codec or FakeCodec(len(SEQ16)),
        "worker-test",
        tmp_root=tmp_path,
    )
    return deps, backend, rec


def failure_body(backend: RoutedBackend) -> dict[str, object]:
    (request,) = backend.calls("failure")
    body = json.loads(request.content)
    assert isinstance(body, dict)
    return body


def assert_tmp_empty(tmp_path: Path) -> None:
    assert list(tmp_path.iterdir()) == []


def claim_slug(slug: str) -> list[Reply]:
    return [httpx.Response(200, json={**CLAIM_SQ, "exercise_slug": slug})]


# --- AVW-12: thành công trọn vòng -------------------------------------------------------------------------------


@pytest.mark.tc("AVW-12")
def test_run_once_job_succeeds_calls_routes_in_order_and_returns_completed(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path)

    outcome = run_once(deps)

    assert outcome == Outcome.completed
    assert backend.route_sequence() == ["claim", "source-video", "result"]
    assert backend.calls("failure") == []
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-12")
def test_run_once_job_succeeds_passes_every_frame_through_estimator_and_sink(tmp_path: Path) -> None:
    codec = FakeCodec(len(SEQ16))
    estimator = seq16_estimator()
    deps, _, _ = make_deps(tmp_path, estimator=estimator, codec=codec)

    run_once(deps)

    assert codec.source_bytes == [SRC]
    assert estimator.call_count == 16
    assert codec.sink_args == [(10.0, (640, 480))]
    assert [sink.write_count for sink in codec.sinks] == [16]
    assert [rep_count for _, rep_count in codec.drawn] == [0] * 9 + [1] * 5 + [2] * 2


@pytest.mark.tc("AVW-12")
def test_run_once_job_succeeds_submits_video_and_analysis_result(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path)

    run_once(deps)

    (request,) = backend.calls("result")
    parts = multipart_parts(request)
    assert parts["video"][1] == OUT_MP4
    result = json.loads(parts["result"][1])
    assert set(result) == RESULT_KEYS
    assert result["model_name"] == "yolov8_pose"
    assert result["model_version"] == "8.2.0"
    assert result["overall_score"] == 92.86
    assert result["correct_form_pct"] == 85.71
    assert result["feedback_summary"] == SEQ16_FEEDBACK
    assert result["rep_events"] == [SEQ16_REP_1, SEQ16_REP_2]
    VideoJobWorkerResult.model_validate(result)
    assert_tmp_empty(tmp_path)


# --- AVW-13: các nhánh báo failure và bỏ qua --------------------------------------------------------------------


@pytest.mark.tc("AVW-13")
def test_run_once_no_job_returns_idle(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, {"claim": [httpx.Response(204)]})

    assert run_once(deps) == Outcome.idle
    assert len(backend.requests) == 1
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-13")
def test_run_once_unsupported_exercise_reports_failure_without_download(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, {"claim": claim_slug("goblet-squat")})

    assert run_once(deps) == Outcome.failed
    assert failure_body(backend) == {"error_message": "Bài tập này chưa hỗ trợ phân tích video bằng AI"}
    assert backend.route_sequence() == ["claim", "failure"]
    assert isinstance(deps.estimator, FakeEstimator)
    assert deps.estimator.call_count == 0
    assert_tmp_empty(tmp_path)


AnalysisCase = Callable[[], tuple[FakeCodec, FakeEstimator]]


@pytest.mark.tc("AVW-13")
@pytest.mark.parametrize(
    ("make_fakes", "expected_message"),
    [
        (lambda: (FakeCodec(16, open_error=VideoDecodeError("x")), seq16_estimator()), "Không giải mã được video"),
        (lambda: (FakeCodec(0), seq16_estimator()), "Không giải mã được video"),
        (lambda: (FakeCodec(16), FakeEstimator([None] * 16)), "Không phát hiện người trong video"),
    ],
    ids=["decode-error", "zero-frames", "no-person"],
)
def test_run_once_analysis_problem_reports_fixed_failure_message(
    tmp_path: Path, make_fakes: AnalysisCase, expected_message: str
) -> None:
    codec, estimator = make_fakes()
    deps, backend, _ = make_deps(tmp_path, estimator=estimator, codec=codec)

    assert run_once(deps) == Outcome.failed
    assert failure_body(backend) == {"error_message": expected_message}
    assert backend.route_sequence() == ["claim", "source-video", "failure"]
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-13", "AVW-14")
def test_failure_messages_match_spec_constants() -> None:
    assert MSG_UNSUPPORTED_EXERCISE == "Bài tập này chưa hỗ trợ phân tích video bằng AI"
    assert MSG_DECODE_FAILED == "Không giải mã được video"
    assert MSG_NO_PERSON == "Không phát hiện người trong video"
    assert MSG_INVALID_RESULT == "Kết quả phân tích không hợp lệ"
    assert MSG_INTERNAL == "Lỗi xử lý video, vui lòng thử lại"


@pytest.mark.tc("AVW-13")
def test_run_once_estimator_crashes_reports_internal_failure_without_details(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, estimator=RaisingEstimator(SECRET_ERROR))

    assert run_once(deps) == Outcome.failed
    assert failure_body(backend) == {"error_message": "Lỗi xử lý video, vui lòng thử lại"}
    assert backend.route_sequence() == ["claim", "source-video", "failure"]
    for request in backend.requests:
        body = request.content.decode("utf-8", errors="replace")
        assert "secret" not in body
        assert "RuntimeError" not in body
        assert "Traceback" not in body
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-13")
def test_run_once_source_video_conflict_returns_skipped(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, {"source-video": [httpx.Response(409)]})

    assert run_once(deps) == Outcome.skipped
    assert backend.route_sequence() == ["claim", "source-video"]
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-13")
def test_run_once_unsupported_exercise_failure_conflict_returns_skipped(tmp_path: Path) -> None:
    overrides: dict[str, list[Reply]] = {"claim": claim_slug("goblet-squat"), "failure": [httpx.Response(409)]}
    deps, backend, _ = make_deps(tmp_path, overrides)

    assert run_once(deps) == Outcome.skipped
    assert backend.route_sequence() == ["claim", "failure"]
    assert_tmp_empty(tmp_path)


# --- AVW-14: lỗi khi báo kết quả --------------------------------------------------------------------------------


@pytest.mark.tc("AVW-14")
def test_run_once_result_rejected_reports_invalid_result_failure(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, {"result": [httpx.Response(422)]})

    assert run_once(deps) == Outcome.failed
    assert failure_body(backend) == {"error_message": "Kết quả phân tích không hợp lệ"}
    assert backend.route_sequence() == ["claim", "source-video", "result", "failure"]
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-14")
def test_run_once_result_conflict_returns_skipped_without_failure(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, {"result": [httpx.Response(409)]})

    assert run_once(deps) == Outcome.skipped
    assert backend.calls("failure") == []
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-14")
def test_run_once_result_network_down_returns_unreported_after_retries(tmp_path: Path) -> None:
    deps, backend, rec = make_deps(tmp_path, {"result": [httpx.ConnectError("down")]})

    assert run_once(deps) == Outcome.unreported
    assert len(backend.calls("result")) == 4
    assert rec == [2, 4, 8]
    assert backend.calls("failure") == []
    assert_tmp_empty(tmp_path)


@pytest.mark.tc("AVW-14")
def test_run_once_result_unauthorized_raises_worker_auth_error(tmp_path: Path) -> None:
    deps, backend, _ = make_deps(tmp_path, {"result": [httpx.Response(401, json=UNAUTHORIZED_BODY)]})

    with pytest.raises(WorkerAuthError):
        run_once(deps)

    assert backend.calls("failure") == []
    assert_tmp_empty(tmp_path)


# --- AVW-15: run_forever ----------------------------------------------------------------------------------------


class RecordingStop(threading.Event):
    """`threading.Event` có `wait` được bọc: ghi lại tham số vào `events`, không chờ thật."""

    def __init__(self, events: list[tuple[str, object]]) -> None:
        super().__init__()
        self.events = events

    def wait(self, timeout: float | None = None) -> bool:
        self.events.append(("wait", timeout))
        return self.is_set()


def scripted_run_once(
    script: list[Outcome | Exception], stop: RecordingStop
) -> Callable[[WorkerDeps], Outcome]:
    """`run_once` giả trả hoặc ném lần lượt theo `script`; set `stop` ở lần gọi cuối của kịch bản."""

    def fake_run_once(deps: WorkerDeps) -> Outcome:
        call_no = sum(1 for name, _ in stop.events if name == "run_once") + 1
        stop.events.append(("run_once", call_no))
        if call_no == len(script):
            stop.set()
        step = script[call_no - 1]
        if isinstance(step, Exception):
            raise step
        return step

    return fake_run_once


@pytest.mark.tc("AVW-15")
def test_run_forever_waits_only_after_idle_or_backend_error(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    events: list[tuple[str, object]] = []
    stop = RecordingStop(events)
    script: list[Outcome | Exception] = [
        Outcome.idle, Outcome.completed, BackendUnavailableError(), Outcome.skipped, Outcome.idle,
    ]
    monkeypatch.setattr(worker, "run_once", scripted_run_once(script, stop))
    deps, _, _ = make_deps(tmp_path)

    run_forever(deps, stop, 5.0)

    assert events == [
        ("run_once", 1), ("wait", 5.0),
        ("run_once", 2),
        ("run_once", 3), ("wait", 5.0),
        ("run_once", 4),
        ("run_once", 5), ("wait", 5.0),
    ]


@pytest.mark.tc("AVW-15")
def test_run_forever_auth_error_propagates_after_first_call(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    events: list[tuple[str, object]] = []
    stop = RecordingStop(events)
    monkeypatch.setattr(worker, "run_once", scripted_run_once([WorkerAuthError(), Outcome.idle], stop))
    deps, _, _ = make_deps(tmp_path)

    with pytest.raises(WorkerAuthError):
        run_forever(deps, stop, 5.0)

    assert events == [("run_once", 1)]


# --- AVW-20: log không lộ bí mật và dữ liệu ---------------------------------------------------------------------


def scenario_success(tmp_path: Path) -> WorkerDeps:
    return make_deps(tmp_path)[0]


def scenario_estimator_crash(tmp_path: Path) -> WorkerDeps:
    return make_deps(tmp_path, estimator=RaisingEstimator(SECRET_ERROR))[0]


def scenario_result_network_down(tmp_path: Path) -> WorkerDeps:
    return make_deps(tmp_path, {"result": [httpx.ConnectError("down")]})[0]


def assert_log_has_no_secrets(caplog: pytest.LogCaptureFixture) -> None:
    for forbidden in (WT, repr(SRC), repr(OUT_MP4), "ftypisom"):
        assert forbidden not in caplog.text


def assert_log_has_job_outcome(caplog: pytest.LogCaptureFixture, outcome: Outcome) -> None:
    messages = [record.getMessage() for record in caplog.records]
    assert any(J in message and outcome.value in message for message in messages)


@pytest.mark.tc("AVW-20")
@pytest.mark.parametrize(
    ("make_scenario", "expected_outcome"),
    [
        (scenario_success, Outcome.completed),
        (scenario_estimator_crash, Outcome.failed),
        (scenario_result_network_down, Outcome.unreported),
    ],
    ids=["avw-12", "avw-13f", "avw-14c"],
)
def test_run_once_logs_job_outcome_without_secrets_or_video_bytes(
    caplog: pytest.LogCaptureFixture,
    tmp_path: Path,
    make_scenario: Callable[[Path], WorkerDeps],
    expected_outcome: Outcome,
) -> None:
    caplog.set_level(logging.DEBUG)
    deps = make_scenario(tmp_path)

    assert run_once(deps) == expected_outcome

    assert_log_has_no_secrets(caplog)
    assert_log_has_job_outcome(caplog, expected_outcome)


@pytest.mark.tc("AVW-20")
def test_run_once_result_unreported_logs_warning(caplog: pytest.LogCaptureFixture, tmp_path: Path) -> None:
    caplog.set_level(logging.DEBUG)
    deps = scenario_result_network_down(tmp_path)

    assert run_once(deps) == Outcome.unreported

    assert any(record.levelno >= logging.WARNING for record in caplog.records)
    unreported = [record for record in caplog.records if J in record.getMessage() and "unreported" in record.getMessage()]
    assert [record.levelno for record in unreported] == [logging.WARNING]

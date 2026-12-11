"""Test client backend của worker video (AVW-10, AVW-11) và hợp đồng `schemas.py` với backend (AVW-19).

Quy ước theo spec docs/features/ai-video-worker.md §5: backend giả qua `httpx.MockTransport`, `sleep` được tiêm vào
để ghi lại số giây chờ (không ngủ thật). Token, job và byte video chỉ là dữ liệu giả lập.
"""

import ast
import copy
import json
import re
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pydantic
import pytest

from app.video_worker.backend_client import (
    BackendClient,
    BackendUnavailableError,
    JobGoneError,
    ResultRejectedError,
    WorkerAuthError,
    create_backend_client,
)
from app.video_worker.schemas import ClaimedJob, RepEventInput, VideoJobWorkerResult, WorkerPostureIssue

WT = "wt-test-" + "a" * 40
BASE = "http://backend.test"
J = "3f1c2a4e-6b1d-4c3a-9e57-2d4b6f8a1c03"
CLAIM_SQ = {
    "job_id": J,
    "set_id": 1024,
    "exercise_id": 10,
    "exercise_slug": "barbell-back-squat",
    "attempt_count": 1,
    "source_video_content_type": "video/mp4",
}
SRC = b"\x00\x00\x00\x18ftypisom" + bytes(range(256))
OUT_MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 100
JOBS_URL = f"{BASE}/api/v1/ai/video-jobs"
UNAUTHORIZED_BODY = {
    "error": {"code": "unauthorized", "message": "Sai token worker", "details": [], "request_id": "req_0a1b2c3d"}
}
REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_SCHEMAS = REPO_ROOT / "backend" / "app" / "schemas"

# Gõ lại `_SAMPLE_WORKER_RESULT` của backend/app/schemas/video_job.py (spec AVW-19 b).
SAMPLE_WORKER_RESULT: dict[str, Any] = {
    "model_name": "yolov8_pose",
    "model_version": "8.2.1",
    "overall_score": 85,
    "correct_form_pct": 90,
    "feedback_summary": "Tempo đều, hạ chậm 3 giây",
    "rep_events": [
        {"rep_no": 1, "start_offset_ms": 0, "eccentric_ms": 3000, "pause_bottom_ms": 200,
         "concentric_ms": 1000, "pause_top_ms": 300, "min_joint_angle_deg": 78.5,
         "max_joint_angle_deg": 172.0, "is_full_rom": True},
        {"rep_no": 2, "start_offset_ms": 4600, "eccentric_ms": 2900, "pause_bottom_ms": 100,
         "concentric_ms": 1100, "pause_top_ms": 300, "min_joint_angle_deg": 80.0,
         "max_joint_angle_deg": 171.0, "is_full_rom": True},
    ],
}

Reply = httpx.Response | Exception


class FakeBackend:
    """Backend giả: trả lần lượt từng phản hồi (lặp lại phản hồi cuối) và ghi lại mọi request."""

    def __init__(self, replies: list[Reply]) -> None:
        self.replies = replies
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        reply = self.replies[min(len(self.requests), len(self.replies)) - 1]
        if isinstance(reply, httpx.TransportError):
            raise type(reply)(str(reply), request=request)
        assert isinstance(reply, httpx.Response)
        return reply


def make_client(replies: list[Reply]) -> tuple[BackendClient, FakeBackend, list[float]]:
    """Client gắn backend giả; `rec` ghi lại số giây chờ thay cho `time.sleep`."""
    backend = FakeBackend(replies)
    rec: list[float] = []
    client = create_backend_client(BASE, WT, transport=httpx.MockTransport(backend), sleep=rec.append)
    return client, backend, rec


def make_result() -> VideoJobWorkerResult:
    """Một `VideoJobWorkerResult` hợp lệ có 1 rep."""
    return VideoJobWorkerResult.model_validate({
        "model_name": "yolov8_pose",
        "model_version": "8.2.0",
        "overall_score": 92.86,
        "correct_form_pct": 85.71,
        "feedback_summary": "Đếm được 1 rep (1 rep đủ biên độ).",
        "rep_events": [SAMPLE_WORKER_RESULT["rep_events"][0]],
    })


def multipart_parts(request: httpx.Request) -> dict[str, tuple[str, bytes]]:
    """Tách body multipart thành `{name: (header của part, nội dung byte)}`."""
    boundary = request.headers["content-type"].split("boundary=")[1].encode()
    parts: dict[str, tuple[str, bytes]] = {}
    for chunk in request.content.split(b"--" + boundary)[1:-1]:
        head, _, content = chunk.removeprefix(b"\r\n").partition(b"\r\n\r\n")
        headers = head.decode()
        match = re.search(r'\bname="([^"]+)"', headers)
        assert match is not None
        parts[match.group(1)] = (headers, content.removesuffix(b"\r\n"))
    return parts


def assert_token_on_every_request(backend: FakeBackend) -> None:
    assert backend.requests
    assert all(request.headers["X-Worker-Token"] == WT for request in backend.requests)


# --- AVW-10: claim ---
def assert_claim_request(backend: FakeBackend) -> None:
    assert len(backend.requests) == 1
    request = backend.requests[0]
    assert request.method == "POST"
    assert str(request.url) == f"{JOBS_URL}/claim"
    assert request.headers["X-Worker-Token"] == WT
    assert json.loads(request.content) == {"worker_id": "worker-test"}


@pytest.mark.tc("AVW-10")
def test_claim_job_available_returns_claimed_job() -> None:
    client, backend, rec = make_client([httpx.Response(200, json=CLAIM_SQ)])

    job = client.claim("worker-test")

    assert isinstance(job, ClaimedJob)
    assert job.job_id == uuid.UUID(J)
    assert job.exercise_slug == "barbell-back-squat"
    assert job.set_id == 1024
    assert_claim_request(backend)
    assert rec == []


@pytest.mark.tc("AVW-10")
def test_claim_queue_empty_returns_none() -> None:
    client, backend, rec = make_client([httpx.Response(204)])

    assert client.claim("worker-test") is None
    assert_claim_request(backend)
    assert rec == []


@pytest.mark.tc("AVW-10")
def test_claim_unauthorized_raises_worker_auth_error() -> None:
    client, backend, rec = make_client([httpx.Response(401, json=UNAUTHORIZED_BODY)])

    with pytest.raises(WorkerAuthError) as exc_info:
        client.claim("worker-test")

    assert WT not in str(exc_info.value)
    assert_claim_request(backend)
    assert rec == []


@pytest.mark.tc("AVW-10")
def test_claim_connect_error_raises_unavailable_without_retry() -> None:
    client, backend, rec = make_client([httpx.ConnectError("mat ket noi")])

    with pytest.raises(BackendUnavailableError):
        client.claim("worker-test")

    assert_claim_request(backend)
    assert rec == []


@pytest.mark.tc("AVW-10")
def test_claim_server_error_raises_unavailable_without_retry() -> None:
    client, backend, rec = make_client([httpx.Response(503)])

    with pytest.raises(BackendUnavailableError):
        client.claim("worker-test")

    assert_claim_request(backend)
    assert rec == []


@pytest.mark.tc("AVW-10")
@pytest.mark.parametrize(
    "reply",
    [httpx.Response(200, json={"job_id": "abc"}), httpx.Response(200, content=b"{khong-json")],
    ids=["wrong_schema", "not_json"],
)
def test_claim_invalid_body_raises_unavailable(reply: httpx.Response) -> None:
    client, backend, rec = make_client([reply])

    with pytest.raises(BackendUnavailableError):
        client.claim("worker-test")

    assert_claim_request(backend)
    assert rec == []


# --- AVW-11: thử lại và phân loại status ---
@pytest.fixture
def video_path(tmp_path: Path) -> Path:
    path = tmp_path / "out.mp4"
    path.write_bytes(OUT_MP4)
    return path


@pytest.mark.tc("AVW-11")
def test_submit_result_two_connect_errors_retries_then_succeeds(video_path: Path) -> None:
    result = make_result()
    connect_error = httpx.ConnectError("mat ket noi")
    client, backend, rec = make_client([connect_error, connect_error, httpx.Response(200, json={"id": J})])

    client.submit_result(J, video_path, result)

    assert len(backend.requests) == 3
    assert rec == [2, 4]
    for request in backend.requests:
        assert request.method == "POST"
        assert str(request.url) == f"{JOBS_URL}/{J}/result"
        parts = multipart_parts(request)
        video_headers, video_content = parts["video"]
        assert 'filename="result.mp4"' in video_headers
        assert "Content-Type: video/mp4" in video_headers
        assert video_content == OUT_MP4
        assert json.loads(parts["result"][1]) == result.model_dump(mode="json")
    assert_token_on_every_request(backend)


@pytest.mark.tc("AVW-11")
def test_submit_result_server_always_503_raises_unavailable_after_retries(video_path: Path) -> None:
    client, backend, rec = make_client([httpx.Response(503)])

    with pytest.raises(BackendUnavailableError):
        client.submit_result(J, video_path, make_result())

    assert len(backend.requests) == 4
    assert rec == [2, 4, 8]
    assert_token_on_every_request(backend)


@pytest.mark.tc("AVW-11")
@pytest.mark.parametrize(
    ("status", "error_type"),
    [(409, JobGoneError), (404, JobGoneError), (422, ResultRejectedError), (401, WorkerAuthError)],
)
def test_submit_result_client_error_status_raises_without_retry(
    video_path: Path, status: int, error_type: type[Exception]
) -> None:
    client, backend, rec = make_client([httpx.Response(status, json=UNAUTHORIZED_BODY)])

    with pytest.raises(error_type) as exc_info:
        client.submit_result(J, video_path, make_result())

    assert WT not in str(exc_info.value)
    assert len(backend.requests) == 1
    assert rec == []
    assert_token_on_every_request(backend)


@pytest.mark.tc("AVW-11")
def test_download_source_read_timeout_retries_then_writes_file(tmp_path: Path) -> None:
    dest = tmp_path / "source.mp4"
    replies: list[Reply] = [
        httpx.ReadTimeout("het gio"),
        httpx.Response(200, content=SRC, headers={"Content-Type": "video/mp4"}),
    ]
    client, backend, rec = make_client(replies)

    client.download_source(J, dest)

    assert dest.read_bytes() == SRC
    assert rec == [2]
    assert len(backend.requests) == 2
    assert all(request.method == "GET" for request in backend.requests)
    assert all(str(request.url) == f"{JOBS_URL}/{J}/source-video" for request in backend.requests)
    assert_token_on_every_request(backend)


@pytest.mark.tc("AVW-11")
def test_download_source_conflict_raises_job_gone(tmp_path: Path) -> None:
    client, backend, rec = make_client([httpx.Response(409)])

    with pytest.raises(JobGoneError):
        client.download_source(J, tmp_path / "source.mp4")

    assert len(backend.requests) == 1
    assert rec == []
    assert_token_on_every_request(backend)


@pytest.mark.tc("AVW-11")
def test_submit_failure_bad_gateway_retries_then_succeeds() -> None:
    client, backend, rec = make_client([httpx.Response(502), httpx.Response(200, json={"id": J})])

    client.submit_failure(J, "x")

    assert rec == [2]
    assert len(backend.requests) == 2
    for request in backend.requests:
        assert request.method == "POST"
        assert str(request.url) == f"{JOBS_URL}/{J}/failure"
        assert json.loads(request.content) == {"error_message": "x"}
    assert_token_on_every_request(backend)


@pytest.mark.tc("AVW-11")
def test_submit_failure_uuid_job_id_builds_same_path() -> None:
    client, backend, _ = make_client([httpx.Response(200, json={"id": J})])

    client.submit_failure(uuid.UUID(J), "x")

    assert str(backend.requests[0].url) == f"{JOBS_URL}/{J}/failure"


# --- AVW-19: hợp đồng với backend ---
def backend_field_names(file_name: str, class_name: str) -> set[str]:
    """Tên field có annotation trong thân lớp `class_name` của file schema backend."""
    tree = ast.parse((BACKEND_SCHEMAS / file_name).read_text("utf-8"))
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name == class_name:
            return {
                item.target.id
                for item in node.body
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name)
            }
    raise AssertionError(f"Không thấy lớp {class_name} trong {file_name}")


@pytest.mark.tc("AVW-19")
@pytest.mark.parametrize(
    ("model", "file_name", "class_name"),
    [
        (VideoJobWorkerResult, "video_job.py", "VideoJobWorkerResult"),
        (WorkerPostureIssue, "video_job.py", "WorkerPostureIssue"),
        (ClaimedJob, "video_job.py", "ClaimedVideoJobResponse"),
        (RepEventInput, "workout.py", "RepEventInput"),
    ],
    ids=["worker_result", "posture_issue", "claimed_job", "rep_event"],
)
def test_schema_fields_match_backend_class_same_set(
    model: type[pydantic.BaseModel], file_name: str, class_name: str
) -> None:
    backend_fields = backend_field_names(file_name, class_name)

    assert backend_fields
    assert set(model.model_fields) == backend_fields


@pytest.mark.tc("AVW-19")
def test_worker_result_backend_sample_is_valid() -> None:
    result = VideoJobWorkerResult.model_validate(SAMPLE_WORKER_RESULT)

    assert [rep.rep_no for rep in result.rep_events] == [1, 2]
    assert result.overall_score == 85


def set_overall_score(sample: dict[str, Any]) -> None:
    sample["overall_score"] = 101


def set_correct_form_pct(sample: dict[str, Any]) -> None:
    sample["correct_form_pct"] = -1


def set_long_feedback(sample: dict[str, Any]) -> None:
    sample["feedback_summary"] = "a" * 2001


def set_long_model_version(sample: dict[str, Any]) -> None:
    sample["model_version"] = "v" * 51


def set_rep_gap(sample: dict[str, Any]) -> None:
    sample["rep_events"][1]["rep_no"] = 3


def set_max_below_min(sample: dict[str, Any]) -> None:
    sample["rep_events"][0].update(min_joint_angle_deg=120, max_joint_angle_deg=90)


def set_negative_eccentric(sample: dict[str, Any]) -> None:
    sample["rep_events"][0]["eccentric_ms"] = -1


@pytest.mark.tc("AVW-19")
@pytest.mark.parametrize(
    "mutate",
    [
        set_overall_score,
        set_correct_form_pct,
        set_long_feedback,
        set_long_model_version,
        set_rep_gap,
        set_max_below_min,
        set_negative_eccentric,
    ],
)
def test_worker_result_invalid_value_raises_validation_error(mutate: Callable[[dict[str, Any]], None]) -> None:
    sample = copy.deepcopy(SAMPLE_WORKER_RESULT)
    mutate(sample)

    with pytest.raises(pydantic.ValidationError):
        VideoJobWorkerResult.model_validate(sample)

"""Integration test cho luồng upload video quay sẵn, tạo job độc lập, chi tiết tempo/lỗi tư thế và phát result.mp4."""

import json
import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings

MEDIA_VIDEOS_URL = "/api/v1/media/videos"
MEDIA_URL = "/api/v1/media"
JOBS_URL = "/api/v1/ai/video-jobs"
WORKER_TOKEN = "wt-integration-test-" + "x" * 32
SAMPLE_MP4 = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2mp41" + b"\x00" * 128
RESULT_MP4 = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x01" * 160


@pytest.fixture
def local_video_storage(tmp_path: Any, monkeypatch: Any) -> Any:
    settings = get_settings()
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "AI_WORKER_TOKEN", WORKER_TOKEN)
    return tmp_path


async def _exercise_id_by_slug(db: AsyncSession, slug: str) -> int:
    found = await db.scalar(
        text("SELECT id FROM catalog.exercises WHERE slug = :slug AND deleted_at IS NULL"),
        {"slug": slug},
    )
    assert found is not None, slug
    return int(found)


def _worker_result_payload() -> dict[str, Any]:
    return {
        "model_name": "yolov8_pose",
        "model_version": "8.2.1",
        "overall_score": 84.5,
        "correct_form_pct": 88.0,
        "feedback_summary": "Đếm được 2 rep. Chú ý giữ thẳng lưng ở rep 2.",
        "rep_events": [
            {
                "rep_no": 1,
                "start_offset_ms": 500,
                "eccentric_ms": 2200,
                "pause_bottom_ms": 200,
                "concentric_ms": 1000,
                "pause_top_ms": 300,
                "min_joint_angle_deg": 82.0,
                "max_joint_angle_deg": 170.0,
                "is_full_rom": True,
            },
            {
                "rep_no": 2,
                "start_offset_ms": 4300,
                "eccentric_ms": 2000,
                "pause_bottom_ms": 100,
                "concentric_ms": 1100,
                "pause_top_ms": 200,
                "min_joint_angle_deg": 105.0,
                "max_joint_angle_deg": 168.0,
                "is_full_rom": False,
            },
        ],
        "posture_issues": [
            {
                "mistake_code": "SQUAT_BACK_ROUNDING",
                "rep_no": 2,
                "offset_ms": 5200,
                "frame_index": 156,
                "severity": "critical",
                "measured_angle_deg": 35.5,
            },
            {
                "mistake_code": "UNKNOWN_EXTRA_CODE",
                "rep_no": 2,
                "offset_ms": 5300,
                "frame_index": 159,
                "severity": "info",
                "measured_angle_deg": None,
            },
        ],
    }


@pytest.mark.asyncio
async def test_upload_video_rejects_non_mp4_file(
    client: AsyncClient, auth_headers: Any, local_video_storage: Any
) -> None:
    demo_headers = await auth_headers("demo")
    resp = await client.post(
        MEDIA_VIDEOS_URL,
        headers=demo_headers,
        files={"file": ("not-video.txt", b"hello world plain text", "video/mp4")},
    )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"


@pytest.mark.asyncio
async def test_standalone_upload_worker_result_detail_and_result_video_access(
    client: AsyncClient,
    db: AsyncSession,
    auth_headers: Any,
    local_video_storage: Any,
) -> None:
    demo_headers = await auth_headers("demo")
    power_headers = await auth_headers("power")
    squat_id = await _exercise_id_by_slug(db, "barbell-back-squat")

    # 1. User upload video quay sẵn
    up = await client.post(
        MEDIA_VIDEOS_URL,
        headers=demo_headers,
        files={"file": ("squat-home.mp4", SAMPLE_MP4, "video/mp4")},
    )
    assert up.status_code == 201
    source_media_id = up.json()["id"]
    assert up.headers["Location"] == f"/api/v1/media/{source_media_id}"

    # 2. Tạo job độc lập theo exercise_id (không cần tạo buổi tập thủ công trước)
    created = await client.post(
        JOBS_URL,
        headers=demo_headers,
        json={"exercise_id": squat_id, "source_video_media_id": source_media_id},
    )
    assert created.status_code == 202
    job_id = created.json()["id"]
    assert created.json()["exercise_id"] == squat_id
    assert created.headers["Location"] == f"{JOBS_URL}/{job_id}"

    # Lọc danh sách theo exercise_id
    listed = await client.get(JOBS_URL, headers=demo_headers, params={"exercise_id": squat_id})
    assert listed.status_code == 200
    assert any(item["id"] == job_id for item in listed.json()["data"])

    # 3. Worker claim và nộp kết quả kèm rep_events + posture_issues + result.mp4
    worker_headers = {"X-Worker-Token": WORKER_TOKEN}
    claimed = await client.post(f"{JOBS_URL}/claim", headers=worker_headers, json={"worker_id": "test-worker"})
    assert claimed.status_code == 200
    assert claimed.json()["job_id"] == job_id

    submitted = await client.post(
        f"{JOBS_URL}/{job_id}/result",
        headers=worker_headers,
        files={"video": ("result.mp4", RESULT_MP4, "video/mp4")},
        data={"result": json.dumps(_worker_result_payload())},
    )
    assert submitted.status_code == 200
    result_video_id = submitted.json()["result_video_media_id"]
    assert result_video_id is not None

    # 4. Chủ job xem chi tiết job: đủ tempo trung bình, rep_events và posture_issues (mã lạ được bỏ qua an toàn)
    detail = await client.get(f"{JOBS_URL}/{job_id}", headers=demo_headers)
    assert detail.status_code == 200
    body = detail.json()
    assert body["tempo"]["rep_count"] == 2
    assert body["tempo"]["full_rom_pct"] == 50.0
    assert len(body["rep_events"]) == 2
    assert len(body["posture_issues"]) == 1
    assert body["posture_issues"][0]["mistake_code"] == "SQUAT_BACK_ROUNDING"
    assert body["posture_issues"][0]["rep_no"] == 2
    assert body["posture_issues"][0]["offset_ms"] == 5200

    # 5. Chủ job xem & tua được video kết quả (Range 206), người khác bị 404
    meta = await client.get(f"{MEDIA_URL}/{result_video_id}", headers=demo_headers)
    assert meta.status_code == 200
    content = await client.get(
        f"{MEDIA_URL}/{result_video_id}/content",
        headers={**demo_headers, "Range": "bytes=0-15"},
    )
    assert content.status_code == 206
    assert content.content == RESULT_MP4[:16]
    assert content.headers["Content-Range"] == f"bytes 0-15/{len(RESULT_MP4)}"

    other = await client.get(f"{MEDIA_URL}/{result_video_id}", headers=power_headers)
    assert other.status_code == 404
    other_detail = await client.get(f"{JOBS_URL}/{job_id}", headers=power_headers)
    assert other_detail.status_code == 404
    missing = await client.get(f"{JOBS_URL}/{uuid.uuid4()}", headers=demo_headers)
    assert missing.status_code == 404

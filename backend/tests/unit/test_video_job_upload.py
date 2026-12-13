"""Unit test cho luồng upload video trực tiếp (`video_job_upload_service`) và quyền xem video kết quả (`media_service`)."""

import io
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from fastapi import UploadFile

from app.core.exceptions import DataValidationError, NotFoundError, ServiceUnavailableError
from app.models.enums import StorageProvider
from app.services import media_service, storage_service, video_job_upload_service, workout_ai_service

USER_ID = uuid.UUID("5eed0000-0000-4000-8000-000000000003")
OTHER_USER_ID = uuid.UUID("5eed0000-0000-4000-8000-000000000004")
MP4_BYTES = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"
MOV_BYTES = b"\x00\x00\x00\x14ftypqt  \x00\x00\x00\x00qt  "
WEBM_BYTES = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01"
AVI_BYTES = b"RIFF\x24\x00\x00\x00AVI LIST"


def _upload(data: bytes, filename: str = "squat.mp4") -> UploadFile:
    return UploadFile(filename=filename, file=io.BytesIO(data))


def _fake_stored(key: str = "users/u/video-jobs/a.mp4", size: int = 24) -> storage_service.StoredObject:
    return storage_service.StoredObject(
        provider=StorageProvider.S3,
        bucket="smart-workout-media",
        object_key=key,
        size_bytes=size,
        checksum_sha256="a" * 64,
    )


def _fake_job_row(set_id: int, media_id: uuid.UUID, exercise_id: int = 10) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    return {
        "id": uuid.uuid4(),
        "pose_analysis_id": uuid.uuid4(),
        "set_id": set_id,
        "session_id": uuid.uuid4(),
        "exercise_id": exercise_id,
        "exercise_name": "Barbell Back Squat",
        "status": "queued",
        "source_video_media_id": media_id,
        "result_video_media_id": None,
        "model_name": "yolov8_pose",
        "model_version": "8.2.0",
        "overall_score": None,
        "correct_form_pct": None,
        "detected_rep_count": None,
        "feedback_summary": None,
        "queued_at": now,
        "started_at": None,
        "finished_at": None,
        "analyzed_at": None,
        "created_at": now,
    }


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        (MP4_BYTES, ("video/mp4", ".mp4")),
        (MOV_BYTES, ("video/quicktime", ".mov")),
        (WEBM_BYTES, ("video/webm", ".webm")),
        (AVI_BYTES, ("video/x-msvideo", ".avi")),
        (b"\x89PNG\r\n\x1a\nfake-png", None),
        (b"not-a-video", None),
    ],
)
def test_detect_video_format_magic_bytes(payload: bytes, expected: tuple[str, str] | None) -> None:
    assert video_job_upload_service._detect_video_format(payload) == expected


@pytest.mark.asyncio
async def test_upload_rejects_missing_or_ambiguous_target() -> None:
    db = AsyncMock()
    with pytest.raises(DataValidationError):
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(MP4_BYTES))
    with pytest.raises(DataValidationError):
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(MP4_BYTES), set_id=1, exercise_id=10)


@pytest.mark.asyncio
async def test_upload_rejects_empty_invalid_and_oversized_files(monkeypatch: pytest.MonkeyPatch) -> None:
    db = AsyncMock()
    with pytest.raises(DataValidationError) as exc_empty:
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(b""), exercise_id=10)
    assert exc_empty.value.details[0].field == "file"

    with pytest.raises(DataValidationError) as exc_bad:
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(b"plain text"), exercise_id=10)
    assert exc_bad.value.details[0].code == "invalid_format"

    monkeypatch.setattr(video_job_upload_service, "MAX_UPLOAD_VIDEO_BYTES", 16)
    with pytest.raises(DataValidationError) as exc_big:
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(MP4_BYTES), exercise_id=10)
    assert exc_big.value.details[0].code == "file_too_large"


@pytest.mark.asyncio
async def test_upload_by_exercise_id_creates_quick_set_and_queues_job(monkeypatch: pytest.MonkeyPatch) -> None:
    db = AsyncMock()
    media_id = uuid.uuid4()
    analysis_id = uuid.uuid4()
    job_id = uuid.uuid4()
    ctx = workout_ai_service.OwnedSetContext(
        set_id=501,
        session_exercise_id=uuid.uuid4(),
        session_id=uuid.uuid4(),
        exercise_id=10,
        exercise_name="Barbell Back Squat",
        supports_ai_tracking=True,
    )
    row = _fake_job_row(set_id=501, media_id=media_id, exercise_id=10)
    row["id"] = job_id

    put_mock = AsyncMock(return_value=_fake_stored(size=len(MOV_BYTES)))
    monkeypatch.setattr(storage_service, "put_object", put_mock)
    monkeypatch.setattr(workout_ai_service, "validate_ai_exercise", AsyncMock(return_value={"id": 10}))
    monkeypatch.setattr(workout_ai_service, "create_quick_ai_video_set", AsyncMock(return_value=ctx))
    monkeypatch.setattr(video_job_upload_service.crud, "insert_user_video", AsyncMock(return_value=media_id))
    monkeypatch.setattr(
        video_job_upload_service.crud, "create_pose_analysis", AsyncMock(return_value=SimpleNamespace(id=analysis_id))
    )
    monkeypatch.setattr(
        video_job_upload_service.crud, "create_job", AsyncMock(return_value=SimpleNamespace(id=job_id))
    )
    monkeypatch.setattr(video_job_upload_service.crud, "get_job", AsyncMock(return_value=row))

    resp = await video_job_upload_service.upload_and_create_job(
        db, USER_ID, _upload(MOV_BYTES, filename="C:\\videos\\my_squat.mov"), exercise_id=10
    )

    assert resp.id == job_id
    assert resp.set_id == 501
    assert resp.exercise_id == 10
    assert resp.status.value == "queued"
    assert resp.source_video_media_id == media_id
    assert put_mock.await_args is not None
    assert put_mock.await_args.args[0].endswith(".mov")
    assert put_mock.await_args.args[2] == "video/quicktime"
    assert video_job_upload_service.crud.insert_user_video.await_args.args[4] == "my_squat.mov"
    db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_upload_by_set_id_rejects_unsupported_exercise_without_storing(monkeypatch: pytest.MonkeyPatch) -> None:
    db = AsyncMock()
    put_mock = AsyncMock()
    monkeypatch.setattr(storage_service, "put_object", put_mock)
    monkeypatch.setattr(
        workout_ai_service,
        "get_owned_set_context",
        AsyncMock(
            return_value=workout_ai_service.OwnedSetContext(
                set_id=77,
                session_exercise_id=uuid.uuid4(),
                session_id=uuid.uuid4(),
                exercise_id=99,
                exercise_name="Calf Raise",
                supports_ai_tracking=False,
            )
        ),
    )

    with pytest.raises(DataValidationError) as exc:
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(MP4_BYTES), set_id=77)
    assert exc.value.details[0].code == "ai_tracking_not_supported"
    put_mock.assert_not_awaited()


@pytest.mark.asyncio
async def test_upload_storage_failure_returns_503(monkeypatch: pytest.MonkeyPatch) -> None:
    db = AsyncMock()
    monkeypatch.setattr(workout_ai_service, "validate_ai_exercise", AsyncMock(return_value={"id": 10}))
    monkeypatch.setattr(storage_service, "put_object", AsyncMock(side_effect=RuntimeError("disk full")))

    with pytest.raises(ServiceUnavailableError):
        await video_job_upload_service.upload_and_create_job(db, USER_ID, _upload(MP4_BYTES), exercise_id=10)
    db.commit.assert_not_awaited()


@pytest.mark.asyncio
async def test_media_service_allows_owner_to_read_video_job_result_and_blocks_others(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = AsyncMock()
    result_media = SimpleNamespace(
        id=uuid.uuid4(),
        uploaded_by_user_id=None,
        bucket="smart-workout-media",
        object_key="ai/video-jobs/job-1/result.mp4",
        mime_type="video/mp4",
    )
    monkeypatch.setattr(media_service.crud, "get_available_media", AsyncMock(return_value=result_media))
    monkeypatch.setattr(media_service.crud, "is_progress_photo_media_of_user", AsyncMock(return_value=False))
    monkeypatch.setattr(media_service.crud, "get_catalog_reference_kinds", AsyncMock(return_value=set()))

    async def _is_owner(_db: Any, _mid: uuid.UUID, uid: uuid.UUID) -> bool:
        return uid == USER_ID

    monkeypatch.setattr(media_service.crud, "is_video_job_result_media_of_user", _is_owner)

    allowed = await media_service.get_accessible_media(db, USER_ID, result_media.id)
    assert allowed is result_media

    with pytest.raises(NotFoundError):
        await media_service.get_accessible_media(db, OTHER_USER_ID, result_media.id)

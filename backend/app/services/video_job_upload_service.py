"""Nghiệp vụ upload video trực tiếp và tạo job phân tích tư thế (`/ai/video-jobs/upload`).

Hỗ trợ hai chế độ trong một request:
- Truyền `set_id`: gắn video vào hiệp tập đã tồn tại của user (từ màn buổi tập `/workout/video/{setId}`).
- Truyền `exercise_id`: tự tạo buổi nhanh (trạng thái `completed`, không xung đột buổi đang tập) + 1 hiệp
  cho bài tập hỗ trợ AI rồi đưa video vào hàng đợi `queued` cho worker YOLOv8n-Pose v2 xử lý.
"""

import logging
import uuid
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import DataValidationError, ServiceUnavailableError
from app.crud import video_job as crud
from app.schemas.base import ErrorDetail
from app.schemas.video_job import VideoJobResponse
from app.services import storage_service, workout_ai_service
from app.services.video_job_service import DEFAULT_MODEL_NAME, DEFAULT_MODEL_VERSION

logger = logging.getLogger(__name__)

MAX_UPLOAD_VIDEO_BYTES = 100 * 1024 * 1024  # 100 MiB
MAX_FILENAME_LEN = 255
_MP4_BOX_TYPE = b"ftyp"
_QT_BRAND = b"qt  "
_EBML_MAGIC = b"\x1a\x45\xdf\xa3"
_RIFF_MAGIC = b"RIFF"
_AVI_TAG = b"AVI "


def _detect_video_format(data: bytes) -> tuple[str, str] | None:
    """Nhận diện định dạng video qua chữ ký byte thật (không tin Content-Type từ client)."""
    if len(data) >= 12 and data[4:8] == _MP4_BOX_TYPE:
        if data[8:12] == _QT_BRAND:
            return "video/quicktime", ".mov"
        return "video/mp4", ".mp4"
    if len(data) >= 4 and data[:4] == _EBML_MAGIC:
        return "video/webm", ".webm"
    if len(data) >= 12 and data[:4] == _RIFF_MAGIC and data[8:12] == _AVI_TAG:
        return "video/x-msvideo", ".avi"
    return None


def _invalid_file(message: str, code: str = "value_error") -> DataValidationError:
    return DataValidationError([ErrorDetail(field="file", message=message, code=code)])


def _safe_filename(raw_name: str | None) -> str | None:
    if not raw_name:
        return None
    cleaned = Path(raw_name.replace("\\", "/")).name.strip()
    return cleaned[:MAX_FILENAME_LEN] or None


def _validate_target_args(set_id: int | None, exercise_id: int | None) -> None:
    if (set_id is None) == (exercise_id is None):
        raise DataValidationError(
            [
                ErrorDetail(
                    field="exercise_id",
                    message="Cần truyền đúng một trong hai tham số: set_id hoặc exercise_id",
                    code="value_error",
                )
            ]
        )


async def _read_and_validate_video(video: UploadFile) -> tuple[bytes, str, str]:
    """Đọc tối đa MAX + 1 byte để chặn file vượt ngưỡng mà không làm đầy bộ nhớ."""
    data = await video.read(MAX_UPLOAD_VIDEO_BYTES + 1)
    if not data:
        raise _invalid_file("File video trống")
    if len(data) > MAX_UPLOAD_VIDEO_BYTES:
        raise _invalid_file("Video vượt quá giới hạn tối đa 100 MB", code="file_too_large")
    detected = _detect_video_format(data)
    if detected is None:
        raise _invalid_file("Định dạng video không hợp lệ (hỗ trợ MP4, MOV, WebM, AVI)", code="invalid_format")
    mime_type, ext = detected
    return data, mime_type, ext


async def _store_user_video(user_id: uuid.UUID, data: bytes, mime_type: str, ext: str) -> storage_service.StoredObject:
    key = f"users/{user_id}/video-jobs/{uuid.uuid4()}{ext}"
    try:
        return await storage_service.put_object(key, data, mime_type)
    except Exception as exc:
        logger.exception("video upload: không lưu được video nguồn lên kho lưu trữ")
        raise ServiceUnavailableError(
            "Kho lưu trữ video tạm thời không khả dụng",
            [ErrorDetail(field="storage", message="Không lưu được video lên kho lưu trữ", code="down")],
        ) from exc


async def upload_and_create_job(
    db: AsyncSession,
    user_id: uuid.UUID,
    video: UploadFile,
    *,
    set_id: int | None = None,
    exercise_id: int | None = None,
) -> VideoJobResponse:
    """Lưu video người dùng tải lên và tạo job `queued` trong một transaction nguyên tử."""
    _validate_target_args(set_id, exercise_id)
    data, mime_type, ext = await _read_and_validate_video(video)

    # Xác thực mục tiêu trước khi ghi file vào kho lưu trữ để không sinh file mồ côi khi lỗi.
    existing_context: workout_ai_service.OwnedSetContext | None = None
    if set_id is not None:
        existing_context = await workout_ai_service.get_owned_set_context(db, user_id, set_id)
        if not existing_context.supports_ai_tracking:
            raise DataValidationError(
                [
                    ErrorDetail(
                        field="set_id",
                        message="Bài tập của hiệp này chưa hỗ trợ AI đếm rep",
                        code="ai_tracking_not_supported",
                    )
                ]
            )
    else:
        assert exercise_id is not None
        await workout_ai_service.validate_ai_exercise(db, exercise_id)

    stored = await _store_user_video(user_id, data, mime_type, ext)

    if existing_context is not None:
        context = existing_context
    else:
        assert exercise_id is not None
        context = await workout_ai_service.create_quick_ai_video_set(db, user_id, exercise_id)

    media_id = await crud.insert_user_video(db, user_id, stored, mime_type, _safe_filename(video.filename))
    analysis = await crud.create_pose_analysis(db, context.set_id, DEFAULT_MODEL_NAME, DEFAULT_MODEL_VERSION)
    job = await crud.create_job(db, analysis.id, media_id)
    await db.commit()

    row = await crud.get_job(db, user_id, job.id)
    assert row is not None
    return VideoJobResponse.model_validate(dict(row))

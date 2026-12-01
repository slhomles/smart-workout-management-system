"""Nghiệp vụ tải lên và gỡ media minh hoạ bài tập (be-admin-exercises).

Gọi `storage_service.put_object` qua thuộc tính module để test thay thế được (monkeypatch).
"""

import io
import logging
import uuid
from dataclasses import dataclass

from fastapi import UploadFile
from PIL import Image, ImageOps, ImageSequence
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.exceptions import DataValidationError, NotFoundError, ServiceUnavailableError
from app.crud import exercise_admin as exercise_admin_crud
from app.crud import exercise_media as media_crud
from app.models.enums import MediaRole, MediaStatus
from app.models.media import MediaFile
from app.schemas.base import ErrorDetail
from app.schemas.catalog import ExerciseMediaSchema
from app.schemas.exercise_media import ExerciseMediaRole, ExerciseMediaUploadForm
from app.services import audit_service, storage_service
from app.services.exercise_admin_service import ActionContext

logger = logging.getLogger("app.exercise_media")

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
FILENAME_MAX_LENGTH = 255
# Định dạng thật do Pillow nhận diện → (mime_type, phần mở rộng); không tin Content-Type phía client.
STATIC_FORMATS: dict[str, tuple[str, str]] = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}
GIF_FORMATS: dict[str, tuple[str, str]] = {"GIF": ("image/gif", "gif")}


@dataclass(frozen=True)
class MediaUploadPayload:
    """Gói file tải lên cùng dữ liệu form để giữ số tham số hàm service ≤ 4."""

    upload: UploadFile
    form: ExerciseMediaUploadForm


@dataclass(frozen=True)
class _MediaInfo:
    mime_type: str
    extension: str
    width_px: int
    height_px: int
    duration_ms: int | None


@dataclass(frozen=True)
class _UploadedAsset:
    media_id: uuid.UUID
    stored: storage_service.StoredObject
    info: _MediaInfo
    filename: str | None
    form: ExerciseMediaUploadForm


def _invalid_file(message: str) -> DataValidationError:
    return DataValidationError([ErrorDetail(field="file", message=message, code="value_error")])


def _gif_duration_ms(image: Image.Image) -> int:
    total = 0
    for frame in ImageSequence.Iterator(image):
        raw = frame.info.get("duration", 0)
        if isinstance(raw, (int, float)) and raw > 0:
            total += int(raw)
    return total


def _extract_media_info(image: Image.Image, media_role: ExerciseMediaRole) -> _MediaInfo | None:
    formats = GIF_FORMATS if media_role == ExerciseMediaRole.GIF else STATIC_FORMATS
    accepted = formats.get(image.format or "")
    if accepted is None or image.width <= 0 or image.height <= 0:
        return None
    if image.width * image.height > MAX_IMAGE_PIXELS:
        return None
    if media_role == ExerciseMediaRole.GIF:
        return _MediaInfo(accepted[0], accepted[1], image.width, image.height, _gif_duration_ms(image))
    ImageOps.exif_transpose(image, in_place=True)
    image.load()
    return _MediaInfo(accepted[0], accepted[1], image.width, image.height, None)


def _inspect_media(data: bytes, media_role: ExerciseMediaRole) -> _MediaInfo | None:
    """Nhận diện định dạng thật, kích thước và thời lượng GIF (nếu có); None nếu file không hợp lệ."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            return _extract_media_info(image, media_role)
    except Exception:
        # Byte do client gửi: Pillow ném nhiều loại lỗi khác nhau — mọi trường hợp đều là file không hợp lệ.
        logger.info("exercise_media: file tải lên không giải mã được", exc_info=True)
        return None


async def _read_media(upload: UploadFile, media_role: ExerciseMediaRole) -> tuple[bytes, _MediaInfo]:
    # Đọc tối đa limit + 1 byte để phát hiện vượt dung lượng mà không nạp toàn bộ file lớn vào RAM.
    data = await upload.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise _invalid_file("File vượt quá 10 MB")
    info = await run_in_threadpool(_inspect_media, data, media_role)
    if info is None:
        if media_role == ExerciseMediaRole.GIF:
            raise _invalid_file("Vai trò gif chỉ nhận file GIF hợp lệ")
        raise _invalid_file("Chỉ nhận ảnh JPEG, PNG hoặc WEBP hợp lệ")
    return data, info


async def _store_media(
    slug: str, media_id: uuid.UUID, data: bytes, info: _MediaInfo
) -> storage_service.StoredObject:
    object_key = f"catalog/exercises/{slug}/{media_id}.{info.extension}"
    try:
        return await storage_service.put_object(object_key, data, info.mime_type)
    except Exception as exc:
        logger.exception("exercise_media: không lưu được file slug=%s media_id=%s", slug, media_id)
        raise ServiceUnavailableError(
            "Kho lưu trữ media tạm thời không khả dụng",
            [ErrorDetail(field="storage", message="Không lưu được file lên kho lưu trữ", code="down")],
        ) from exc


def _build_media_file(asset: _UploadedAsset, actor_id: uuid.UUID) -> MediaFile:
    return MediaFile(
        id=asset.media_id,
        uploaded_by_user_id=actor_id,
        storage_provider=asset.stored.provider,
        bucket=asset.stored.bucket,
        object_key=asset.stored.object_key,
        original_filename=asset.filename,
        mime_type=asset.info.mime_type,
        size_bytes=asset.stored.size_bytes,
        checksum_sha256=asset.stored.checksum_sha256,
        width_px=asset.info.width_px,
        height_px=asset.info.height_px,
        duration_ms=asset.info.duration_ms,
        status=MediaStatus.AVAILABLE,
        deleted_at=None,
    )


async def _save_exercise_media(
    db: AsyncSession, exercise_id: int, asset: _UploadedAsset, ctx: ActionContext
) -> int:
    """Ghi `media_files`, liên kết `exercise_media` và audit `exercise.media_add` (chưa commit)."""
    form = asset.form
    await media_crud.add_media_file(db, _build_media_file(asset, ctx.actor_id))
    if form.is_primary:
        await media_crud.clear_primary(db, exercise_id, form.media_role.value)
    display_order = await media_crud.next_display_order(db, exercise_id)
    await media_crud.insert_exercise_media(
        db,
        {
            "exercise_id": exercise_id,
            "media_id": asset.media_id,
            "media_role": form.media_role.value,
            "is_primary": form.is_primary,
            "display_order": display_order,
            "caption": form.caption,
        },
    )
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="exercise.media_add",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={
            "after": {
                "media_id": str(asset.media_id),
                "media_role": form.media_role.value,
                "is_primary": form.is_primary,
                "mime_type": asset.info.mime_type,
                "size_bytes": asset.stored.size_bytes,
            }
        },
        request=ctx.request,
    )
    return display_order


async def add_exercise_media(
    db: AsyncSession, exercise_id: int, payload: MediaUploadPayload, ctx: ActionContext
) -> ExerciseMediaSchema:
    """Tải lên media minh hoạ cho bài tập, ghi `media_files` + `exercise_media` + audit trong một transaction."""
    exercise = await exercise_admin_crud.get_exercise_for_admin_by_id(db, exercise_id)
    if exercise is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")

    form = payload.form
    data, info = await _read_media(payload.upload, form.media_role)
    media_id = uuid.uuid4()
    stored = await _store_media(str(exercise["slug"]), media_id, data, info)
    filename = (payload.upload.filename or "")[:FILENAME_MAX_LENGTH] or None
    asset = _UploadedAsset(media_id, stored, info, filename, form)
    display_order = await _save_exercise_media(db, exercise_id, asset, ctx)
    await db.commit()
    logger.info("exercise_media_add actor_id=%s target_id=%s media_id=%s", ctx.actor_id, exercise_id, media_id)
    return ExerciseMediaSchema(
        media_id=media_id,
        media_role=MediaRole(form.media_role.value),
        is_primary=form.is_primary,
        display_order=display_order,
        caption=form.caption,
        mime_type=info.mime_type,
        width_px=info.width_px,
        height_px=info.height_px,
        duration_ms=info.duration_ms,
    )


async def remove_exercise_media(
    db: AsyncSession, exercise_id: int, media_id: uuid.UUID, ctx: ActionContext
) -> None:
    """Gỡ liên kết media khỏi bài tập, xoá mềm `media_files` nếu mồ côi và ghi audit `exercise.media_remove`."""
    exercise = await exercise_admin_crud.get_exercise_for_admin_by_id(db, exercise_id)
    if exercise is None:
        raise NotFoundError("exercise_not_found", "Không tìm thấy bài tập")

    link = await media_crud.get_exercise_media_link(db, exercise_id, media_id)
    if link is None:
        raise NotFoundError()

    await media_crud.delete_exercise_media_link(db, exercise_id, media_id)
    await media_crud.soft_delete_media_if_orphan(db, media_id)
    await audit_service.record(
        db,
        actor=ctx.actor_id,
        action="exercise.media_remove",
        resource_type="exercise",
        resource_id=str(exercise_id),
        changes={
            "before": {
                "media_id": str(media_id),
                "media_role": str(link["media_role"]),
                "is_primary": bool(link["is_primary"]),
            }
        },
        request=ctx.request,
    )
    await db.commit()
    logger.info("exercise_media_remove actor_id=%s target_id=%s media_id=%s", ctx.actor_id, exercise_id, media_id)

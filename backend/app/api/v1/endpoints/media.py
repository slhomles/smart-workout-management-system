"""Endpoint phát media (Gallery & Media): /media — metadata kèm URL tạm của ảnh, GIF, video."""

import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Header, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, get_current_user, require_permission
from app.schemas.base import ERROR_RESPONSES, ErrorResponse
from app.schemas.media import MediaResponse
from app.services import media_service

router = APIRouter(prefix="/media", tags=["Gallery"])
MEDIA_UPLOAD = require_permission("media", "upload")

ACCESS_RULES = (
    "Cần đăng nhập. Media cá nhân (ảnh tiến độ, ảnh watermark/thumbnail của ảnh đó, avatar, file tự tải lên, "
    "video phân tích AI của chính mình) chỉ chủ sở hữu xem được; người khác → 404 `not_found`. Media danh mục "
    "(bài tập đã xuất bản, thiết bị) cần `exercise:read` (media bài tập) hoặc `equipment:read` (ảnh thiết bị); "
    "thiếu quyền → 403 `permission_denied`. File không tồn tại, chưa sẵn sàng hoặc đã xoá → 404 `not_found`."
)
STORAGE_DOWN: dict[int | str, dict[str, Any]] = {
    503: {"model": ErrorResponse, "description": "`service_unavailable`: kho lưu trữ media không khả dụng"},
}
FILE_CONTENT: dict[int | str, dict[str, Any]] = {
    200: {
        "content": {"image/*": {}, "video/*": {}},
        "description": "Nội dung file (không bọc JSON); `Content-Type` là `mime_type` của media",
    },
}


def _parse_byte_range(range_header: str, total: int) -> tuple[int, int] | None:
    """Tách header `Range: bytes=start-end`; chỉ hỗ trợ 1 khoảng hợp lệ, sai thì bỏ qua và trả full."""
    if not range_header.startswith("bytes=") or total <= 0:
        return None
    spec = range_header[6:].split(",", 1)[0].strip()
    if "-" not in spec:
        return None
    raw_start, raw_end = spec.split("-", 1)
    try:
        if not raw_start:
            length = int(raw_end)
            return (max(0, total - length), total - 1) if length > 0 else None
        start = int(raw_start)
        end = int(raw_end) if raw_end else total - 1
    except ValueError:
        return None
    if start < 0 or start >= total or end < start:
        return None
    return start, min(end, total - 1)


@router.post(
    "/videos",
    response_model=MediaResponse,
    status_code=201,
    responses={**ERROR_RESPONSES, **STORAGE_DOWN},
    summary="Tải lên video MP4/MOV để phân tích tư thế bằng AI",
    description=(
        "Quyền: `media:upload`. Nhận `multipart/form-data` part `file` (MP4/MOV, 1 byte – 100 MiB). "
        "Lưu vào kho lưu trữ và đăng ký `media.media_files` ở trạng thái `available`, trả `201` + `Location`."
    ),
)
async def upload_video(
    response: Response,
    file: UploadFile = File(..., description="File video MP4 hoặc MOV, tối đa 100 MiB"),
    current: CurrentUser = Depends(MEDIA_UPLOAD),
    db: AsyncSession = Depends(get_db),
) -> MediaResponse:
    result = await media_service.upload_user_video(db, current.id, file)
    response.headers["Location"] = f"/api/v1/media/{result.id}"
    return result


@router.get(
    "/{media_id}",
    response_model=MediaResponse,
    status_code=200,
    responses={**ERROR_RESPONSES, **STORAGE_DOWN},
    summary="Thông tin file media kèm URL tạm để tải",
    description=(
        ACCESS_RULES + " Lưu local: `url` là đường dẫn tương đối `/api/v1/media/{media_id}/content` (gọi kèm "
        "header Bearer), `url_expires_at` null. Lưu S3: `url` là presigned URL hết hạn sau 900 giây "
        "(`url_expires_at`). `media_id` không phải UUID → 422 `validation_error`; "
        "kho lưu trữ lỗi → 503 `service_unavailable`."
    ),
)
async def get_media(
    media_id: uuid.UUID,
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MediaResponse:
    return await media_service.get_media(db, current.id, media_id)


@router.get(
    "/{media_id}/content",
    response_class=Response,
    status_code=200,
    responses={**ERROR_RESPONSES, **STORAGE_DOWN, **FILE_CONTENT},
    summary="Tải nội dung file media",
    description=(
        ACCESS_RULES + " Trả nội dung file (không bọc JSON), `Content-Type` là `mime_type` của media; dùng được "
        "cho cả lưu local và S3 (production nên dùng presigned `url` của `GET /media/{media_id}`). File không còn "
        "trên kho → 404 `not_found`. `media_id` không phải UUID → 422 `validation_error`; "
        "kho lưu trữ lỗi → 503 `service_unavailable`."
    ),
)
async def get_media_content(
    media_id: uuid.UUID,
    range_header: str | None = Header(None, alias="Range"),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    data, mime_type = await media_service.get_media_content(db, current.id, media_id)
    total = len(data)
    if range_header:
        parsed = _parse_byte_range(range_header, total)
        if parsed is not None:
            start, end = parsed
            chunk = data[start : end + 1]
            headers = {
                "Accept-Ranges": "bytes",
                "Content-Range": f"bytes {start}-{end}/{total}",
                "Content-Length": str(len(chunk)),
            }
            return Response(content=chunk, status_code=206, media_type=mime_type, headers=headers)
    return Response(content=data, media_type=mime_type, headers={"Accept-Ranges": "bytes"})

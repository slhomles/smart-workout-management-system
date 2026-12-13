"""Endpoint /ai/video-jobs (chức năng 6, luồng video 1B): gửi video của một hiệp để AI đếm rep, đo tempo."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, get_current_user, require_permission
from app.schemas.base import ERROR_RESPONSES, ErrorResponse, Page
from app.schemas.video_job import BIGINT_MAX, CreateVideoJobRequest, VideoJobResponse
from app.schemas.video_job_admin import AdminVideoJobResponse, VideoJobQueryParams
from app.services import video_job_admin_service, video_job_service, video_job_upload_service

router = APIRouter(prefix="/ai/video-jobs", tags=["AI"])

AI_USE = require_permission("ai", "use")
AI_JOB_RETRY = require_permission("ai_job", "retry")
PERM = "Quyền: `ai:use`; chỉ thao tác trên hiệp tập và video của chính mình."
STORAGE_DOWN: dict[int | str, dict[str, Any]] = {
    503: {"model": ErrorResponse, "description": "`service_unavailable`: kho lưu trữ video không khả dụng"},
}


@router.post(
    "",
    response_model=VideoJobResponse,
    status_code=202,
    responses=ERROR_RESPONSES,
    summary="Gửi video của một hiệp để AI đếm rep và đo tempo",
    description=(
        PERM + " Tạo job `queued` xử lý bất đồng bộ, trả 202 + `Location`. Hiệp không có/của người khác/"
        "buổi đã xoá → 404 `exercise_set_not_found`. Bài chưa hỗ trợ AI hoặc video không hợp lệ "
        "(không có, không phải video, chưa sẵn sàng, đã xoá, của người khác) → 422 `validation_error`. "
        "Thiếu/sai token → 401 `token_invalid`; thiếu quyền → 403 `permission_denied`."
    ),
)
async def create_job(
    body: CreateVideoJobRequest,
    response: Response,
    current: CurrentUser = Depends(AI_USE),
    db: AsyncSession = Depends(get_db),
) -> VideoJobResponse:
    """Tạo job phân tích video cho một hiệp của user đang đăng nhập."""
    result = await video_job_service.create_job(db, current.id, body)
    response.headers["Location"] = f"/api/v1/ai/video-jobs/{result.id}"
    return result


@router.post(
    "/upload",
    response_model=VideoJobResponse,
    status_code=202,
    responses={**ERROR_RESPONSES, **STORAGE_DOWN},
    summary="Tải video từ máy lên và đưa vào hàng đợi AI phân tích tư thế",
    description=(
        PERM + " `multipart/form-data`: `file` (MP4/MOV/WebM/AVI thật, ≤ 100 MB) kèm đúng một trong hai "
        "`set_id` (gắn vào hiệp đã có) hoặc `exercise_id` (tự tạo buổi phân tích nhanh cho bài tập hỗ trợ AI). "
        "Trả 202 + `Location` và `VideoJobResponse` trạng thái `queued`."
    ),
)
async def upload_video_job(
    response: Response,
    file: UploadFile = File(..., description="File video tập luyện (MP4, MOV, WebM, AVI, ≤ 100 MB)"),
    set_id: int | None = Form(None, gt=0, le=BIGINT_MAX, description="ID hiệp tập đã có của chính user"),
    exercise_id: int | None = Form(None, gt=0, le=BIGINT_MAX, description="ID bài tập hỗ trợ AI (phím tắt nhanh)"),
    current: CurrentUser = Depends(AI_USE),
    db: AsyncSession = Depends(get_db),
) -> VideoJobResponse:
    """Tải video trực tiếp lên kho lưu trữ và tạo job phân tích tư thế `queued`."""
    result = await video_job_upload_service.upload_and_create_job(
        db, current.id, file, set_id=set_id, exercise_id=exercise_id
    )
    response.headers["Location"] = f"/api/v1/ai/video-jobs/{result.id}"
    return result


@router.get(
    "",
    response_model=Page[VideoJobResponse] | Page[AdminVideoJobResponse],
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Danh sách job phân tích video (mới nhất trước)",
    description=(
        "Quyền: `ai:use` khi bỏ `scope` hoặc `scope=own` (chỉ trả job của chính mình dạng "
        "`Page[VideoJobResponse]`, hỗ trợ lọc `status`, `set_id`); `ai_job:read` khi `scope=all` "
        "(trả job của mọi user còn hoạt động dạng `Page[AdminVideoJobResponse]` không kèm media/URL, "
        "hỗ trợ lọc `status`, `created_from`, `created_to`). Sắp `(created_at DESC, id DESC)`, "
        "phân trang cursor `limit` (1..100, mặc định 20) + `cursor`. Tham số sai/xung đột `scope` "
        "→ 422 `validation_error`; thiếu/sai token → 401 `token_invalid`; thiếu quyền → 403 `permission_denied`."
    ),
)
async def list_jobs(
    query: Annotated[VideoJobQueryParams, Query()],
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Page[VideoJobResponse] | Page[AdminVideoJobResponse]:
    """Danh sách job video theo `scope` (`own` của user; `all` quản trị), phân trang cursor."""
    return await video_job_admin_service.list_jobs_by_scope(db, current.id, query)


@router.post(
    "/{job_id}/retry",
    response_model=AdminVideoJobResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Chạy lại job phân tích video đang lỗi",
    description=(
        "Quyền: `ai_job:retry`. Chỉ chạy lại job đang ở trạng thái `failed` của buổi tập và người dùng "
        "chưa xoá mềm: đặt `status='queued'`, xoá `started_at`/`finished_at`/`worker_id`/`error_message`, "
        "tăng `max_attempts` thêm 1 nếu đã chạm `attempt_count`, ghi audit `video_job.retry` trong cùng "
        "transaction và trả `AdminVideoJobResponse` (không kèm media/URL). Thiếu/sai token → 401 "
        "`token_invalid`; thiếu quyền → 403 `permission_denied`; không tìm thấy hoặc buổi/user đã xoá mềm "
        "→ 404 `not_found`; job không ở trạng thái `failed` hoặc chạm trần số lần thử → 409 `conflict`; "
        "`job_id` không phải UUID → 422 `validation_error`."
    ),
)
async def retry_job(
    job_id: uuid.UUID,
    request: Request,
    current: CurrentUser = Depends(AI_JOB_RETRY),
    db: AsyncSession = Depends(get_db),
) -> AdminVideoJobResponse:
    """Chạy lại một job phân tích video đang `failed` (quyền `ai_job:retry`)."""
    return await video_job_admin_service.retry_job(db, job_id, current.id, request)

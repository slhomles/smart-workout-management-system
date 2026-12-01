"""Endpoint biên tập bài tập cho biên tập viên và quản trị viên (`/api/v1/exercises`)."""

from fastapi import APIRouter, Depends, Path, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES
from app.schemas.exercise_admin import ExerciseAdminResponse, ExerciseCreate, ExerciseUpdate
from app.services import exercise_admin_service
from app.services.exercise_admin_service import ActionContext

router = APIRouter(prefix="/exercises", tags=["Exercises"])
_INTEGER_MAX = 2147483647


@router.post(
    "",
    response_model=ExerciseAdminResponse,
    status_code=201,
    responses=ERROR_RESPONSES,
    summary="Tạo bài tập mới ở trạng thái nháp",
    description=(
        "Quyền: `exercise:create`. Tạo bài tập mới (`status='draft'`, `published_at=null`). "
        "Trùng slug → 409 `conflict`."
    ),
)
async def create_exercise(
    body: ExerciseCreate,
    request: Request,
    response: Response,
    current: CurrentUser = Depends(require_permission("exercise", "create")),
    db: AsyncSession = Depends(get_db),
) -> ExerciseAdminResponse:
    """Tạo bài tập mới ở trạng thái nháp và gán header `Location`."""
    result = await exercise_admin_service.create_exercise(db, body, current.id, request)
    response.headers["Location"] = f"/api/v1/exercises/{result.id}"
    return result


@router.patch(
    "/{exercise_id}",
    response_model=ExerciseAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Cập nhật một phần thông tin và bảng con bài tập",
    description=(
        "Quyền: `exercise:update`. Sửa một phần trường chung của bài tập; mỗi danh sách con có trong body "
        "sẽ thay cả tập (`mistakes` khớp theo `code` để giữ nguyên `id`). Trùng slug hoặc mã lỗi bài khác → 409 `conflict`."
    ),
)
async def update_exercise(
    body: ExerciseUpdate,
    request: Request,
    exercise_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID bài tập"),
    current: CurrentUser = Depends(require_permission("exercise", "update")),
    db: AsyncSession = Depends(get_db),
) -> ExerciseAdminResponse:
    """Cập nhật một phần bài tập và trả về chi tiết quản trị sau khi ghi."""
    return await exercise_admin_service.update_exercise(db, exercise_id, body, ActionContext(current.id, request))


@router.delete(
    "/{exercise_id}",
    status_code=204,
    response_class=Response,
    responses=ERROR_RESPONSES,
    summary="Xoá mềm bài tập",
    description=(
        "Quyền: `exercise:delete`. Đánh dấu xoá mềm bài tập (`deleted_at = now()`) và ghi audit "
        "`exercise.delete`. Trả `204` không có body."
    ),
)
async def delete_exercise(
    request: Request,
    exercise_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID bài tập"),
    current: CurrentUser = Depends(require_permission("exercise", "delete")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Xoá mềm bài tập chưa bị xoá và trả `204` không có body."""
    await exercise_admin_service.delete_exercise(db, exercise_id, ActionContext(current.id, request))
    return Response(status_code=204)


@router.post(
    "/{exercise_id}/publish",
    response_model=ExerciseAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Xuất bản bài tập",
    description=(
        "Quyền: `exercise:publish`. Chuyển bài tập sang `published` (giữ nguyên `published_at` nếu đã có). "
        "Yêu cầu có ít nhất 1 nhóm cơ chính (`primary`) và 1 bước hướng dẫn; thiếu → 422 `validation_error`."
    ),
)
async def publish_exercise(
    request: Request,
    exercise_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID bài tập"),
    current: CurrentUser = Depends(require_permission("exercise", "publish")),
    db: AsyncSession = Depends(get_db),
) -> ExerciseAdminResponse:
    """Xuất bản bài tập và trả về chi tiết quản trị."""
    return await exercise_admin_service.publish_exercise(db, exercise_id, ActionContext(current.id, request))


@router.post(
    "/{exercise_id}/archive",
    response_model=ExerciseAdminResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Lưu trữ bài tập",
    description=(
        "Quyền: `exercise:publish`. Chuyển bài tập sang `archived`, giữ nguyên `published_at` "
        "và ghi audit `exercise.archive`."
    ),
)
async def archive_exercise(
    request: Request,
    exercise_id: int = Path(..., ge=1, le=_INTEGER_MAX, description="ID bài tập"),
    current: CurrentUser = Depends(require_permission("exercise", "publish")),
    db: AsyncSession = Depends(get_db),
) -> ExerciseAdminResponse:
    """Lưu trữ bài tập và trả về chi tiết quản trị."""
    return await exercise_admin_service.archive_exercise(db, exercise_id, ActionContext(current.id, request))

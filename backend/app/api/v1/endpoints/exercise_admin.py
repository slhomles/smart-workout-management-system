"""Endpoint biên tập bài tập cho biên tập viên và quản trị viên (`/api/v1/exercises`)."""

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES
from app.schemas.exercise_admin import ExerciseAdminResponse, ExerciseCreate
from app.services import exercise_admin_service

router = APIRouter(prefix="/exercises", tags=["Exercises"])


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

"""Endpoint module Catalog/Wiki (chức năng 1): /exercises, /muscle-groups, /equipment, /plan-templates.

Một `router` gộp các router con theo tiền tố của doc 05 §6.3; mỗi router con mang tag Swagger riêng (doc 05 §4).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import CurrentUser, require_permission
from app.schemas.base import ERROR_RESPONSES, Page
from app.schemas.catalog import (
    EquipmentResponse,
    ExerciseAlternativeResponse,
    ExerciseAlternativesQuery,
    ExerciseDetailResponse,
    ExerciseSummaryResponse,
    MuscleGroupResponse,
    PlanTemplateSummaryResponse,
)
from app.schemas.catalog_refs_admin import EquipmentAdminResponse, EquipmentListQuery
from app.schemas.exercise_admin import ExerciseAdminResponse
from app.schemas.exercise_admin_list import ExerciseAdminSummaryResponse, ExerciseListQuery
from app.schemas.plan_template_admin import PlanTemplateAdminSummaryResponse, PlanTemplateListQuery
from app.services import catalog_service, equipment_admin_service, exercise_admin_query, plan_template_admin_service

router = APIRouter()
exercises_router = APIRouter(prefix="/exercises", tags=["Exercises"])
muscle_groups_router = APIRouter(prefix="/muscle-groups", tags=["Exercises"])
equipment_router = APIRouter(prefix="/equipment", tags=["Equipment"])
plan_templates_router = APIRouter(prefix="/plan-templates", tags=["Workouts"])


# --- Bài tập ---
@exercises_router.get(
    "",
    response_model=Page[ExerciseAdminSummaryResponse] | Page[ExerciseSummaryResponse],
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Tìm và lọc bài tập, hoặc liệt kê theo trạng thái biên tập",
    description=(
        "Quyền: `exercise:read` (thêm `exercise:update` khi truyền `status`). "
        "Không có `status`: chỉ trả bài đã xuất bản, qua `catalog.fn_search_exercises` "
        "(`Page[ExerciseSummaryResponse]`); `q` khớp tên bài, nhóm cơ, thiết bị và từ đồng nghĩa; "
        "`muscle_group_id` kết hợp `is_primary_only`; `available_equipment_id`; `max_difficulty_rank`; "
        "sắp theo độ khó tăng dần. "
        "Có `status` (`draft`|`published`|`archived`): trả bài chưa xoá mềm theo trạng thái "
        "(`Page[ExerciseAdminSummaryResponse]`, keyset `id` giảm dần), không dùng kèm bộ lọc tìm kiếm. "
        "Thiếu `exercise:update` khi có `status` → 403 `permission_denied`; "
        "tham số, tổ hợp lọc hoặc cursor sai → 422 `validation_error`."
    ),
)
async def search_exercises(
    query: Annotated[ExerciseListQuery, Query()],
    current: CurrentUser = Depends(require_permission("exercise", "read")),
    db: AsyncSession = Depends(get_db),
) -> Page[ExerciseAdminSummaryResponse] | Page[ExerciseSummaryResponse]:
    """Tìm kiếm/lọc bài đã xuất bản (Wiki) hoặc liệt kê theo trạng thái cho biên tập viên."""
    return await exercise_admin_query.search_or_list_exercises(db, current, query)


@exercises_router.get(
    "/{id_or_slug}",
    response_model=ExerciseAdminResponse | ExerciseDetailResponse,
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Chi tiết kỹ thuật bài tập theo id hoặc slug",
    description=(
        "Quyền: `exercise:read` (người có `exercise:update` xem được mọi trạng thái chưa xoá mềm). "
        "`id_or_slug` toàn chữ số thì tra theo `id`, ngược lại tra theo `slug`. "
        "Người có `exercise:update` nhận `ExerciseAdminResponse` (thêm `status`, `published_at`, `created_at`, "
        "`updated_at`, `alternatives`); người khác nhận `ExerciseDetailResponse`, chỉ bài đã xuất bản. "
        "Gồm độ khó, nhóm cơ, thiết bị (bắt buộc trước, tuỳ chọn sau), các bước, lỗi sai thường gặp và metadata "
        "media minh hoạ (`media_id`, không có URL). "
        "Không tìm thấy hoặc không đủ quyền xem trạng thái → 404 `exercise_not_found`."
    ),
)
async def get_exercise_detail(
    id_or_slug: Annotated[str, Path(description="`id` (số nguyên) hoặc `slug` của bài tập, vd `dumbbell-row`")],
    current: CurrentUser = Depends(require_permission("exercise", "read")),
    db: AsyncSession = Depends(get_db),
) -> ExerciseAdminResponse | ExerciseDetailResponse:
    """Chi tiết kỹ thuật bài tập (kèm thông tin biên tập nếu có quyền `exercise:update`)."""
    return await exercise_admin_query.get_exercise_detail(db, current, id_or_slug)


@exercises_router.get(
    "/{id_or_slug}/alternatives",
    response_model=Page[ExerciseAlternativeResponse],
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Gợi ý bài thay thế cùng nhóm cơ, bỏ bài cần thiết bị đang bận",
    description=(
        "Quyền: `exercise:read`. Gợi ý bài đã xuất bản cùng tác động lên nhóm cơ chính của bài gốc, qua "
        "`catalog.fn_suggest_alternatives`. Sắp theo `score` giảm dần rồi theo tên: `score` = `muscle_overlap` "
        "(độ trùng nhóm cơ, 0–1) + 0,5 nếu là bài thay thế do biên tập viên chọn (`is_curated`) + 0,1 nếu cùng kiểu "
        "compound/isolation − 0,05 × chênh lệch độ khó, nên bài biên tập viên chọn được ưu tiên. "
        "`unavailable_equipment_id` (lặp param) là thiết bị đang bận: loại bài cần thiết bị **bắt buộc** nằm trong "
        "danh sách (thiết bị tuỳ chọn không tính). Phân trang cursor (`limit` 1–100, mặc định 20). "
        "Bài gốc không tồn tại, chưa xuất bản, đã lưu trữ hoặc đã xoá → 404 `exercise_not_found`; "
        "tham số hoặc cursor sai → 422 `validation_error`."
    ),
)
async def list_exercise_alternatives(
    id_or_slug: Annotated[str, Path(description="`id` (số nguyên) hoặc `slug` của bài gốc, vd `dumbbell-row`")],
    query: Annotated[ExerciseAlternativesQuery, Query()],
    _: CurrentUser = Depends(require_permission("exercise", "read")),
    db: AsyncSession = Depends(get_db),
) -> Page[ExerciseAlternativeResponse]:
    """Bài thay thế khi máy đang bận, cho bước 4 của Wiki."""
    return await catalog_service.list_exercise_alternatives(db, id_or_slug, query)


# --- Nhóm cơ ---
@muscle_groups_router.get(
    "",
    response_model=Page[MuscleGroupResponse],
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Cây nhóm cơ (nút gốc kèm nhóm cơ con)",
    description=(
        "Quyền: `muscle_group:read`. Trả cây trong **một trang duy nhất** (`has_more=false`, "
        "`next_cursor=null`), không nhận `limit`/`cursor`. Nút gốc và `children` sắp theo `display_order, id`; "
        "`body_region` chỉ có ở nút gốc, nút con là `null`."
    ),
)
async def list_muscle_groups(
    _: CurrentUser = Depends(require_permission("muscle_group", "read")),
    db: AsyncSession = Depends(get_db),
) -> Page[MuscleGroupResponse]:
    """Cây nhóm cơ cho màn hình khởi tạo tìm kiếm của Wiki."""
    return await catalog_service.list_muscle_groups(db)


# --- Thiết bị ---
@equipment_router.get(
    "",
    response_model=Page[EquipmentAdminResponse] | Page[EquipmentResponse],
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Danh sách thiết bị kèm nhóm thiết bị và từ đồng nghĩa",
    description=(
        "Quyền: `equipment:read` (thêm `equipment:manage` khi truyền `include_aliases=true`). "
        "Bỏ thiết bị đã xoá mềm; sắp theo `id` tăng dần, phân trang cursor (`limit` 1–100, mặc định 20). "
        "Lọc tuỳ chọn `category_id`; nhóm không tồn tại trả `data=[]`. "
        "Khi `include_aliases=false` (mặc định): trả `Page[EquipmentResponse]`, `synonyms` chỉ gồm từ đồng nghĩa, "
        "không có nhãn AI. Khi `include_aliases=true`: trả `Page[EquipmentAdminResponse]` kèm đủ `aliases` "
        "(`synonym` và `ai_label`), `created_at`, `updated_at`. "
        "Thiếu `equipment:manage` khi `include_aliases=true` → 403 `permission_denied`; "
        "tham số hoặc cursor sai → 422 `validation_error`."
    ),
)
async def list_equipment(
    query: Annotated[EquipmentListQuery, Query()],
    current: CurrentUser = Depends(require_permission("equipment", "read")),
    db: AsyncSession = Depends(get_db),
) -> Page[EquipmentAdminResponse] | Page[EquipmentResponse]:
    """Danh sách thiết bị cho Wiki (`include_aliases=false`) hoặc biên tập quản trị (`include_aliases=true`)."""
    return await equipment_admin_service.list_equipment(db, current, query)


# --- Giáo án mẫu ---
@plan_templates_router.get(
    "",
    response_model=Page[PlanTemplateAdminSummaryResponse] | Page[PlanTemplateSummaryResponse],
    status_code=200,
    responses=ERROR_RESPONSES,
    summary="Danh sách giáo án mẫu đang áp dụng hoặc lọc theo trạng thái",
    description=(
        "Quyền: `plan_template:read` (thêm `plan_template:manage` khi truyền `status`). "
        "Không có `status`: chỉ trả giáo án mẫu (không thuộc user nào) đang áp dụng (`active`), chưa xoá "
        "(`Page[PlanTemplateSummaryResponse]`). Có `status` (`draft`|`active`|`archived`): trả giáo án mẫu "
        "chưa xoá theo trạng thái (`Page[PlanTemplateAdminSummaryResponse]`, thêm `status`, `updated_at`). "
        "Sắp theo `created_at` giảm dần rồi `id`, phân trang cursor (`limit` 1–100, mặc định 20). "
        "Lọc tuỳ chọn `goal_type_id`, `difficulty_level_id`; giá trị không tồn tại trả `data=[]`. "
        "Chỉ trả `goal_type_id`: tên loại mục tiêu tra qua `GET /api/v1/body/goal-types`. "
        "`day_count` là số buổi trong một chu kỳ. Thiếu `plan_template:manage` khi có `status` → 403 "
        "`permission_denied`; tham số hoặc cursor sai → 422 `validation_error`."
    ),
)
async def list_plan_templates(
    query: Annotated[PlanTemplateListQuery, Query()],
    current: CurrentUser = Depends(require_permission("plan_template", "read")),
    db: AsyncSession = Depends(get_db),
) -> Page[PlanTemplateAdminSummaryResponse] | Page[PlanTemplateSummaryResponse]:
    """Giáo án mẫu công khai (không có `status`) hoặc danh sách theo trạng thái cho quản trị viên."""
    return await plan_template_admin_service.list_plan_templates(db, current, query)


# include_router chép route tại thời điểm gọi, nên phải đặt sau khi router con đã khai báo đủ route.
router.include_router(muscle_groups_router)
router.include_router(equipment_router)
router.include_router(exercises_router)
router.include_router(plan_templates_router)

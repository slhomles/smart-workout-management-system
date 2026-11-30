---
module: exercise-wiki
branch: feat/add-exercise-wiki-api
commit_scope: exercise-wiki
owner: member2
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Exercise Wiki (Thư viện bài tập): tra cứu, lọc đa điều kiện, chi tiết kỹ thuật, bài thay thế

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend cho **chức năng số 1, Exercise Wiki** trong "Mô tả dự án". Đây là "từ điển bỏ túi" giúp người tập nắm kỹ thuật chuẩn và tìm bài thay thế khi máy đang bận. Các bước của kịch bản được phục vụ như sau:

| Bước (Mô tả dự án, mục 1) | Endpoint trong module này |
|---|---|
| 1. Khởi tạo tìm kiếm: danh mục nhóm cơ + ô tìm kiếm | `GET /muscle-groups`, `GET /exercises?q=` |
| 2. Lọc đa điều kiện: nhóm cơ chính/phụ, thiết bị sẵn có, độ khó; kết quả sắp theo độ khó | `GET /exercises` (gọi `catalog.fn_search_exercises`), `GET /equipment` để lấy danh sách thiết bị cho bộ lọc |
| 3. Xem chi tiết kỹ thuật: video/GIF, các bước, lỗi sai thường gặp | `GET /exercises/{id_or_slug}` |
| 4. Tìm bài thay thế cùng nhóm cơ, dùng thiết bị còn trống | `GET /exercises/{id_or_slug}/alternatives` (gọi `catalog.fn_suggest_alternatives`) |
| 5. Thêm vào buổi tập | **Đã có** ở module Training: `POST /api/v1/workout-sessions/{session_id}/exercises` với `added_via="wiki"`. Ngoài phạm vi |

Ngoài ra module còn:
- cung cấp danh sách **giáo án mẫu** (`GET /plan-templates`). Doc 05 §6.3 giao tiền tố này và giáo án mẫu trong schema `training` cho Catalog;
- cung cấp hàm service `catalog_service.list_exercises_for_ai_label`, để module Nhận diện thiết bị (chức năng 7) gọi qua service mà không import crud chéo module (`modules.json`, mục `equipment-recognition`).

Hiện trạng code:
- Chưa có model, crud, schema, service hay endpoint nào cho `catalog`.
- Module Training đã đọc `catalog.exercises` theo kiểu chỉ đọc, bằng `text()` trong `app/crud/workout.py::get_published_exercise`. Module này **không sửa** code của Training.
- Mọi endpoint trong module chỉ **đọc** DB. Module không ghi bảng nào.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| GET | `/api/v1/exercises` | Tìm và lọc bài tập đã xuất bản bằng `catalog.fn_search_exercises`. Query: `q`, `muscle_group_id` (lặp), `is_primary_only`, `available_equipment_id` (lặp), `max_difficulty_rank`, `limit`, `cursor`. Sắp theo độ khó tăng dần. Trả `Page[ExerciseSummaryResponse]` | `exercise:read` |
| GET | `/api/v1/exercises/{id_or_slug}` | Chi tiết kỹ thuật: độ khó, nhóm cơ kèm vai trò và tỷ lệ kích hoạt, thiết bị, các bước, lỗi sai thường gặp, media minh hoạ. Trả `ExerciseDetailResponse` | `exercise:read` |
| GET | `/api/v1/exercises/{id_or_slug}/alternatives` | Gợi ý bài thay thế bằng `catalog.fn_suggest_alternatives`. Query: `unavailable_equipment_id` (lặp), `limit`, `cursor`. Trả `Page[ExerciseAlternativeResponse]` | `exercise:read` |
| GET | `/api/v1/muscle-groups` | Cây nhóm cơ: nút gốc kèm `children`, một trang duy nhất. Trả `Page[MuscleGroupResponse]` | `muscle_group:read` |
| GET | `/api/v1/equipment` | Thiết bị chưa xoá, kèm nhóm thiết bị và từ đồng nghĩa. Query: `category_id`, `limit`, `cursor`. Trả `Page[EquipmentResponse]` | `equipment:read` |
| GET | `/api/v1/plan-templates` | Giáo án mẫu đang áp dụng (`owner_user_id IS NULL`, `status='active'`, `deleted_at IS NULL`). Query: `goal_type_id`, `difficulty_level_id`, `limit`, `cursor`. Trả `Page[PlanTemplateSummaryResponse]` | `plan_template:read` |
| — | (service, không có route) `catalog_service.list_exercises_for_ai_label(db, ai_label, limit=20)` | Bọc `catalog.fn_exercises_for_ai_label` cho module chức năng 7 | — |

**Tiền tố route:** `/exercises`, `/equipment`, `/muscle-groups`, `/plan-templates`, theo doc 05 §6.3 dòng "Catalog / Wiki", đặt dưới `/api/v1`.

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/catalog.py`. File này có **một** `router` gộp 4 router con theo 4 tiền tố trên. Tag Swagger: `Exercises` cho `/exercises` và `/muscle-groups`, `Equipment` cho `/equipment`, `Workouts` cho `/plan-templates` (doc 05 §4).
  - `app/schemas/catalog.py`.
  - `app/services/catalog_service.py`. Được tách thêm `app/services/plan_template_service.py` nếu file vượt 300 dòng.
  - `app/crud/catalog.py`.
  - Test: `tests/integration/test_catalog_api.py`.
- Sửa `api/v1/router.py`: thêm `catalog` vào dòng import và **đúng một dòng** `api_v1_router.include_router(catalog.router)`, xếp theo thứ tự bảng chữ cái giữa `body` và `dashboard` (doc 05 §9.4).

**Bảng, view, hàm DB (chỉ đọc):**
- `catalog`: `exercises`, `difficulty_levels`, `body_regions`, `muscle_groups`, `equipment_categories`, `equipment`, `equipment_aliases`, `exercise_muscles`, `exercise_equipment`, `exercise_instructions`, `exercise_mistakes`, `exercise_media`.
- View `catalog.v_exercise_cards`.
- Hàm `catalog.fn_search_exercises`, `catalog.fn_suggest_alternatives`, `catalog.fn_exercises_for_ai_label`.
- `media.media_files`: chỉ đọc metadata của media bài tập.
- `training`: `workout_plans`, `workout_plan_days`.

**Dùng lại code có sẵn, không viết lại:**
- `app/core/dependencies.py`: `require_permission`, `CurrentUser`.
- `app/core/database.py`: `get_db`.
- `app/schemas/base.py`: `Page`, `Pagination`, `ERROR_RESPONSES`, `encode_cursor`, `decode_cursor`, `decode_keyset_cursor`, `build_page`, `ErrorDetail`.
- `app/core/exceptions.py`: `NotFoundError`, `DataValidationError`.
- `app/models/enums.py`: `ExerciseCategory`, `MechanicType`, `ForceType`, `MuscleRole`, `MediaRole`, `JointType`.

## 3. Ngoài phạm vi

- **Bước 5 "Thêm vào lịch tập"** đã có ở Training (`POST /workout-sessions/{session_id}/exercises`, `added_via="wiki"`). Không sửa module Training.
- **Endpoint ghi của biên tập viên:** tạo, sửa, xoá, xuất bản bài tập; quản lý thiết bị, alias, nhóm cơ, giáo án mẫu (`exercise:create/update/delete/publish`, `equipment:manage`, `muscle_group:manage`, `plan_template:manage`). "Mô tả dự án" không đặc tả phần này (Q5).
- **Các endpoint chi tiết đang chờ đăng ký mã 404:** `GET /plan-templates/{template_id}` (Q1), `GET /equipment/{equipment_id}` và `GET /muscle-groups/{muscle_group_id}` (Q2).
- **Media:** sinh URL hoặc presigned URL cho GIF/video, upload media. Thuộc Gallery & Media (Q3).
- **Route tra cứu chưa có tiền tố ở doc 05 §6.3:** `/difficulty-levels`, `/equipment-categories`, `/body-regions` (Q4).
- Route `/ai/equipment-scans` của chức năng 7 thuộc module AI. Module này chỉ cung cấp service.
- **Thuộc module Training:** nhân bản giáo án mẫu thành giáo án cá nhân (`/workout-plans`), xếp lịch.
- **Chưa làm:** tham số `sort=` (thứ tự cố định theo kịch bản "sắp xếp theo độ khó"), tìm thiết bị theo `q`, cache Redis kết quả tìm kiếm.
- **Không làm:** mock `app/mocks/*` (module làm logic thật ngay), `docs/api/openapi.json`, frontend React Native.
- **Không sửa:** file core (trừ đúng một dòng trong `router.py`), `tests/conftest.py`, seed, schema DB. Fixture riêng của module đặt ngay trong file test.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 1 Exercise Wiki.
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §2 (đặt tên, boolean), §4, §5 (cursor), §8, §9, §10.1 (`token_invalid`), §10.3 (`exercise_not_found`).
- `docs/architecture/05-tooling-workflow.md`: §2.2, §2.3, §2.4 (`id_or_slug`), §2.5 (lặp param, bắt buộc dùng `fn_search_exercises`), §4 (tags, tên schema, ví dụ), §6, §9.4, §10.
- `docs/architecture/04-auth-strategy.md`: §2.2–§2.4 (ma trận quyền, cache `perm:{user_id}`), §8.1.
- `docs/database/data-dictionary.md`: schema `catalog` (toàn bộ), `training.workout_plans`, `training.workout_plan_days`, `media.media_files`, và mục "Views, materialized views & hàm".
- `docs/database/design-overview.md`: §2 (không lưu URL), §8 "Chức năng 1 — Exercise Wiki".
- `database/postgresql/views/03_catalog_functions.sql`: chữ ký, kiểu trả về và thứ tự sắp của 3 hàm và view.
- Seed: `02_reference.sql`, `03_exercises.sql`, `04_exercises_more.sql`, `05_plan_templates.sql`, `91_test_catalog.sql`; `docs/database/test-dataset.md` §1, §2, §4.
- `docs/guides/coding-standards.md`: §1 (≤ 4 tham số), §6 (nhiều query param thì gom vào model Pydantic).
- Code hiện có:
  - `app/schemas/base.py`, `app/core/exceptions.py`, `app/core/dependencies.py`, `app/services/permission_service.py`.
  - `app/crud/workout.py` và `app/api/v1/endpoints/workout_sessions.py` để tham khảo mẫu `text()`, `build_page` và `description` quyền.
  - `app/services/body_service.py::_single_page` (tiền lệ danh mục trả một trang).
  - `tests/conftest.py`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** theo test-dataset §2. UUID dạng `5eed0000-0000-4000-8000-0000000000NN`. Mặc định gọi bằng `auth_headers("demo")`.
- **Giáo án mẫu** có UUID cố định `5eed1000-0000-4000-8000-0000000000NN`, gọi tắt là `…0NN`.
- **ID danh mục** (bài tập, thiết bị, nhóm cơ, nhóm thiết bị, độ khó, loại mục tiêu) là IDENTITY nên không cố định. Test đọc ID qua `db` theo `slug`/`code`, ví dụ `SELECT id FROM catalog.equipment WHERE code='dumbbell'`.
- **Fixture:** mọi test dùng `client`/`db` (transaction rollback). Test không được commit thật.
- **Body lỗi** có đúng một key `error` gồm `code`, `message`, `details` (list) và `request_id`.
- **Body thành công** không có key `success`, `total`, `page`, `offset`.
- **Kiểu JSON:**
  - ID danh mục là số nguyên; ID giáo án và `media_id` là chuỗi UUID.
  - Cột `numeric` (`met_value`, `activation_ratio`, `muscle_overlap`, `score`) là số JSON.
  - `encode_cursor` lấy từ `app/schemas/base.py`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| EXW-01 | `GET /api/v1/exercises` | `auth_headers("demo")`, không tham số | `200`. Body đúng 2 key `data`, `pagination`. `len(data) == 20`; `pagination.has_more == true`; `next_cursor` là chuỗi. Mỗi phần tử đúng các key `id, slug, name, name_en, category, difficulty_code, difficulty_name, difficulty_rank, thumbnail_media_id`, với `id` là số nguyên và `thumbnail_media_id` là UUID. `difficulty_rank` không giảm theo thứ tự trả về. `data[0]` có `difficulty_rank == 1`, `difficulty_code == "beginner"`, `difficulty_name == "Cơ bản"` |
| EXW-02 | `GET /api/v1/exercises` (phân trang) | `limit=30`, lần theo `next_cursor` đến hết | Mỗi trang `200` và ≤ 30 phần tử. Trang cuối có `has_more == false`, `next_cursor == null`. Tổng phần tử bằng số bài `status='published' AND deleted_at IS NULL` đếm qua `db` (71 theo seed), không trùng `id`. Không có slug `test-draft-exercise`, `test-archived-exercise`, `test-deleted-exercise`. Dãy `difficulty_rank` gộp qua các trang không giảm |
| EXW-03 | `GET /api/v1/exercises` (từ khoá) | (a) `q=lung xo`; (b) `q=Lưng xô`; (c) `q=tạ tay&limit=100`; (d) `q=test` | (a) và (b): `200`, cùng danh sách `id` theo cùng thứ tự. Tập slug đúng bằng {`dumbbell-row`, `barbell-row`, `lat-pulldown`, `pull-up`, `seated-cable-row`, `chin-up`, `inverted-row`, `rowing-machine`, `medicine-ball-slam`, `childs-pose`, `ab-wheel-rollout`}; `data[0].difficulty_rank == 1`. (c) có `dumbbell-row` và `goblet-squat` (khớp alias đồng nghĩa "tạ tay" của Tạ đơn). (d) `200`, `data == []`, `has_more == false`, `next_cursor == null` |
| EXW-04 | `GET /api/v1/exercises` (lọc đa điều kiện) | Lấy id qua `db` theo `code`: nhóm cơ `lats`, `back`; thiết bị `dumbbell`, `flat_bench`. (a) `muscle_group_id=<lats>&available_equipment_id=<dumbbell>&available_equipment_id=<flat_bench>`; (b) như (a), thêm `is_primary_only=true`; (c) `muscle_group_id=<back>&max_difficulty_rank=1&limit=100` | (a) tập slug == {`dumbbell-row`, `childs-pose`}. (b) slug == [`dumbbell-row`]. (c) có `dumbbell-row`, `lat-pulldown`, `seated-cable-row` (chọn nhóm cha thì gồm cả nhóm con), không có `barbell-row`, mọi phần tử `difficulty_rank == 1` |
| EXW-05 | `GET /api/v1/exercises` (lỗi) | Lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `cursor=encode_cursor({"offset": -1})`; `q` dài 101 ký tự; `max_difficulty_rank=0`; `muscle_group_id=abc`; `muscle_group_id=40000`; `available_equipment_id=3000000000` | Mọi ca: `422`, `error.code = "validation_error"`. `details[].field` lần lượt là, hoặc bắt đầu bằng: `limit`, `limit`, `cursor`, `cursor`, `q`, `max_difficulty_rank`, `muscle_group_id`, `muscle_group_id`, `available_equipment_id`. Không ca nào trả `500` |
| EXW-06 | `GET /api/v1/exercises/{id_or_slug}` | Gọi `dumbbell-row` theo slug, rồi theo `id` (đọc qua `db`) | Cả hai `200`, body giống hệt nhau. Đúng các key cấp 1: `id, slug, name, name_en, description, category, mechanic, force_type, is_unilateral, met_value, supports_ai_tracking, difficulty, muscles, equipment, instructions, mistakes, media`. Thông tin chung: `name="Chèo tạ đơn một tay"`, `name_en="One-Arm Dumbbell Row"`, `category="strength"`, `mechanic="compound"`, `force_type="pull"`, `is_unilateral=true`, `met_value=4.5`, `supports_ai_tracking=true`, `difficulty == {id:<id beginner>, code:"beginner", name:"Cơ bản", rank:1}`. `muscles`: 4 phần tử, tập `code` {lats, upper_back, rear_delts, biceps}; `muscles[0]` có `code="lats"`, `role="primary"`, `activation_ratio=1.0`. Mỗi phần tử `muscles` đúng các key `muscle_group_id, code, name, name_en, role, activation_ratio`. `equipment`: tập `code` {dumbbell, flat_bench}, đều `is_optional=false`. `instructions[].step_no == [1,2,3]`; `instructions[0].content` bắt đầu bằng "Tì gối". `mistakes[].code == ["DB_ROW_TORSO_ROTATION","DB_ROW_ROUNDED_BACK"]`, đều `at_risk_joint="spine"`, `is_ai_detectable=true`. `media`: có đúng 1 `thumbnail` và 1 `gif` với `is_primary=true` |
| EXW-07 | `GET /api/v1/exercises/{id_or_slug}` (thứ tự) | `barbell-back-squat`; `barbell-bench-press` | **barbell-back-squat:** `muscles[].code == ["quads","glutes","hamstrings","lower_back","abs"]`. `mistakes[].code == ["SQUAT_BACK_ROUNDING","SQUAT_KNEE_VALGUS","SQUAT_HEEL_LIFT","SQUAT_SHALLOW_DEPTH"]`, phần tử cuối có `at_risk_joint=null`. `media`: 6 phần tử, `display_order == [0,1,2,3,4,5]`, `media_role == ["thumbnail","gif","video","image","image","image"]`. 3 phần tử `image` có `is_primary=false`, `caption` lần lượt "Tư thế bắt đầu", "Điểm thấp nhất", "Đứng lên hoàn thành". Phần tử `video` có `mime_type="video/mp4"`, `duration_ms` là số nguyên > 0. Mỗi phần tử `media` đúng các key `media_id, media_role, is_primary, display_order, caption, mime_type, width_px, height_px, duration_ms`. **barbell-bench-press:** `equipment` có 3 phần tử, `[e.is_optional] == [false,false,true]`, phần tử cuối `code="power_rack"` |
| EXW-08 | `GET /api/v1/exercises/{id_or_slug}` (lỗi) | `test-draft-exercise`; `test-archived-exercise`; `test-deleted-exercise`; `id` của `test-draft-exercise` (đọc qua `db`); `khong-ton-tai`; `999999`; `99999999999` | Mọi ca: `404`, `error.code = "exercise_not_found"`, `details == []`. Không ca nào `500` |
| EXW-09 | `GET /api/v1/exercises/{id_or_slug}/alternatives` | `dumbbell-row`, không tham số | `200`, `Page`: `len(data) == 10`, `has_more == false`, `next_cursor == null`. Mỗi phần tử đúng các key `id, slug, name, difficulty_rank, is_curated, muscle_overlap, score`. Slug của 5 phần tử đầu == [`barbell-row`, `seated-cable-row`, `lat-pulldown`, `chin-up`, `pull-up`]. `data[0]` có `is_curated=true`, `muscle_overlap=1.0`, `score=1.55`. `data[1].is_curated=true`; `data[2].is_curated=false`. `score` không tăng dần theo thứ tự. Không có `dumbbell-row` |
| EXW-10 | `GET /api/v1/exercises/{id_or_slug}/alternatives` (máy bận, phân trang) | `dumbbell-row`. Lấy id thiết bị qua `db`. (a) `unavailable_equipment_id=<barbell>`; (b) `unavailable_equipment_id` = `barbell`, `seated_row_machine`, `lat_pulldown_machine`, `pull_up_bar` (lặp param); (c) `limit=3`, lần theo `next_cursor` | (a) 9 phần tử, không có `barbell-row`; `data[0].slug="seated-cable-row"`, `is_curated=true`. (b) slug == [`inverted-row`, `medicine-ball-slam`, `rowing-machine`, `childs-pose`, `ab-wheel-rollout`]. (c) Trang 1 slug == [`barbell-row`, `seated-cable-row`, `lat-pulldown`], `has_more=true`. Trang 2 == [`chin-up`, `pull-up`, `inverted-row`]. Gộp các trang được đúng 10 slug không trùng; trang cuối `has_more=false`, `next_cursor=null` |
| EXW-11 | `GET /api/v1/exercises/{id_or_slug}/alternatives` (lỗi) | `test-draft-exercise`; `khong-ton-tai`; `dumbbell-row` với `limit=0`; với `unavailable_equipment_id=abc`; với `cursor=!!!khong-phai-cursor` | 2 ca đầu: `404`, `error.code = "exercise_not_found"`. 3 ca sau: `422`, `error.code = "validation_error"`, `details[].field` lần lượt là, hoặc bắt đầu bằng: `limit`, `unavailable_equipment_id`, `cursor` |
| EXW-12 | `GET /api/v1/muscle-groups` | `auth_headers("demo")` | `200`; `pagination == {next_cursor: null, has_more: false}`. `data` có 6 nút gốc, `code` theo thứ tự [`chest`, `back`, `shoulders`, `arms`, `core`, `legs`]; đều `parent_id=null` và `body_region` khác null: `back` là `{id, code:"upper_body", name:"Thân trên"}`, `core` có `code="core"`, `legs` có `code="lower_body"`. Nút con: `back.children[].code == ["lats","traps","upper_back","lower_back"]`; `legs.children[].code == ["quads","hamstrings","glutes","calves","adductors"]`; `chest.children == []`. Tổng số nút (gốc + con) bằng số dòng `catalog.muscle_groups` đếm qua `db` (23). Nút `lats`: `name="Lưng xô"`, `name_en="Latissimus Dorsi"`, `parent_id` = id của `back`, `body_region=null`, `heatmap_region_key="lats"`, `base_recovery_hours=60`, `children=[]`. Mỗi nút đúng các key `id, code, name, name_en, parent_id, body_region, heatmap_region_key, base_recovery_hours, display_order, description, children` |
| EXW-13 | `GET /api/v1/equipment` | (a) `limit=100`; (b) không tham số, lần theo `next_cursor`; (c) `category_id=<id nhóm cable>` (đọc qua `db`) | (a) `200`. Số phần tử bằng số `catalog.equipment` có `deleted_at IS NULL` (27); `has_more=false`; `id` tăng dần; không có `code="test_retired_machine"`. Mỗi phần tử đúng các key `id, code, name, name_en, description, category, image_media_id, synonyms`. `dumbbell`: `name="Tạ đơn"`, `name_en="Dumbbell"`, `category == {id, code:"free_weight", name:"Tạ tự do"}`, `synonyms == ["tạ tay"]`, `image_media_id` là UUID. `cable_crossover`: `synonyms == ["máy cáp","tạ cáp"]`, không có nhãn AI `cable_crossover_machine`. (b) Trang đầu có 20 phần tử, `has_more=true`; gộp các trang được 27 `id` không trùng. (c) Tập `code` == {`cable_crossover`, `lat_pulldown_machine`, `seated_row_machine`} |
| EXW-14 | `GET /api/v1/equipment` (lỗi) | Lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `category_id=abc`; `category_id=40000`; sau cùng `category_id=9999` | 5 ca đầu: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor`, `category_id`, `category_id`. `category_id=9999`: `200`, `data == []` |
| EXW-15 | `GET /api/v1/plan-templates` | (a) không tham số; (b) `limit=4`, lần theo `next_cursor`; (c) lần lượt `goal_type_id=<id gain_muscle>`, `difficulty_level_id=<id beginner>`, `goal_type_id=9999` (id đọc qua `db`) | (a) `200`, `has_more=false`. Tập `id` == {`…001`, `…002`, `…003`, `…004`, `…005`, `…006`}; không có `…007` (draft), `…008` (archived), hay bất kỳ giáo án nào có `owner_user_id` khác null (đọc qua `db`). Mỗi phần tử đúng các key `id, name, description, goal_type_id, difficulty, duration_weeks, day_count, created_at`; `created_at` kết thúc bằng `Z`. Giá trị: `…002` có `name="Push / Pull / Legs"`, `goal_type_id` = id `gain_muscle`, `difficulty == {id, code:"intermediate", name:"Trung cấp", rank:2}`, `duration_weeks=12`, `day_count=3`; `…003` có `day_count=4`. (b) Trang 1 có 4 phần tử, `has_more=true`. Trang 2 có 2 phần tử, `has_more=false`, `next_cursor=null`. Gộp được 6 `id` không trùng. (c) Lần lượt: tập `id` == {`…002`, `…003`}; == {`…001`, `…005`, `…006`}; `data == []` |
| EXW-16 | `GET /api/v1/plan-templates` (lỗi) | Lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `goal_type_id=abc`; `difficulty_level_id=40000` | Mọi ca: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor`, `goal_type_id`, `difficulty_level_id` |
| EXW-17 | `catalog_service.list_exercises_for_ai_label(db, ai_label)` (không có route) | (a) `"cable_crossover_machine"`; (b) `"  CABLE_CROSSOVER_MACHINE "`; (c) `"test_retired_machine"`; (d) `"khong_co_nhan"` | (a) và (b) cho cùng kết quả: tập `slug` == {`cable-chest-fly`, `face-pull`, `cable-triceps-pushdown`, `cable-lateral-raise`, `cable-crunch`}; mọi phần tử có `equipment_id` = id của `cable_crossover`; `difficulty_rank` không giảm. Mỗi phần tử đúng các field `equipment_id, equipment_name, exercise_id, slug, exercise_name, difficulty_rank`. (c) và (d): danh sách rỗng (thiết bị đã xoá mềm không được ánh xạ) |
| EXW-18 | 6 endpoint của module, không đăng nhập | Không gửi header `Authorization` tới: `GET /exercises`, `GET /exercises/dumbbell-row`, `GET /exercises/dumbbell-row/alternatives`, `GET /muscle-groups`, `GET /equipment`, `GET /plan-templates` | Mọi ca: `401`, `error.code = "token_invalid"`, header `WWW-Authenticate: Bearer` |
| EXW-19 | 6 endpoint của module, thiếu permission | Persona `auth_headers("newbie")` (`…08`). **(a)** Xoá key Redis `perm:5eed0000-0000-4000-8000-000000000008`, chạy `DELETE FROM auth.user_roles WHERE user_id = '…08'` qua `db` (rollback cuối test), rồi gọi 6 endpoint như EXW-18. **(b)** Ghi Redis `perm:…08` = `["exercise:read"]`, rồi gọi lại 6 endpoint. Teardown luôn xoá key `perm:…08`. **Đối chứng:** `auth_headers("editor")` và `auth_headers("admin")` gọi 6 endpoint | (a) Cả 6 endpoint: `403`, `error.code = "permission_denied"`. (b) 3 endpoint `/exercises*`: `200`; `/muscle-groups`, `/equipment`, `/plan-templates`: `403`, `error.code = "permission_denied"`. Đối chứng: editor và admin nhận `200` ở cả 6. Sau test, Redis không còn key `perm:…08` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Quyền.**
   - Mọi endpoint cần đăng nhập và permission đọc tương ứng: `/exercises*` cần `exercise:read`, `/muscle-groups` cần `muscle_group:read`, `/equipment` cần `equipment:read`, `/plan-templates` cần `plan_template:read`. Dùng `Depends(require_permission(...))` (doc 04 §2.3, §8.1; `seeds/01_rbac.sql`). Mẫu mock ở doc 05 §5.2 cũng ghi "Công khai với người đã đăng nhập (`exercise:read`)".
   - `description` Swagger của mỗi endpoint ghi rõ permission (doc 04 §2.4).
   - Mọi persona seed đang active đều có quyền đọc. Vì vậy EXW-19 tạo tình huống thiếu quyền bằng cách xoá `user_roles` trong transaction rollback và ghi cache `perm:{user_id}` (doc 04 §2.4; tiền lệ AUTH-19).
2. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10:
   - `exercise_not_found` (§10.3: "không tồn tại / chưa xuất bản / đã xoá");
   - `validation_error`;
   - `token_invalid` (§10.1), đúng như `get_current_user` hiện trả;
   - `permission_denied`.
3. **Tìm kiếm (`GET /exercises`)** PHẢI gọi `catalog.fn_search_exercises`, không tự viết `LIKE` (doc 05 §2.5). Ánh xạ tham số:

   | Query param | Tham số hàm | Ràng buộc / ghi chú |
   |---|---|---|
   | `q` | `p_keyword` | ≤ 100 ký tự. Rỗng hoặc chỉ có khoảng trắng thì coi như không có từ khoá |
   | `muscle_group_id` | `p_muscle_group_ids` (`smallint[]`) | Lặp param (doc 05 §2.5). Mỗi giá trị trong khoảng 1–32767 |
   | `is_primary_only` | `p_primary_only` | Mặc định `false`. Tiền tố `is_` theo §2 "Boolean" |
   | `available_equipment_id` | `p_available_equipment_ids` (`integer[]`) | Lặp param. Mỗi giá trị trong khoảng 1–2147483647 |
   | `max_difficulty_rank` | `p_max_difficulty_rank` | 1–32767 |

   - Giới hạn trên của các tham số khớp kiểu `smallint`/`integer` của DB, để giá trị tràn kiểu trả `422` chứ không thành `500`.
   - Thứ tự kết quả giữ nguyên thứ tự hàm trả về: độ khó tăng dần, rồi mức khớp, rồi tên.
   - `thumbnail_media_id` và `difficulty_name` lấy thêm từ `catalog.v_exercise_cards` theo danh sách `id` của trang. Không được làm đổi thứ tự (dùng `WITH ORDINALITY` hoặc sắp lại theo vị trí).
   - Nhiều query param thì gom vào một model Pydantic, ví dụ `ExerciseSearchQuery` (coding-standards §1, §6; FastAPI 0.115 hỗ trợ `Annotated[Model, Query()]`).
4. **Cursor của `/exercises` và `/alternatives`.**
   - Hai hàm SQL chỉ hỗ trợ `limit`/`offset` (hoặc chỉ `limit`) và sắp theo điểm tính toán, nên không làm keyset được. Cursor mờ là `encode_cursor({"offset": n})`.
   - Lấy `limit + 1` dòng để xác định `has_more`. Với `/alternatives`, gọi hàm với `p_limit = offset + limit + 1` rồi cắt trong Python.
   - Response không bao giờ có `offset`/`total` (§5).
   - Cursor hỏng, hoặc thiếu `offset` là số nguyên ≥ 0, trả `422 validation_error`, `field="cursor"`. Dùng `decode_cursor` + `DataValidationError`.
   - `limit` mặc định 20, `ge=1, le=100` (§5).
   - Chấp nhận rủi ro lệch trang khi danh mục đổi giữa hai lần gọi, vì danh mục ít thay đổi.
5. **`/equipment`** dùng keyset theo `id ASC`, cursor `{"id": <int>}`. Bỏ thiết bị `deleted_at IS NOT NULL`. Lọc tuỳ chọn `category_id` (1–32767).
   - `synonyms` chỉ gồm alias `alias_type='synonym'`, sắp tăng dần. Lọc bằng literal SQL.
   - Không trả nhãn `ai_label`: nhãn này thuộc chức năng 7, và trả nó sẽ cần thêm enum `AliasType` vào `models/enums.py` (file core, `allow_core_changes: no`).
6. **`/plan-templates`.**
   - Giáo án mẫu là `owner_user_id IS NULL AND status='active' AND deleted_at IS NULL` (data-dictionary `training.workout_plans`; index `ix_workout_plans_templates`; test-dataset §1).
   - Keyset `(created_at DESC, id DESC)` bằng `decode_keyset_cursor(cursor, "created_at")` + `build_page` có sẵn.
   - `day_count` = số dòng `workout_plan_days` của giáo án ("số buổi/tuần suy ra từ số ngày").
   - Chỉ trả `goal_type_id`. Client tra tên qua `GET /api/v1/body/goal-types` của module Body, để không JOIN chéo schema `body`.
   - `difficulty` là `{id, code, name, rank}`, hoặc `null` nếu cột null.
   - Lọc tuỳ chọn `goal_type_id`, `difficulty_level_id` (1–32767).
7. **`/muscle-groups`** trả cây trong **một trang duy nhất** (`has_more=false`, `next_cursor=null`), không có `limit`/`cursor`. Căn cứ: danh mục giải phẫu cố định 23 nút; tiền lệ `body_service._single_page` cho danh mục tra cứu; `Page[T]` theo §5.
   - Nút gốc sắp theo `display_order, id`. `children` sắp theo `display_order, id`, dựng đệ quy (schema cho phép nhiều cấp).
   - `body_region` = `{id, code, name}` ở nút gốc và `null` ở nút con, đúng ràng buộc `ck_muscle_groups_region_on_root`.
8. **`id_or_slug`** (doc 05 §2.4).
   - Chuỗi khớp `^\d+$` thì tra theo `id`. Giá trị > 2147483647 trả `404` luôn, không truy vấn, để tránh lỗi tràn `integer`.
   - Chuỗi khác thì tra theo `slug`.
   - Chỉ nhận bài `status='published' AND deleted_at IS NULL`, ngược lại trả `404 exercise_not_found`.
   - `/alternatives` kiểm tra bài gốc theo cùng quy tắc **trước khi** gọi `fn_suggest_alternatives`, vì hàm này trả rỗng thay vì báo lỗi.
9. **Chi tiết bài tập** gồm `exercises` + `exercise_muscles` + `exercise_equipment` + `exercise_instructions` + `exercise_mistakes` + `exercise_media` (design-overview §8). Thứ tự cố định:

   | Danh sách | Thứ tự sắp |
   |---|---|
   | `muscles` | `role` (primary → secondary → stabilizer), `activation_ratio` giảm, `name` |
   | `equipment` | Bắt buộc trước, tuỳ chọn sau, rồi `name` |
   | `instructions` | `step_no` |
   | `mistakes` | `display_order`, `id` |
   | `media` | `display_order`, `media_role` |

   - `equipment` bỏ thiết bị đã xoá mềm.
   - `media` chỉ gồm file có `media.media_files.status='available' AND deleted_at IS NULL`. Trả `media_id` và metadata. **Không trả URL**, vì DB không lưu URL (design-overview §2); xem Q3.
   - Đọc `media.media_files` bằng `text()` chỉ đọc. Lý do: module Gallery & Media chưa có service, và đây là tiền lệ `crud/workout.py::get_published_exercise` đọc chéo schema chỉ đọc. Không import model/crud của module khác.
10. **Tên field boolean.**
    - Cột DB `ai_detectable` được trả thành `is_ai_detectable` (`Claude_api_respone.md` §2 "Boolean: tiền tố is_/has_").
    - `supports_ai_tracking` giữ nguyên tên, vì đã có trong contract `SessionExerciseResponse` của module Training; đổi tên một phía sẽ làm hai endpoint lệch nhau (Q6).
    - `is_unilateral`, `is_optional`, `is_primary`, `is_curated` trùng tên cột hoặc cột trả về của hàm.
11. **Kiểu dữ liệu** (CLAUDE.md §3, doc 05 §2.2–§2.4):
    - ID danh mục là số nguyên; ID giáo án và `media_id` là UUID.
    - Enum trả chuỗi trùng DB qua `ExerciseCategory`, `MechanicType`, `ForceType`, `MuscleRole`, `MediaRole`, `JointType`.
    - `numeric` trả số JSON (`float`); thời gian là ISO-8601 UTC hậu tố `Z`.
    - Đặt tên schema theo doc 05 §4: `ExerciseSummaryResponse`, `ExerciseDetailResponse`, `ExerciseAlternativeResponse`, `MuscleGroupResponse`, `EquipmentResponse`, `PlanTemplateSummaryResponse`; thành phần dùng lại `DifficultySchema`, `ExerciseMediaSchema`… Mỗi schema có `json_schema_extra` ví dụ lấy dữ liệu seed (slug `dumbbell-row`, `…002`).
12. **Service cho chức năng 7:** `list_exercises_for_ai_label(db, ai_label, limit=20)` bọc `catalog.fn_exercises_for_ai_label`, trả list `EquipmentExerciseSchema`. Module này không tạo route cho nó; route `/ai/equipment-scans` thuộc module AI (doc 05 §6.3).
13. **Ranh giới tầng** (doc 05 §6.1):
    - Endpoint mỏng.
    - Service ghép response và dựng cursor.
    - Crud chỉ truy vấn: `text()` cho hàm/view, hoặc ORM nếu tự tạo model `app/models/catalog.py` khớp DB.
    - Không gọi `commit` (module chỉ đọc).
    - Không sửa `app/models/training.py` hay code của Training.
14. **Redis trong test:** chỉ EXW-19 chạm Redis, và chỉ key `perm:…08`. Teardown PHẢI xoá key này, nếu không các test khác dùng newbie sẽ bị `403` trong 5 phút do cache. Không `FLUSHDB`. Fixture Redis đặt trong file test, không sửa `tests/conftest.py`.
15. Không cần thư viện mới. Không sửa file core, ngoại trừ đúng một dòng `include_router` và cập nhật dòng import trong `api/v1/router.py` (doc 05 §9.4; tiền lệ spec `auth-users`). Nếu thấy bắt buộc phải sửa core thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Câu hỏi mở: cần đăng ký mã `plan_template_not_found` ở §10 (đề xuất status 404) cho `GET /api/v1/plan-templates/{template_id}`, endpoint trả chi tiết các buổi và bài tập của giáo án mẫu để người dùng xem trước khi nhân bản. Khi đó trả 404 cho giáo án không tồn tại, nháp, đã lưu trữ hoặc là giáo án cá nhân. Chưa có trả lời thì endpoint này nằm ngoài phạm vi.
- **Q2.** Câu hỏi mở: cần đăng ký mã `equipment_not_found` và `muscle_group_not_found` ở §10 (đề xuất status 404) nếu nhóm cần `GET /equipment/{equipment_id}` và `GET /muscle-groups/{muscle_group_id}`. Hiện danh sách đã đủ cho Wiki nên chưa làm.
- **Q3.** Frontend lấy URL GIF/video/thumbnail bằng cách nào? Lựa chọn: backend sinh presigned URL S3 ngay trong response của Wiki, hoặc module Gallery & Media cung cấp route `/media/{media_id}/...`. Hiện module chỉ trả `media_id` + metadata. Lưu ý: file S3 của seed chưa tồn tại (test-dataset §4).
- **Q4.** Doc 05 §6.3 chưa có tiền tố cho bảng tra cứu `difficulty_levels`, `equipment_categories`, `body_regions`. Không thể đặt dưới `/exercises/...` vì sẽ trùng `/{id_or_slug}`. Đề xuất thêm `/difficulty-levels` vào §6.3 cho module Catalog. Trong lúc chờ: client lọc bằng `max_difficulty_rank`, còn nhãn độ khó, nhóm thiết bị và vùng cơ thể đã nằm sẵn trong response bài tập, thiết bị và nhóm cơ.
- **Q5.** API biên tập cho `content_editor` (CRUD/xuất bản bài tập, thiết bị + alias, nhóm cơ, giáo án mẫu) chưa có trong "Mô tả dự án". Có làm ở vòng sau không? Nếu có thì cần chốt thêm mã lỗi 409, ví dụ trùng `slug` hay `code`, đăng ký ở §10 trước.
- **Q6.** Field `supports_ai_tracking` (đã có trong contract Training) không theo quy tắc tiền tố `is_`/`has_` ở §2. Giữ nguyên ở cả hai module, hay đổi đồng loạt (breaking change, phải báo FE)? Hiện giữ nguyên.

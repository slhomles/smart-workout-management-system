---
module: workout-routine
branch: feat/add-workout-routine-api
commit_scope: workout
owner: member3
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Workout Routine (kiểm soát nhóm cơ để nghỉ): giáo án, lịch tập có cảnh báo phục hồi, Heatmap phục hồi, dự đoán phục hồi bằng AI

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend cho **chức năng số 2, Workout Routine (Kiểm soát nhóm cơ để nghỉ)** trong "Mô tả dự án". Người tập tự lập kế hoạch tập luyện mà không cần PT. Hệ thống theo dõi trạng thái phục hồi của từng nhóm cơ (Muscle Recovery Status) và cảnh báo khi người dùng xếp lịch tập lại một nhóm cơ chưa hồi phục. Bảng dưới cho biết bước nào của kịch bản do endpoint nào phục vụ:

| Bước (Mô tả dự án, mục 2) | Endpoint / thành phần |
|---|---|
| Lập kế hoạch tập luyện (mục đích cốt lõi) | `GET`/`POST /api/v1/workout-plans`: nhân bản giáo án mẫu hoặc tự soạn |
| 1. Theo dõi trạng thái cơ thể: Heatmap đỏ (cần nghỉ) / xanh (sẵn sàng) | `GET /api/v1/recovery/muscle-groups`, đọc view `training.v_muscle_recovery_status` |
| 2. Ghi nhận buổi tập, tính Volume = Set × Rep × Trọng lượng | **Đã có** ở `/workout-sessions` (PR #6; `total_volume_kg` lấy từ `training.v_session_summary`). Vòng này không sửa |
| 3. Đưa Volume qua AI để dự đoán tốc độ hồi phục, đếm ngược thời gian nghỉ | `POST /api/v1/workout-sessions/{session_id}/predict-recovery`. Đầu vào lấy từ `training.v_session_muscle_load`, gọi AI service (trong test **luôn mock**), ghi kết quả vào `training.recovery_predictions` |
| 4. Cảnh báo an toàn khi xếp lịch lại nhóm cơ chưa hồi phục | `POST /api/v1/scheduled-workouts`: nếu chưa xác nhận thì chặn (422, có `details` cho từng nhóm cơ). Nếu user xác nhận (`acknowledge_recovery_warning=true`) thì cho tạo và ghi `recovery_warning_ack_at`. Danh sách nhóm cơ đang sẵn sàng để gợi ý lấy qua `GET /recovery/muscle-groups?recovery_status=ready` |
| Xem lịch tập | `GET /api/v1/scheduled-workouts` |
| 5. Phân tích dài hạn ("Báo cáo phục hồi"): chu kỳ hồi phục | `GET /api/v1/recovery/predictions`: lịch sử dự đoán theo buổi tập và nhóm cơ. Vẽ biểu đồ là việc của giao diện |

Hiện trạng code (đã kiểm tra):
- **Đã có:**
  - `app/models/training.py`: `WorkoutSession`, `SessionExercise`, `ExerciseSet`, `SetRepEvent`.
  - `app/api/v1/endpoints/workout_sessions.py`, `app/services/workout_service.py`, `app/crud/workout.py`, `app/schemas/workout.py` (có `ExerciseRefSchema`).
  - `tests/integration/test_workout_api.py`.
  - Enum `PlanStatus`, `ScheduleStatus` trong `app/models/enums.py`.
  - `body_crud.get_user_timezone`, `body_crud.local_today`, `body_crud.db_now` (`app/crud/body.py`).
  - `httpx` trong `requirements.txt`, có tiền lệ gọi AI service ở `health_service.py`.
- **Chưa có:**
  - model `WorkoutPlan`, `WorkoutPlanDay`, `WorkoutPlanExercise`, `ScheduledWorkout`, `RecoveryPrediction`;
  - schema/crud/service/endpoint cho `/workout-plans`, `/scheduled-workouts`, `/recovery`;
  - client gọi AI dự đoán phục hồi.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| GET | `/api/v1/workout-plans` | Giáo án **của chính user** (không gồm giáo án mẫu, không gồm giáo án đã xoá mềm). Mỗi giáo án kèm đầy đủ buổi và bài. Sắp xếp `created_at DESC, id DESC`. Query: `status`, `limit`, `cursor`. Trả `Page[WorkoutPlanResponse]` | `workout:manage_own` |
| POST | `/api/v1/workout-plans` | Tạo giáo án theo một trong hai cách: (A) nhân bản giáo án mẫu: `source_plan_id` (+ `name?`, `status?`); (B) tự soạn: `name`, `description?`, `goal_type_id?`, `difficulty_level_id?`, `duration_weeks?`, `status?`, `days[]` (mỗi buổi gồm `name`, `notes?`, `exercises[]`). Trả `201` + `Location` + `WorkoutPlanResponse` | `workout:manage_own` |
| GET | `/api/v1/scheduled-workouts` | Lịch tập của user, sắp xếp `scheduled_date ASC, id ASC`. Query: `from`, `to` (`YYYY-MM-DD`, tính cả hai đầu), `status`, `limit`, `cursor`. Trả `Page[ScheduledWorkoutResponse]` | `workout:manage_own` |
| POST | `/api/v1/scheduled-workouts` | JSON `{scheduled_date, plan_day_id?, title?, notes?, acknowledge_recovery_warning=false}`. Kiểm tra phục hồi cơ (mục 6, ý 6). Trả `201` + `Location` + `ScheduledWorkoutResponse` | `workout:manage_own` |
| GET | `/api/v1/recovery/muscle-groups` | Heatmap: trạng thái phục hồi hiện tại của từng nhóm cơ có `heatmap_region_key` (18 vùng), đọc từ `training.v_muscle_recovery_status`. Sắp xếp `muscle_group_id ASC`. Query: `recovery_status`, `limit`, `cursor`. Trả `Page[MuscleRecoveryStatusResponse]` | `workout:manage_own` |
| GET | `/api/v1/recovery/predictions` | Lịch sử dự đoán phục hồi (Báo cáo phục hồi). Mỗi cặp (buổi tập, nhóm cơ) chỉ lấy bản có `predicted_at` mới nhất. Sắp xếp `trained_at DESC, session_id DESC, muscle_group_id ASC`. Query: `muscle_group_id`, `limit`, `cursor`. Trả `Page[RecoveryPredictionResponse]` | `workout:manage_own` |
| POST | `/api/v1/workout-sessions/{session_id}/predict-recovery` | Hành động: lấy tải theo nhóm cơ của buổi tập đã kết thúc, gọi AI dự đoán, upsert `training.recovery_predictions`. Trả `200` + `PredictRecoveryResponse` | `workout:manage_own` |

**Tiền tố route:** `/workout-plans`, `/scheduled-workouts`, `/workout-sessions`, `/recovery`, theo doc 05 §6.3 dòng "Training & Recovery", đặt dưới `/api/v1`. Giáo án mẫu (`/plan-templates`) thuộc module Catalog, không làm ở đây.

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/workout_routine.py`: **một** `router` gộp 3 router con `/workout-plans`, `/scheduled-workouts`, `/recovery`, tag Swagger `Workouts` (doc 05 §4).
  - `app/schemas/workout_routine.py` (giáo án, lịch tập) và `app/schemas/recovery.py`.
  - `app/services/workout_plan_service.py`, `app/services/schedule_service.py`, `app/services/recovery_service.py`, `app/services/recovery_ai_client.py`.
  - `app/crud/workout_plan.py`, `app/crud/schedule.py`, `app/crud/recovery.py`.
  - Test: `tests/integration/test_workout_routine_api.py`, `tests/unit/test_recovery_ai_client.py`.
- Sửa:
  - `app/models/training.py`: **thêm** lớp `WorkoutPlan`, `WorkoutPlanDay`, `WorkoutPlanExercise`, `ScheduledWorkout`, `RecoveryPrediction`, khớp `schemas/06_training.sql`. Không sửa các lớp đã có.
  - `app/api/v1/endpoints/workout_sessions.py`: thêm đúng 1 route `POST /{session_id}/predict-recovery`. Không đổi các route khác.
  - `app/api/v1/router.py`: thêm `workout_routine` vào dòng import và **đúng một dòng** `api_v1_router.include_router(workout_routine.router)`, đặt giữa `reports` và `workout_sessions` theo thứ tự chữ cái (doc 05 §9.4).

**Bảng/view DB:**
- Ghi: `training.workout_plans`, `training.workout_plan_days`, `training.workout_plan_exercises`, `training.scheduled_workouts`, `training.recovery_predictions`.
- Đọc:
  - view `training.v_muscle_recovery_status`, `training.v_session_muscle_load`;
  - `training.workout_sessions`;
  - chỉ đọc, qua `text()`: `catalog.exercises`, `catalog.exercise_muscles`, `catalog.muscle_groups` (`base_recovery_hours`), `catalog.difficulty_levels`, `body.fitness_goal_types`.

**Dùng lại code có sẵn, không viết lại:**
- `app/core/dependencies.py`: `require_permission`, `CurrentUser`. `app/core/database.py`: `get_db`.
- `app/schemas/base.py`: `Page`, `ERROR_RESPONSES`, `ErrorDetail`, `build_page`, `encode_cursor`, `decode_cursor`, `decode_keyset_cursor`.
- `app/core/exceptions.py`: `DataValidationError`, `NotFoundError`, `ConflictError`, `ServiceUnavailableError`.
- `app/crud/workout.py`: `get_session` (kiểm tra sở hữu và xoá mềm của buổi tập), `get_published_exercise`.
- `app/schemas/workout.py`: `ExerciseRefSchema` (`id, slug, name, supports_ai_tracking`).
- `app/crud/body.py`: `get_user_timezone`, `local_today`, `db_now`.
- `app/core/config.py`: `get_settings().AI_SERVICE_URL`.

## 3. Ngoài phạm vi

- **Mọi route `/{id}` cần mã 404 chưa đăng ký** (Q1, Q2):
  - `GET`/`PATCH`/`DELETE /workout-plans/{plan_id}`, sửa buổi hoặc bài trong giáo án;
  - `PATCH /scheduled-workouts/{id}` (bỏ qua, huỷ, dời lịch), `DELETE /scheduled-workouts/{id}`.
- Tự động dự đoán phục hồi khi kết thúc buổi tập, và worker chạy ngầm (Q6). Vòng này chỉ có endpoint hành động.
- Phương án dự phòng khi AI service lỗi, ví dụ dùng `base_recovery_hours` (Q7). Vòng này trả `503`.
- API báo đau mỏi cơ `muscle_soreness_reports` (Q9).
- Huấn luyện model PyTorch, code AI service, giao diện React Native (Heatmap, biểu đồ).
- Thống kê tuân thủ lịch (`v_weekly_adherence`): thuộc Dashboard, chức năng 3.
- Mock API (doc 05 §5): module làm logic thật luôn.
- **Không sửa:**
  - file core (trừ đúng 1 dòng import + 1 dòng `include_router` trong `router.py`);
  - `app/models/enums.py`, `tests/conftest.py`, seed, schema DB;
  - các route/hàm đã có của `/workout-sessions` (chỉ thêm route mới).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 2 Workout Routine.
- `docs/architecture/Claude_api_respone.md`: toàn bộ. Đặc biệt §2 (snake_case, `null`), §4 (201 + `Location`, POST hành động → 200), §5 (cursor), §10 (`validation_error`, `conflict`, `permission_denied`, `service_unavailable`, `token_invalid`, `exercise_not_found`, `workout_session_not_found`).
- `docs/architecture/05-tooling-workflow.md`:
  - §2.2: UUID cho dữ liệu user, số nguyên cho danh mục; số dẫn xuất lấy từ view;
  - §2.3: lịch dùng `ScheduleStatus`, "đã hoàn thành" suy ra từ buổi tập;
  - §2.5: `from`/`to`; §2.6;
  - §4: tag `Workouts`, tên schema; §6.1–§6.3; §9.4; §10.
- `docs/architecture/04-auth-strategy.md`: §2.2–§2.4 (`workout:manage_own`; editor không có quyền này; quy tắc sở hữu), §8.1.
- `docs/database/data-dictionary.md`:
  - schema `training` (toàn bộ, đặc biệt CHECK của `workout_plan_exercises`, trigger `trg_scheduled_workouts_plan_access`);
  - `catalog.muscle_groups`;
  - mục "Views…" (`v_muscle_recovery_status`, `v_session_muscle_load`).
- `docs/database/design-overview.md`: "Chức năng 2 — Workout Routine & phục hồi".
- SQL: `database/postgresql/schemas/06_training.sql`, `views/02_training.sql`.
- Seed:
  - `02_reference.sql` (nhóm cơ, `base_recovery_hours`, `heatmap_region_key`), `03_exercises.sql` (`exercise_muscles`);
  - `05_plan_templates.sql`, `90_test_users.sql` (hàm `clone_plan`, `schedule`, múi giờ), `91_test_catalog.sql` (giáo án mẫu …0007 draft, …0008 archived), `93_test_training.sql`, `94_test_power_user.sql`;
  - `docs/database/test-dataset.md` §1, §2 (ghi chú: không có dữ liệu `recovery_predictions`).
- `docs/guides/coding-standards.md`: §1 (≤ 4 tham số; gom query param vào model Pydantic dùng qua `Depends`), §4, §6.
- Code hiện có: `workout_sessions.py`, `workout_service.py`, `crud/workout.py`, `schemas/workout.py`, `health_service.py` (mẫu `httpx.AsyncClient` + `ServiceUnavailableError`), `tests/integration/test_workout_api.py`, `tests/conftest.py`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** theo test-dataset §2, UUID `5eed0000-0000-4000-8000-0000000000NN`:
  - `admin` = …01, `editor` = …02, `demo` = …03, `power` = …04, `dung` = …05;
  - `plateau` = …06, `inprogress` = …07, `newbie` = …08, `trainer` = …16.
- **Giáo án mẫu:** `T1`…`T8` = `5eed1000-0000-4000-8000-0000000000NN`. ID bài tập và nhóm cơ đọc qua `db` theo `slug`/`code`. ID ngày giáo án đọc qua `db` theo (tên giáo án, chủ sở hữu, `day_no`).
- **Fixture:** mọi test dùng `client`/`db` (transaction rollback). Trong một test, `now()` của DB không đổi (cùng transaction), nên các mốc như `now() + 59h` là chính xác.
- **Ngày "hôm nay" của user** đọc qua `db`, không hard-code: `SELECT (now() AT TIME ZONE '<tz>')::date`, `tz` lấy từ `auth.user_profiles`. Gọi tắt `TODAY`.
- **Dựng dữ liệu phục hồi qua `db`** (seed không có): `INSERT training.workout_sessions` (`status='completed'`, `started_at`/`ended_at` tương đối theo `now()`) rồi `INSERT training.recovery_predictions`.
- **AI service luôn được mock:** `monkeypatch.setattr(app.services.recovery_ai_client, "predict_recovery", fake)`. `fake` là hàm async ghi lại payload và số lần gọi. Không test nào gọi mạng thật.
- **Body lỗi:** đúng một key `error` gồm `code`, `message`, `details` (list) và `request_id`. **Body thành công:** không có `success`, `total`, `page`, `offset`. Thời điểm kết thúc bằng `Z`; ngày dạng `YYYY-MM-DD`; UUID là chuỗi; ID danh mục là số nguyên.
- **Bộ key (đúng tập):**
  - **KEYS-PLAN** = `id, name, description, source_plan_id, goal_type_id, difficulty_level_id, duration_weeks, status, days, created_at, updated_at`;
  - **KEYS-DAY** = `id, day_no, name, notes, exercises`;
  - **KEYS-PEX** = `id, order_no, exercise, target_sets, target_reps_min, target_reps_max, target_duration_seconds, target_weight_kg, target_rpe, rest_seconds, tempo_eccentric_s, tempo_pause_bottom_s, tempo_concentric_s, tempo_pause_top_s, notes`, với `exercise` = `{id, slug, name, supports_ai_tracking}`;
  - **KEYS-SCHED** = `id, scheduled_date, title, notes, status, plan_day, recovery_warning_ack_at, workout_session_id, is_completed, created_at`, với `plan_day` là `null` hoặc `{id, plan_id, plan_name, day_no, name}`;
  - **KEYS-MRS** = `muscle_group_id, muscle_code, muscle_name, heatmap_region_key, recovery_status, recovery_pct, remaining_hours, fatigue_score, last_trained_at, recovered_at, last_session_id, model_version`;
  - **KEYS-PRED** = `session_id, session_name, trained_at, muscle_group_id, muscle_code, muscle_name, model_version, fatigue_score, recovered_at, predicted_at`.
- **Buổi tập có tải dùng chung** (gọi tắt **BENCH-SESSION**, demo, qua API): `POST /workout-sessions {"name":"Ngực test"}` → thêm bài `barbell-bench-press` → 3 hiệp `{reps: 8, weight_kg: 60}` → `POST /{id}/finish {}`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| WRT-01 | `GET /api/v1/workout-plans` | `auth_headers("demo")`, không tham số | `200`; body có đúng 2 key `data`, `pagination`; `pagination == {next_cursor: null, has_more: false}`. Đúng 1 phần tử, đúng KEYS-PLAN: `name == "PPL của An"`, `status == "active"`, `source_plan_id == T2`, `duration_weeks == 12`, `goal_type_id` = id của `gain_muscle` (đọc qua `db`). `days` có `day_no` = `[1,2,3]`, `name` lần lượt `"Push – Ngực/Vai/Tay sau"`, `"Pull – Lưng/Tay trước"`, `"Legs – Chân/Mông"`; số bài lần lượt 6, 6, 5; mỗi buổi đúng KEYS-DAY, mỗi bài đúng KEYS-PEX, `order_no` tăng dần từ 1. Bài đầu buổi 1: `exercise.slug == "barbell-bench-press"`, `target_sets == 4`, `target_reps_min == 6`, `target_reps_max == 8`, `target_rpe == 8.0`, `rest_seconds == 150`, tempo `3/1/1/0`, `target_weight_kg == null`, `target_duration_seconds == null` |
| WRT-02 | `GET /api/v1/workout-plans` (lọc, phân trang, xoá mềm) | (a) `auth_headers("plateau")`, không tham số. (b) plateau `limit=1`, lần theo `next_cursor`. (c) plateau `status=archived`. (d) `auth_headers("trainer")` `status=draft` | (a) Tên lần lượt `["Giáo án tự tạo của Hải", "Full Body (cũ)"]`; không có `"Nháp – bỏ"` (đã xoá mềm) và không có giáo án mẫu. Giáo án tự tạo: `source_plan_id == null`, 2 buổi; bài thứ 3 của buổi 2 là `incline-treadmill-walk` với `target_duration_seconds == 1200`, `target_reps_min == null`. (b) Trang 1 có 1 phần tử, `has_more == true`; trang 2 có 1 phần tử, `has_more == false`, `next_cursor == null`; tổng 2 `id` không trùng. (c) Đúng 1 phần tử `"Full Body (cũ)"`, `status == "archived"`. (d) Đúng 1 phần tử `"Giáo án cho khách mới (nháp)"` |
| WRT-03 | `GET /api/v1/workout-plans` (lỗi, rỗng) | `auth_headers("demo")`, lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `cursor=encode_cursor({"foo": 1})`; `status=deleted`. Sau đó `auth_headers("newbie")` và `auth_headers("dung")`, không tham số | 5 ca đầu: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor`, `cursor`, `status`. newbie và dung (dung xếp lịch thẳng từ mẫu, không có giáo án riêng): `200`, `data == []`, `has_more == false` |
| WRT-04 | `POST /api/v1/workout-plans` (nhân bản mẫu) | (a) `auth_headers("newbie")`, `{"source_plan_id": T2}`. (b) `auth_headers("demo")`, `{"source_plan_id": T1, "name": "Full Body của An", "status": "draft"}` | (a) `201`; `Location == "/api/v1/workout-plans/<id>"`. Body đúng KEYS-PLAN: `name == "Push / Pull / Legs"` (mặc định bằng tên mẫu), `status == "active"`, `source_plan_id == T2`; `description`, `goal_type_id`, `difficulty_level_id`, `duration_weeks` bằng của T2. Qua `db`: dòng mới có `owner_user_id = …08`. Tập (`day_no`, `name`) của các buổi và tập (`day_no`, `order_no`, `exercise_id`, `target_sets`, `target_reps_min`, `target_reps_max`, `target_duration_seconds`, `target_weight_kg`, `target_rpe`, `rest_seconds`, 4 cột tempo) của các bài **bằng đúng** của T2. Mọi `id` buổi/bài đều mới (khác của T2). T2 không đổi (`updated_at` giữ nguyên). (b) `201`, `name == "Full Body của An"`, `status == "draft"`, 2 buổi, số bài 5 và 5 |
| WRT-05 | `POST /api/v1/workout-plans` (tự soạn) | `auth_headers("newbie")`, body hợp lệ gọi tắt **PLAN-BODY**: `{"name": "  Giáo án tự soạn  ", "description": "2 buổi/tuần", "goal_type_id": <lose_fat>, "difficulty_level_id": <beginner>, "duration_weeks": 6, "days": [{"name": "Thân trên", "exercises": [{"exercise_id": <barbell-bench-press>, "target_sets": 4, "target_reps_min": 6, "target_reps_max": 8, "target_weight_kg": 60, "target_rpe": 8, "rest_seconds": 150, "tempo_eccentric_s": 3, "tempo_pause_bottom_s": 1, "tempo_concentric_s": 1, "tempo_pause_top_s": 0}, {"exercise_id": <lat-pulldown>, "target_sets": 3, "target_reps_min": 10, "target_reps_max": 12}]}, {"name": "Cardio", "notes": "Đi bộ dốc", "exercises": [{"exercise_id": <incline-treadmill-walk>, "target_sets": 1, "target_duration_seconds": 1200}]}]}` | `201`, có `Location`. `name == "Giáo án tự soạn"` (đã `strip`), `source_plan_id == null`, `status == "active"`, `duration_weeks == 6`. `days[].day_no == [1, 2]`; `days[0].exercises[].order_no == [1, 2]`. Bài 1: `exercise.slug == "barbell-bench-press"`, `target_weight_kg == 60.0`, `target_rpe == 8.0`, tempo `3/1/1/0`. Bài 2: 4 cột tempo đều `null`, `notes == null`. `days[1].notes == "Đi bộ dốc"`; `days[1].exercises[0].target_duration_seconds == 1200`, `target_reps_min == null`. Qua `db`: 1 giáo án của …08, 2 buổi, 3 bài |
| WRT-06 | `POST /api/v1/workout-plans` (lỗi validation) | `auth_headers("newbie")`. Mỗi ca đổi đúng một chỗ so với PLAN-BODY. Lần lượt: (1) bỏ `name`; (2) `name = "   "`; (3) bỏ `days`; (4) `days = []`; (5) chỉ gửi `{"source_plan_id": T7}`; (6) `{"source_plan_id": T8}`; (7) `{"source_plan_id": <id "PPL của An" của demo>}`; (8) `{"source_plan_id": "00000000-0000-4000-8000-000000000000"}`; (9) PLAN-BODY + `source_plan_id = T2`; (10) `status = "archived"`; (11) bài đầu `target_sets = 0`; (12) bài đầu `target_reps_min = 12, target_reps_max = 8`; (13) bài 2 bỏ `target_reps_min`, `target_reps_max` (không có `target_duration_seconds`); (14) bài 2 chỉ có `tempo_eccentric_s = 3`; (15) bài đầu `target_rpe = 10.5`; (16) `days` có 32 phần tử hợp lệ; (17) `days[0].exercises = []`; (18) `goal_type_id = 9999`; (19) `difficulty_level_id = 9999`; (20) `duration_weeks = 105` | Mọi ca: `422`, `error.code = "validation_error"`. `details[].field` chứa, lần lượt: `name`, `name`, `days`, `days`, `source_plan_id`, `source_plan_id`, `source_plan_id`, `source_plan_id`, `days`, `status`, `days.0.exercises.0.target_sets`, một field bắt đầu bằng `days.0.exercises.0`, một field bắt đầu bằng `days.0.exercises.1`, một field bắt đầu bằng `days.0.exercises.1`, `days.0.exercises.0.target_rpe`, `days`, `days.0.exercises`, `goal_type_id`, `difficulty_level_id`, `duration_weeks`. Ca (5)–(8) có cùng `message` (không lộ giáo án có tồn tại hay không). Qua `db`: số dòng `training.workout_plans` không đổi. Không ca nào `500` |
| WRT-07 | `POST /api/v1/workout-plans` (bài tập không hợp lệ) | `auth_headers("newbie")`, PLAN-BODY, lần lượt thay `exercise_id` của bài 2 bằng: (a) id của `test-draft-exercise`; (b) id của `test-deleted-exercise`; (c) `999999` | Mọi ca: `404`, `error.code = "exercise_not_found"`. Qua `db`: không có dòng `workout_plans`/`workout_plan_days`/`workout_plan_exercises` mới (cả transaction bị huỷ) |
| WRT-08 | `GET /api/v1/scheduled-workouts` | `auth_headers("demo")`, `limit=100` | `200`, `has_more == false`. Số phần tử bằng số dòng `training.scheduled_workouts` của …03 (đếm qua `db`, = 19). Mỗi phần tử đúng KEYS-SCHED; dãy `scheduled_date` không giảm. Với **mọi** phần tử, so qua `db`: `workout_session_id` = id buổi tập chưa xoá mềm gắn với lịch (hoặc `null`); `is_completed` = có buổi tập `completed` chưa xoá mềm gắn với lịch. Có đúng 1 phần tử `title == "Tập bù Push"`: `recovery_warning_ack_at` khác `null`, `status == "planned"`, `plan_day.day_no == 1`, `plan_day.name == "Push – Ngực/Vai/Tay sau"`, `plan_day.plan_name == "PPL của An"`, `is_completed == false`. Có đúng 1 phần tử `status == "skipped"` (`notes == "Bận việc đột xuất"`, `is_completed == false`, `workout_session_id == null`) và đúng 1 phần tử `status == "cancelled"` (`notes == "Đổi lịch"`) |
| WRT-09 | `GET /api/v1/scheduled-workouts` (phân trang, lọc) | (a) `auth_headers("power")`, `limit=40`, lần theo `next_cursor` đến hết. (b) demo: `D0` = `scheduled_date` nhỏ nhất của …03 (qua `db`), gọi `from=D0+7&to=D0+13`. (c) demo `status=skipped`. (d) `auth_headers("inprogress")`, `limit=100` | (a) Mọi trang trừ trang cuối có đúng 40 phần tử và `has_more == true`; trang cuối `has_more == false`, `next_cursor == null`. Gộp lại được các `id` không trùng, số lượng bằng số lịch của …04 (qua `db`). Dãy `scheduled_date` gộp qua các trang không giảm. (b) Mọi `scheduled_date` nằm trong `[D0+7, D0+13]`; số phần tử bằng số dòng của …03 trong khoảng đó (qua `db`). (c) Đúng 1 phần tử. (d) Lịch gắn buổi `in_progress` "Circuit B": `workout_session_id` khác `null`, `is_completed == false`. Lịch gắn buổi `abandoned`: `is_completed == false`, `workout_session_id` khác `null`. Lịch gắn buổi "Circuit A" (`completed`): `is_completed == true`. Có 1 phần tử `status == "cancelled"`, `notes == "Bận họp"` |
| WRT-10 | `GET /api/v1/scheduled-workouts` (lỗi, rỗng) | `auth_headers("demo")`, lần lượt: `from=2026-13-01`; `from=2026-05-10&to=2026-05-09`; `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `status=completed`. Sau đó `auth_headers("newbie")`, không tham số | 6 ca đầu: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `from`, `to`, `limit`, `limit`, `cursor`, `status`. newbie: `200`, `data == []`, `has_more == false`, `next_cursor == null` |
| WRT-11 | `POST /api/v1/scheduled-workouts` (thành công) | (a) `auth_headers("demo")`: `{"scheduled_date": TODAY, "title": "  Chạy bộ công viên ", "notes": "5 km"}`. (b) demo: `{"scheduled_date": TODAY+2, "plan_day_id": <ngày 3 của "PPL của An">}`. (c) `auth_headers("newbie")`: `{"scheduled_date": TODAY+1, "plan_day_id": <ngày 1 của T1>}` | Mọi ca: `201`; `Location == "/api/v1/scheduled-workouts/<id>"`; body đúng KEYS-SCHED; `status == "planned"`, `is_completed == false`, `workout_session_id == null`, `recovery_warning_ack_at == null`. (a) `title == "Chạy bộ công viên"`, `plan_day == null`, `notes == "5 km"`. (b) `title == null`, `plan_day == {id: <ngày 3>, plan_id: <id PPL của An>, plan_name: "PPL của An", day_no: 3, name: "Legs – Chân/Mông"}`. (c) `plan_day.plan_id == T1`, `plan_day.plan_name == "Full Body cho người mới"`. Qua `db`: dòng mới có `user_id` đúng persona, `scheduled_date` đúng ngày gửi |
| WRT-12 | `POST /api/v1/scheduled-workouts` (cảnh báo phục hồi) | `auth_headers("demo")`. Chuẩn bị qua `db`: buổi tập S của …03 (`completed`, `started_at = now()-2h`, `ended_at = now()-1h`), một dự đoán (S, `chest`, `'test-v1'`, `fatigue_score` 80, `recovered_at = now()+60h`). `PUSH` = ngày 1, `LEGS` = ngày 3 của "PPL của An". Lần lượt: (a) `{"scheduled_date": TODAY+1, "plan_day_id": PUSH}`; (b) như (a) + `"acknowledge_recovery_warning": true`; (c) `{"scheduled_date": TODAY+1, "plan_day_id": LEGS}`; (d) `{"scheduled_date": TODAY+4, "plan_day_id": PUSH, "acknowledge_recovery_warning": true}` | (a) `422`, `error.code = "validation_error"`; `details` có đúng 1 phần tử với `field == "acknowledge_recovery_warning"`, `code == "muscle_not_recovered"`, `message` chứa `"Ngực"`. Qua `db`: không có lịch mới. (b) `201`; `recovery_warning_ack_at` khác `null` và cách `SELECT now()` ≤ 60 giây. (c) `201`, `recovery_warning_ack_at == null` (buổi chân không có nhóm cơ chính là ngực). (d) `201`, `recovery_warning_ack_at == null`: tới đầu ngày `TODAY+4` ngực đã hồi phục nên không có gì để xác nhận |
| WRT-13 | `POST /api/v1/scheduled-workouts` (lỗi validation) | `auth_headers("demo")` trừ khi ghi khác. Lần lượt: (1) `{"scheduled_date": TODAY}` (không có `plan_day_id`, không có `title`); (2) `title="x"`, `scheduled_date = TODAY-1`; (3) `plan_day_id` = ngày 1 của "Upper/Lower của Bình" (của power); (4) `plan_day_id = "00000000-0000-4000-8000-000000000000"`; (5) `plan_day_id` = ngày 1 của T7 (mẫu nháp); (6) `auth_headers("power")`, `plan_day_id` = ngày 1 của "PPL (giai đoạn trước)" (archived); (7) `auth_headers("plateau")`, `plan_day_id` = ngày 1 của "Nháp – bỏ" (đã xoá mềm); (8) `title` dài 151 ký tự; (9) `title="x"`, `notes` dài 501 ký tự; (10) `title="x"`, `scheduled_date="2026-02-30"`; (11) `plan_day_id="abc"`; (12) `title="x"`, `acknowledge_recovery_warning="maybe"` | Mọi ca: `422`, `error.code = "validation_error"`. `details[].field` chứa lần lượt: `plan_day_id`, `scheduled_date`, `plan_day_id`, `plan_day_id`, `plan_day_id`, `plan_day_id`, `plan_day_id`, `title`, `notes`, `scheduled_date`, `plan_day_id`, `acknowledge_recovery_warning`. Ca (3), (4), (5) có cùng `message`. Qua `db`: số dòng `training.scheduled_workouts` không đổi. Không ca nào `409`/`500` |
| WRT-14 | `GET /api/v1/recovery/muscle-groups` (chưa có dự đoán) | (a) `auth_headers("demo")`, không tham số. (b) `auth_headers("newbie")` | (a) `200`, `pagination == {next_cursor: null, has_more: false}`, đúng 18 phần tử, mỗi phần tử đúng KEYS-MRS. Tập `muscle_code` bằng tập `code` của `catalog.muscle_groups` có `heatmap_region_key IS NOT NULL` (qua `db`). `muscle_group_id` là số nguyên, tăng dần. Mọi phần tử có `recovery_status == "ready"`, `recovery_pct == 100`, `remaining_hours == 0.0`, và `fatigue_score`, `last_trained_at`, `recovered_at`, `last_session_id`, `model_version` đều `null`. Phần tử `muscle_code == "chest"` có `muscle_name == "Ngực"`, `heatmap_region_key == "chest"`. (b) Giống (a): 18 phần tử, đều `ready` |
| WRT-15 | `GET /api/v1/recovery/muscle-groups` (có dự đoán) | `auth_headers("demo")`. Chuẩn bị qua `db`: buổi S (…03, `completed`, `started_at = now()-2h`, `ended_at = now()-1h`) với các dự đoán `'test-v1'`: `chest` (80, `now()+59h`), `triceps` (45, `now()+1h`), `front_delts` (30, `now()-1h`). Buổi S2 của …03 đã xoá mềm (`ended_at = now()-30min`, `deleted_at = now()`) với dự đoán `quads` (90, `now()+70h`). Buổi S3 của power (…04, `ended_at = now()-1h`) với dự đoán `lats` (90, `now()+70h`). Gọi: (a) không tham số; (b) `recovery_status=fatigued`; (c) `recovery_status=recovering`; (d) `recovery_status=ready` | (a) `chest`: `recovery_status == "fatigued"`, `recovery_pct == 5`, `remaining_hours == 59.0`, `fatigue_score == 80.0`, `last_session_id == S`, `model_version == "test-v1"`, `last_trained_at` = `ended_at` của S. `triceps`: `"recovering"`, `recovery_pct == 82`, `remaining_hours == 1.0`. `front_delts`: `"ready"`, `recovery_pct == 100`. `quads` (dự đoán của buổi đã xoá) và `lats` (của user khác): `"ready"`, `last_session_id == null`. (b) Đúng 1 phần tử `chest`. (c) Đúng 1 phần tử `triceps`. (d) Đúng 16 phần tử, không có `chest`, `triceps`. Giá trị % theo đường cong mũ của migration `0003_recovery_base_v2` (spec `be-recovery-base-v2.md`; trước đó tuyến tính cho 2 và 50) |
| WRT-16 | `GET /api/v1/recovery/muscle-groups` (phân trang, lỗi) | `auth_headers("demo")`. (a) `limit=5`, lần theo `next_cursor` đến hết. (b) Lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `cursor=encode_cursor({"foo": 1})`; `recovery_status=red` | (a) Các trang có 5, 5, 5, 3 phần tử; `has_more` lần lượt `true, true, true, false`; trang cuối `next_cursor == null`; gộp được 18 `muscle_group_id` không trùng và tăng dần. (b) Mọi ca: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor`, `cursor`, `recovery_status` |
| WRT-17 | `GET /api/v1/recovery/predictions` | `auth_headers("demo")`. Chuẩn bị qua `db` (…03): buổi A (`name='A'`, `ended_at = now()-50h`) với `chest` (70, `now()+10h`, `'test-v1'`) và `triceps` (40, `now()-20h`, `'test-v1'`). Buổi B (`name='B'`, `ended_at = now()-1h`) với `chest` `'test-v1'` (80, `now()+59h`, `predicted_at = now()-10min`) và `chest` `'test-v2'` (85, `now()+60h`, `predicted_at = now()`). Buổi C đã xoá mềm với `quads`. Buổi D của power với `lats`. Gọi: (a) không tham số; (b) `muscle_group_id=<chest>`; (c) `limit=2`, lần theo `next_cursor` | (a) `200`; đúng 3 phần tử, đúng KEYS-PRED, theo thứ tự (B, chest), (A, chest), (A, triceps). Phần tử (B, chest) có `model_version == "test-v2"`, `fatigue_score == 85.0`, `session_name == "B"`, `trained_at` = `ended_at` của B. Không có phần tử nào của C, D hay `'test-v1'` của B. (b) Đúng 2 phần tử: (B, chest), (A, chest). (c) Trang 1: 2 phần tử, `has_more == true`. Trang 2: 1 phần tử (A, triceps), `has_more == false`, `next_cursor == null` |
| WRT-18 | `GET /api/v1/recovery/predictions` (lỗi, rỗng) | `auth_headers("demo")`, lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `muscle_group_id=abc`; `muscle_group_id=0`. Sau đó: demo `muscle_group_id=9999`; `auth_headers("newbie")` không tham số | 5 ca đầu: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor`, `muscle_group_id`, `muscle_group_id`. Hai ca sau: `200`, `data == []`, `has_more == false` |
| WRT-19 | `POST /api/v1/workout-sessions/{session_id}/predict-recovery` (thành công, upsert) | `auth_headers("demo")`, dựng BENCH-SESSION (id `S`, `ended_at` = `E` lấy từ response finish). `fake` trả `{"model_version": "recovery-test-1", "predictions": [{chest, 72.5, E+60h}, {triceps, 40.0, E+36h}, {front_delts, 35.0, E+30h}]}`. (a) Gọi POST. (b) Đổi `fake` để `chest` trả `fatigue_score` 65.0, gọi lại. (c) `GET /recovery/muscle-groups` | (a) `200`; body có đúng các key `session_id, model_version, predictions`; `session_id == S`, `model_version == "recovery-test-1"`. `predictions` có 3 phần tử đúng KEYS-PRED, sắp `muscle_group_id` tăng dần; `chest.fatigue_score == 72.5`, `chest.recovered_at` == `E+60h` (ISO `Z`). `fake` được gọi đúng 1 lần với payload: `session_id == S`, `user_id == …03`, `trained_at == E`, `muscle_loads` khớp từng dòng `training.v_session_muscle_load` của S (đọc qua `db`; riêng `previous_trained_at` kiểm ở BERB-01 của `be-recovery-base-v2.md`, `personal_factor` ở BERP-05, BERP-07 của `be-recovery-personalization.md`), gồm `chest` với `direct_sets == 3`, `total_reps == 24`, `weighted_volume_kg == 1440.0`, `base_recovery_hours == 48` (60 trước migration `0003_recovery_base_v2`). Qua `db`: 3 dòng `recovery_predictions` của S. (b) `200`; qua `db` vẫn đúng 3 dòng (upsert theo khoá `(session_id, muscle_group_id, model_version)`), `chest.fatigue_score == 65.0`. (c) `chest`: `recovery_status == "fatigued"`, `last_session_id == S`, `model_version == "recovery-test-1"` |
| WRT-20 | `POST /api/v1/workout-sessions/{session_id}/predict-recovery` (không có tải, trạng thái, sở hữu) | `fake` đếm số lần gọi. (a) demo: `POST /workout-sessions {"name":"Trống"}` rồi `finish` ngay, không có bài; gọi predict. (b) `auth_headers("inprogress")` với id buổi `in_progress` của …07 (qua `db`). (c) demo với id buổi `completed` mới nhất của power. (d) inprogress với id buổi "Buổi nhập nhầm" (đã xoá mềm). (e) demo với `00000000-0000-4000-8000-000000000000`. (f) demo với `session_id = "abc"` | (a) `200`, body `== {"session_id": <id>, "model_version": null, "predictions": []}`. (b) `409`, `error.code = "conflict"`. (c), (d), (e) `404`, `error.code = "workout_session_not_found"`. (f) `422`, `error.code = "validation_error"`, `details[].field == "session_id"`. Sau mọi ca `fake` có số lần gọi = 0; qua `db` không có dòng `recovery_predictions` mới |
| WRT-21 | `POST /api/v1/workout-sessions/{session_id}/predict-recovery` (AI lỗi) | `auth_headers("demo")`, dựng BENCH-SESSION. (a) `fake` ném `recovery_ai_client.RecoveryServiceError("down")`. (b) `fake` ném `RecoveryServiceError("invalid_response")`. (c) `fake` trả hợp lệ nhưng có thêm dự đoán cho `quads` (không có trong `muscle_loads`) | Mọi ca: `503`, `error.code = "service_unavailable"`. `details` lần lượt là `[{"field": "ai_service", "message": <chuỗi>, "code": "down"}]`, `[{… "code": "invalid_response"}]`, `[{… "code": "invalid_response"}]`. `message` không chứa tên exception hay URL. Qua `db`: không có dòng `recovery_predictions` nào của buổi này |
| WRT-22 | `app/services/recovery_ai_client.predict_recovery` (unit, không DB) | Gọi với payload hợp lệ và `transport=httpx.MockTransport(handler)`: (a) handler trả `200` `{"model_version":"recovery-v1","predictions":[{"muscle_group_id":1,"fatigue_score":72.5,"recovered_at":"2026-11-29T10:00:00Z"}]}`; (b) handler ném `httpx.ConnectError`; (c) handler trả `500`; (d) handler trả `200` với `fatigue_score: 150`; (e) handler trả `200` với body `"khong-phai-json"`; (f) handler trả `200` thiếu `model_version` | (a) Trả object có `model_version == "recovery-v1"`, 1 dự đoán, `recovered_at` là datetime có múi giờ. Request đã gửi: method `POST`, URL == `get_settings().AI_SERVICE_URL.rstrip("/") + "/recovery/predict"`, body JSON có đúng các key `session_id, user_id, trained_at, muscle_loads`. (b), (c) Ném `RecoveryServiceError` với `reason == "down"`. (d), (e), (f) Ném `RecoveryServiceError` với `reason == "invalid_response"` |
| WRT-23 | 7 endpoint của module, không đăng nhập | Không gửi header `Authorization`, body/tham số hợp lệ: `GET`/`POST /workout-plans` (PLAN-BODY), `GET`/`POST /scheduled-workouts` (`{"scheduled_date": TODAY, "title": "x"}`), `GET /recovery/muscle-groups`, `GET /recovery/predictions`, `POST /workout-sessions/<id buổi completed của demo>/predict-recovery` | Mọi ca: `401`, `error.code = "token_invalid"`, header `WWW-Authenticate: Bearer`. Không có dòng mới trong `workout_plans`, `scheduled_workouts`, `recovery_predictions` |
| WRT-24 | 7 endpoint của module, thiếu permission | `auth_headers("editor")` (content_editor **không** có `workout:manage_own`, theo `01_rbac.sql`) gọi 7 endpoint như WRT-23. **Đối chứng:** `auth_headers("admin")` gọi `GET /workout-plans`, `GET /scheduled-workouts`, `GET /recovery/muscle-groups`, `GET /recovery/predictions` | editor: cả 7 trả `403`, `error.code = "permission_denied"`. Không có dòng mới, `fake` không được gọi. admin: cả 4 trả `200`. `/workout-plans`, `/scheduled-workouts`, `/recovery/predictions` có `data == []` (không thấy dữ liệu của user khác). `/recovery/muscle-groups` có 18 phần tử đều `ready` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Quyền.**
   - Cả 7 endpoint dùng `Depends(require_permission("workout", "manage_own"))`, giống `workout_sessions.py`. Căn cứ: doc 04 §2.2–§2.3; `seeds/01_rbac.sql` (`workout:manage_own` = "Quản lý giáo án, lịch tập, buổi tập của chính mình").
   - `description` trên Swagger ghi rõ quyền (doc 04 §2.4).
   - Dữ liệu luôn lọc theo `current.id`; không bao giờ nhận `user_id` từ request (doc 05 §2.6).
   - Dự đoán phục hồi **không** đòi thêm `ai:use`: người dùng không trực tiếp dùng tính năng AI, chỉ kích hoạt tính toán trên dữ liệu của chính mình.
2. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10:
   - `validation_error`, `permission_denied`, `token_invalid` (§10.1, đúng như `get_current_user` hiện trả), `service_unavailable`;
   - `exercise_not_found`, `workout_session_not_found` (§10.3);
   - `conflict` (buổi tập còn `in_progress`; doc 05 §3.3: 409 cho "trạng thái không cho phép"; Q4).
   
   Không dùng `workout_plan_not_found` hay `scheduled_workout_not_found` (chưa đăng ký; Q1, Q2). Tham chiếu tới giáo án hoặc buổi giáo án trong **body** mà không hợp lệ thì trả `422 validation_error`, gắn với field đó, và dùng **cùng một message** cho "không tồn tại", "của người khác", "không dùng được". Như vậy không lộ sự tồn tại (doc 04 §2.4; tiền lệ spec `progress-gallery` GAL-10). Riêng `exercise_id` dùng `404 exercise_not_found`, nhất quán với `POST /workout-sessions/{id}/exercises` đã có.
3. **Giáo án (`/workout-plans`).**
   - Danh sách: `owner_user_id = current.id AND deleted_at IS NULL`, sắp `created_at DESC, id DESC`, cursor qua `decode_keyset_cursor(cursor, "created_at")` + `build_page` (lấy `limit + 1`). `limit` mặc định 20, `ge=1, le=100`. `status` là `PlanStatus`.
   - Buổi và bài được nhúng trong mỗi giáo án (route chi tiết chưa có, Q1). Tải bằng 3 truy vấn: trang giáo án, các buổi theo `plan_id = ANY(...)`, các bài kèm `catalog.exercises` theo `plan_day_id = ANY(...)`. Không N+1. Buổi sắp theo `day_no`, bài sắp theo `order_no`.
   - **Nhân bản** (`source_plan_id` có giá trị):
     - nguồn phải là giáo án mẫu `owner_user_id IS NULL AND status='active' AND deleted_at IS NULL` (data-dictionary `workout_plans`; index `ix_workout_plans_templates`), nếu không thì `422 source_plan_id`;
     - gửi kèm `days` thì `422 days`;
     - `name` mặc định bằng tên mẫu; sao chép `description`, `goal_type_id`, `difficulty_level_id`, `duration_weeks` và toàn bộ buổi/bài, giống hàm `test_seed.clone_plan`; `source_plan_id` = id mẫu;
     - thực hiện bằng `INSERT … SELECT` trong crud, một transaction.
   - **Tự soạn:**
     - `name` bắt buộc sau `strip()` (1–150 ký tự), kiểm tra trong service bằng `DataValidationError(field="name")`;
     - `days` bắt buộc, 1–31 phần tử (`ck_workout_plan_days_day_no`); mỗi buổi có `name` 1–100 ký tự, `notes?`, `exercises` 1–30 phần tử;
     - `day_no` và `order_no` do server gán theo thứ tự mảng (bắt đầu từ 1).
   - Ràng buộc từng bài, khớp CHECK DB, viết bằng `Field(...)`:
     - `target_sets` 1–20; `target_reps_min`/`target_reps_max` 1–100 và max ≥ min; `target_duration_seconds` 1–7200; phải có `target_reps_min` hoặc `target_duration_seconds`;
     - `target_weight_kg` 0–1000; `target_rpe` 1–10; `rest_seconds` 0–900;
     - 4 cột tempo, mỗi cột 0–20, có đủ cả 4 hoặc không có cột nào;
     - `notes` ≤ 500.
     
     Các ràng buộc chéo field dùng `model_validator` của schema bài tập, nên `details[].field` có dạng `days.<i>.exercises.<j>`.
   - `goal_type_id` (`body.fitness_goal_types`) và `difficulty_level_id` (`catalog.difficulty_levels`) được kiểm tra tồn tại trong service, sai thì `422` kèm field tương ứng. `duration_weeks` 1–104.
   - `status` khi tạo chỉ được `draft` hoặc `active` (mặc định `active`); `archived` → `422 status`.
   - Bài tập phải `published` và chưa xoá, kiểm tra bằng `workout_crud.get_published_exercise`, sai thì `404 exercise_not_found`. Mọi kiểm tra chạy **trước** khi ghi; commit một lần ở service.
4. **Lịch tập (`GET /scheduled-workouts`).**
   - Các query param (`from`, `to`, `status`, `limit`, `cursor`) gom vào một model Pydantic dùng qua `Depends` (coding-standards §1, §6). `from` dùng `alias="from"`.
   - `from`/`to` là `date`, tính cả hai đầu; `from > to` → `422 to`. `status` là `ScheduleStatus`.
   - Sắp `scheduled_date ASC, id ASC`; cursor `{scheduled_date, id}` qua `encode_cursor`/`decode_cursor`, cursor hỏng → `422 cursor`.
   - `workout_session_id` = buổi tập chưa xoá mềm gắn với lịch (`uq_workout_sessions_scheduled_workout` bảo đảm tối đa một buổi).
   - `is_completed` = buổi đó có `status='completed'`. Căn cứ: doc 05 §2.3, "đã hoàn thành" suy ra từ buổi tập, không có trong `ScheduleStatus`.
   - `plan_day` lấy qua JOIN `workout_plan_days` + `workout_plans` (`plan_name`), kể cả khi là giáo án mẫu.
5. **Tạo lịch (`POST /scheduled-workouts`), kiểm tra theo thứ tự**, mọi lỗi trả `422 validation_error`:
   1. Pydantic: `scheduled_date` là `date`; `title` ≤ 150; `notes` ≤ 500; `plan_day_id` là UUID; `acknowledge_recovery_warning` là bool (mặc định `false`). Chuỗi rỗng sau `strip()` thành `null`.
   2. Không có cả `plan_day_id` lẫn `title` → field `plan_day_id` (khớp `ck_scheduled_workouts_has_content`).
   3. `scheduled_date` < ngày hôm nay theo múi giờ user (`body_crud.get_user_timezone` + `local_today`) → field `scheduled_date`.
   4. `plan_day_id` phải thuộc giáo án của chính user (`deleted_at IS NULL`, `status <> 'archived'`) **hoặc** giáo án mẫu (`owner_user_id IS NULL AND status='active' AND deleted_at IS NULL`). Nếu không → field `plan_day_id`, cùng một message.

      Phải kiểm tra trước khi insert, vì trigger `trg_scheduled_workouts_plan_access` ném `check_violation` không có tên constraint, mà handler `IntegrityError` hiện tại sẽ dịch lỗi đó thành `409 conflict`.
   5. Kiểm tra phục hồi (ý 6).
6. **Kiểm tra phục hồi khi xếp lịch** (Mô tả dự án bước 4; COMMENT `scheduled_workouts`: "app cảnh báo; nếu user vẫn xác nhận thì ghi `recovery_warning_ack_at`"; design-overview "Chức năng 2").
   - Chỉ áp dụng khi có `plan_day_id`. Buổi tự do (chỉ có `title`) không có nhóm cơ đích nên không kiểm tra.
   - Nhóm cơ đích = các `muscle_group_id` có `role='primary'` trong `catalog.exercise_muscles` của các bài thuộc buổi giáo án.
   - Một nhóm cơ đích bị coi là **chưa hồi phục** cho ngày D nếu dòng của nó trong `training.v_muscle_recovery_status` (lọc `user_id`) có `recovered_at > greatest(now(), (D::timestamp AT TIME ZONE <tz user>))`, tức là chưa hồi phục tại đầu ngày D (hoặc tại hiện tại, nếu D là hôm nay). Không tự tính lại % hồi phục (doc 05 §2.2).
   - Có nhóm chưa hồi phục và `acknowledge_recovery_warning` là `false`: ném `DataValidationError` với mỗi nhóm một `ErrorDetail(field="acknowledge_recovery_warning", code="muscle_not_recovered", message="<tên nhóm cơ> chưa hồi phục, dự kiến hồi phục lúc <recovered_at ISO Z>")`, và không ghi gì (Q3). Gợi ý nhóm cơ sẵn sàng: client gọi `GET /recovery/muscle-groups?recovery_status=ready`.
   - Có nhóm chưa hồi phục và `acknowledge_recovery_warning` là `true`: tạo lịch với `recovery_warning_ack_at = now()`.
   - Không có nhóm nào chưa hồi phục: tạo lịch, `recovery_warning_ack_at = null` dù client gửi `true`.
7. **Heatmap (`GET /recovery/muscle-groups`).**
   - Đọc `training.v_muscle_recovery_status WHERE user_id = :uid` bằng `text()`.
   - `recovery_status` trả đúng chuỗi của view (`fatigued`/`recovering`/`ready`). View trả `text`, không phải enum DB, nên kiểu trong schema là `Literal[...]` đặt ở `app/schemas/recovery.py`, **không** thêm vào `enums.py` (file core).
   - `recovery_pct` kiểu `int`, `remaining_hours`/`fatigue_score` kiểu `float`. Giữ nguyên giá trị view trả, kể cả `remaining_hours = 0.0` khi chưa có dữ liệu (`greatest(0, NULL) = 0`).
   - Sắp `muscle_group_id ASC`; cursor `{"muscle_group_id": n}` qua `encode_cursor`/`decode_cursor`, thiếu key hoặc sai kiểu → `422 cursor`.
   - Danh sách luôn là `Page[T]`, dù chỉ có 18 dòng (Claude_api_respone §5).
8. **Lịch sử dự đoán (`GET /recovery/predictions`).**
   - Nguồn: `recovery_predictions` ⨝ `workout_sessions` (`user_id = :uid`, `deleted_at IS NULL`) ⨝ `catalog.muscle_groups` (design-overview: "Lịch sử `recovery_predictions` ⨝ `workout_sessions`").
   - `trained_at = coalesce(ended_at, started_at)`, cùng định nghĩa với view.
   - Mỗi (session, nhóm cơ) chỉ lấy bản có `predicted_at` mới nhất (`DISTINCT ON`).
   - Sắp `trained_at DESC, session_id DESC, muscle_group_id ASC`; cursor `{trained_at, session_id, muscle_group_id}`.
   - `muscle_group_id` (query) là số nguyên `ge=1`; giá trị không tồn tại thì trả danh sách rỗng `200`.
9. **Dự đoán phục hồi (`POST /workout-sessions/{session_id}/predict-recovery`).**
   - Căn cứ: Mô tả dự án bước 3; design-overview: đầu vào `v_session_muscle_load`, đầu ra `recovery_predictions`. Là hành động phi-CRUD nên trả `200` (Claude_api_respone §4; doc 05 §2.1, giống `/finish`).
   - Trình tự trong `recovery_service.predict_for_session(db, user_id, session_id)`:
     1. `workout_crud.get_session`; không có, của người khác hoặc đã xoá → `404 workout_session_not_found`.
     2. `status == in_progress` → `ConflictError("conflict", …)` (Q4).
     3. Đọc tải: `v_session_muscle_load` của buổi, JOIN `catalog.muscle_groups.base_recovery_hours`. Rỗng thì trả `{session_id, model_version: null, predictions: []}` và **không** gọi AI.
     4. Gọi `recovery_ai_client.predict_recovery(payload)` **qua thuộc tính module**, để test `monkeypatch` được.
     5. Mọi `muscle_group_id` trả về phải có trong tải, nếu không → `invalid_response`.
     6. Upsert `INSERT … ON CONFLICT (session_id, muscle_group_id, model_version) DO UPDATE SET fatigue_score, recovered_at, predicted_at = now()`.
     7. Commit một lần.
   - Lỗi AI → `ServiceUnavailableError` với `details=[ErrorDetail(field="ai_service", message="Dịch vụ dự đoán phục hồi tạm thời không khả dụng", code=<reason>)]`, `reason` ∈ {`down`, `invalid_response`}. Không ghi gì, log chi tiết ở server. Giống mẫu `health_service` (Q8).
10. **Client AI (`app/services/recovery_ai_client.py`).** Đây là hợp đồng **tạm** phía backend, chờ AI team xác nhận (Q5). Mọi test đều mock.
    - `async def predict_recovery(payload: RecoveryPredictionInput, *, transport: httpx.AsyncBaseTransport | None = None) -> RecoveryPredictionOutput`. Gửi `POST {AI_SERVICE_URL.rstrip('/')}/recovery/predict` với JSON `payload.model_dump(mode="json")`, timeout là hằng số module 10 giây (không thêm biến cấu hình, vì `config.py` là file core).
    - `RecoveryPredictionInput` = `{session_id: UUID, user_id: UUID, trained_at: datetime, muscle_loads: [{muscle_group_id: int, direct_sets: int, effective_sets: float, total_reps: int, weighted_volume_kg: float, avg_rpe: float | None, base_recovery_hours: int}]}`.
    - `RecoveryPredictionOutput` = `{model_version: str (1–50), predictions: [{muscle_group_id: int, fatigue_score: float 0–100, recovered_at: datetime có múi giờ}]}`, khớp CHECK và kiểu cột của `recovery_predictions`.
    - `httpx.HTTPError` hoặc status ngoài 2xx → `RecoveryServiceError("down")`. JSON hỏng hoặc sai schema → `RecoveryServiceError("invalid_response")`.
    - Không log `user_id` ở mức INFO trở lên (coding-standards §4).
11. **Response và tên schema** (doc 05 §4):
    - `WorkoutPlanResponse` (+ `WorkoutPlanDayResponse`, `WorkoutPlanExerciseResponse`, `exercise` dùng lại `ExerciseRefSchema`), `CreateWorkoutPlanRequest`;
    - `ScheduledWorkoutResponse`, `CreateScheduledWorkoutRequest`;
    - `MuscleRecoveryStatusResponse`, `RecoveryPredictionResponse`, `PredictRecoveryResponse`.

    Bộ key đúng như KEYS-* ở mục 5. Field không có giá trị trả `null`, không bỏ field. ID danh mục là số nguyên; thời điểm là ISO-8601 UTC hậu tố `Z`. Có `json_schema_extra` với ví dụ lấy từ seed demo ("PPL của An", T2).
12. **201 + `Location`** theo §4: `/api/v1/workout-plans/{id}`, `/api/v1/scheduled-workouts/{id}`. Route GET chi tiết tương ứng chưa làm (Q1, Q2); `Location` vẫn là URI định danh resource theo contract (tiền lệ `progress-gallery`).
13. **Ranh giới tầng** (doc 05 §6.1, §6.3):
    - Endpoint mỏng; service giữ nghiệp vụ và commit; crud chỉ truy vấn (ORM cho bảng `training`, `text()` cho view và bảng danh mục chỉ đọc).
    - Chỉ **đọc** `catalog.*`/`body.fitness_goal_types`/`auth.user_profiles`, qua `text()` hoặc hàm crud có sẵn (`get_published_exercise`, `get_user_timezone`). Không ghi chéo module.
    - Mỗi hàm ≤ 40 dòng, ≤ 4 tham số; mỗi file ≤ 300 dòng (coding-standards §1).
14. **Test:**
    - Dữ liệu phục hồi tạo qua `db` trong transaction rollback; không commit, không sửa seed (doc 05 §10).
    - AI luôn mock bằng `monkeypatch` (`predict_recovery`) hoặc `httpx.MockTransport` (unit). Không gọi `AI_SERVICE_URL` thật.
    - Mốc ngày và giờ đọc qua `db` vì seed là dữ liệu tương đối (test-dataset: "Thời gian tương đối").
    - Không sửa `tests/conftest.py`; helper đặt trong file test.
15. Không thêm thư viện (`httpx` đã có). Không sửa file core, trừ đúng 1 dòng import và 1 dòng `include_router` trong `api/v1/router.py` (doc 05 §9.4). Nếu thấy bắt buộc phải sửa core thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Câu hỏi mở: cần đăng ký mã `workout_plan_not_found` ở §10 (đề xuất status 404) cho `GET`/`PATCH`/`DELETE /api/v1/workout-plans/{plan_id}` (xem chi tiết, đổi tên/trạng thái, xoá mềm `204`) và các route sửa buổi/bài trong giáo án. Giáo án không tồn tại, của user khác, đã xoá mềm hoặc là giáo án mẫu đều trả 404. Chưa có trả lời thì các route này nằm ngoài phạm vi.
- **Q2.** Câu hỏi mở: cần đăng ký mã `scheduled_workout_not_found` ở §10 (đề xuất status 404) cho `PATCH /api/v1/scheduled-workouts/{id}` (đánh dấu `skipped`/`cancelled`, dời ngày; dời ngày phải chạy lại kiểm tra phục hồi) và `DELETE /api/v1/scheduled-workouts/{id}` (`204`).
- **Q3.** Cảnh báo phục hồi đang trả `422 validation_error`, mỗi nhóm cơ một phần tử trong `details` với `details[].code = "muscle_not_recovered"`. Có muốn đăng ký mã riêng `muscle_not_recovered` ở §10 (đề xuất status 409 hoặc 422) không? Nhóm có muốn thêm dữ liệu có cấu trúc (`muscle_group_id`, `recovered_at`) cho client không? Hiện chỉ có trong `message`. Đổi sau khi merge là breaking change (doc 05 §1.2).
- **Q4.** Dự đoán phục hồi cho buổi còn `in_progress` đang trả mã chung `conflict` (409). Có muốn đăng ký mã riêng `session_still_in_progress` ở §10 (đề xuất status 409) không?
- **Q5.** Hợp đồng với AI service chưa có tài liệu (doc 05 §1.3: "hợp đồng riêng"). Backend đang giả định `POST {AI_SERVICE_URL}/recovery/predict` với payload/response như mục 6, ý 10. AI team xác nhận giúp. Có cần gửi thêm lịch sử tải các buổi trước và `muscle_soreness_reports` (design-overview: "+ lịch sử, `muscle_soreness_reports`") không?
- **Q6.** Có cần tự động dự đoán khi `POST /workout-sessions/{id}/finish` (Mô tả dự án bước 3: "hệ thống chạy ngầm") qua worker/hàng đợi không? Vòng này chỉ có endpoint hành động gọi đồng bộ.
- **Q7.** Khi AI service lỗi, có muốn dùng phương án dự phòng là `catalog.muscle_groups.base_recovery_hours` ("thời gian phục hồi tham chiếu khi chưa đủ dữ liệu cá nhân hoá"), ví dụ ghi với `model_version = 'baseline'` thay vì trả `503` không? Nếu có thì cần chốt công thức `fatigue_score`.
- **Q8.** Ý nghĩa của `service_unavailable` ở §10 hiện chỉ nêu "PostgreSQL, Redis". Đề xuất bổ sung "AI service" vào cột ý nghĩa, để khớp với cách dùng ở WRT-21 (status 503 như cũ).
- **Q9.** Có cần API báo đau mỏi cơ (`POST`/`GET /api/v1/recovery/soreness-reports`, bảng `training.muscle_soreness_reports`, nhãn thực tế cho AI) không? "Mô tả dự án" không đặc tả bước này.
- **Q10.** Kiểm tra phục hồi đang chỉ xét nhóm cơ có `role='primary'`. Có cần xét cả `secondary`, ví dụ tay sau khi đẩy ngực, có thể kèm ngưỡng `activation_ratio` không?

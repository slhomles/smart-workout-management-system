---
module: set-rep-tempo
branch: feat/add-video-analysis-jobs
commit_scope: video-jobs
owner: member3
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Đếm Set/Rep và Đo Tempo: job phân tích video, nhận kết quả và ghi rep/tempo vào sổ tập

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend cho **chức năng số 6, Đếm Set/Rep và Đo Tempo**, trong "Mô tả dự án". Mục đích là tự động hoá việc ghi sổ tập: số rep, tempo từng pha, tempo trung bình, để người tập không phải tự đếm. Module **không chạy mô hình AI**. Kịch bản realtime trên thiết bị (FSM + MediaPipe) đã được module Training phục vụ. Module này làm **luồng video phía server**: người dùng gửi video của một hiệp đã ghi, backend tạo job trong hàng đợi, worker AI xử lý rồi báo kết quả về, và backend ghi rep/tempo vào sổ tập **qua service của module Training**.

| Bước (Mô tả dự án, mục 6) | Thành phần phục vụ |
|---|---|
| 1–4: bật Auto-Tracker, nhận START, đo pha xuống, ghi 1 rep (FSM trên thiết bị) | React Native + MediaPipe, **ngoài phạm vi** |
| 5 (realtime): kết thúc hiệp, điền 10 reps, mức tạ, tempo trung bình | **Đã có:** `POST /api/v1/workout-sessions/{id}/exercises/{se_id}/sets` với `rep_events`, `source='ai_realtime'` (`workout_service.create_set`, design-overview §8 "Chức năng 6"). Module này không sửa |
| 5 (video): người dùng gửi video của một hiệp đã ghi để AI đếm rep và đo tempo | `POST /api/v1/ai/video-jobs` tạo `ai.pose_analyses (mode='video_server')` và `ai.video_analysis_jobs (queued)` (design-overview §8, dòng 1B) |
| Worker nhận job, xử lý, báo kết quả/lỗi | Service `video_job_service.start_job`, `record_result`, `record_failure` (mục 2.2). Kết quả ghi `set_rep_events` + `exercise_sets.reps/source='ai_video'` qua service Training mới `workout_ai_service` |
| Xem trạng thái job | `GET /api/v1/ai/video-jobs` |
| Xem tempo trung bình / TUT sau khi xử lý xong | **Đã có:** `GET /api/v1/workout-sessions/{id}/exercises/{se_id}/sets/{set_id}` (đọc `training.v_set_tempo`) |

Hiện trạng code (đã kiểm tra bằng Glob/Grep):
- **Đã có:**
  - `app/models/training.py` (`ExerciseSet`, `SetRepEvent`, …), `app/crud/workout.py`, `app/services/workout_service.py` (273 dòng, **không sửa**), `app/schemas/workout.py` (`RepEventInput`), `app/models/media.py` (`MediaFile`).
  - `app/models/enums.py`: `AnalysisMode`, `JobStatus`, `LogSource`.
  - `app/core/exceptions.py`: `NotFoundError` (mặc định `not_found`), `ConflictError` (mặc định `conflict`), `DataValidationError`.
  - `app/core/dependencies.py`: `require_permission`, `CurrentUser`.
  - `app/schemas/base.py`: `Page`, `ERROR_RESPONSES`, `ErrorDetail`, `decode_keyset_cursor`, `build_page`, `encode_cursor`.
  - `app/crud/body.py`: `db_now`.
  - View `ai.v_pose_analysis_details` (`views/05_ai.sql`) và `training.v_set_tempo`.
- **Chưa có:** `app/models/ai.py`. Spec `posture-correction` cũng định tạo file này nhưng chưa làm. Ngoài ra chưa có schema, crud, service, endpoint cho `/ai/video-jobs`, chưa có service Training dành cho module AI, và chưa có route upload `/media`.
- **Seed:** không có dữ liệu `ai.*` và `training.set_rep_events`; mọi hiệp có `source='manual'` (test-dataset, đầu file). Seed **không có** video `available`: chỉ có `users/khoa/uploads/tmp-fresh.mp4` ở trạng thái `pending_upload`. Schema `test_seed` bị xoá sau khi seed (`99_test_cleanup.sql`). Vì vậy test tự chèn `media.media_files` bằng SQL thường qua `db`, và mọi thứ được rollback.

## 2. Phạm vi

### 2.1. Endpoint HTTP

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/api/v1/ai/video-jobs` | JSON `CreateVideoJobRequest` `{set_id, source_video_media_id}`. Tạo phân tích `video_server` + job `queued` cho một hiệp của chính user, trong **một transaction**. Trả **`202`** + `Location: /api/v1/ai/video-jobs/{id}` + `VideoJobResponse` | `ai:use` |
| GET | `/api/v1/ai/video-jobs` | Job video của chính user, sắp `created_at DESC, id DESC`. Query: `status` (`JobStatus`), `set_id` (int), `limit` (mặc định 20, 1..100), `cursor`. Trả `Page[VideoJobResponse]` | `ai:use` |

### 2.2. Service cho worker (gọi trong process, kiểm chứng bằng pytest; chưa có route HTTP, xem Q1)

| Hàm (`app/services/video_job_service.py`) | Mô tả |
|---|---|
| `start_job(db, job_id: UUID, worker_id: str) -> None` | `queued` → `processing`, `started_at = now`, `attempt_count += 1`, ghi `worker_id` |
| `record_result(db, job_id: UUID, req: VideoJobResultRequest) -> None` | `queued`/`processing` → `completed`. Cập nhật `pose_analyses`, gọi `workout_ai_service.apply_ai_rep_events(..., LogSource.AI_VIDEO)`, commit một lần |
| `record_failure(db, job_id: UUID, req: VideoJobFailureRequest) -> None` | `queued`/`processing` → `failed` kèm `error_message` |

Service Training mới (`app/services/workout_ai_service.py`, thuộc module Training, cùng owner member3), là API công khai cho module AI:

| Hàm | Mô tả |
|---|---|
| `get_owned_set_context(db, user_id, set_id) -> OwnedSetContext` | Dataclass `set_id, session_exercise_id, session_id, exercise_id, exercise_name, supports_ai_tracking`. Hiệp không tồn tại / của user khác / buổi đã xoá mềm → `NotFoundError("exercise_set_not_found", "Không tìm thấy hiệp tập")` |
| `apply_ai_rep_events(db, set_id, rep_events: list[RepEventInput], source: LogSource) -> None` | **Không commit.** Khoá hiệp `FOR UPDATE`, xoá `set_rep_events` cũ của hiệp, chèn rep mới, đặt `reps = len(rep_events)`, `source = source`. `rep_events` rỗng thì không đổi gì. Hiệp không có → `NotFoundError("exercise_set_not_found", …)` |

**Tiền tố route:** `/ai/video-jobs`, theo doc 05 §6.3 dòng "AI (API cầu nối)". Không đụng `/ai/pose-analyses`, `/ai/equipment-scans`, `/workout-sessions`.

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/video_jobs.py`: `router = APIRouter(prefix="/ai/video-jobs", tags=["AI"])`.
  - `app/schemas/video_job.py`: `CreateVideoJobRequest`, `VideoJobResponse`, `VideoJobResultRequest`, `VideoJobFailureRequest`.
  - `app/services/video_job_service.py`, `app/crud/video_job.py`.
  - `app/services/workout_ai_service.py` (Training).
  - `app/models/ai.py`: nếu file **đã có** (module `posture-correction` merge trước) thì chỉ thêm `VideoAnalysisJob`. Nếu **chưa có** thì tạo với `PoseAnalysis` và `VideoAnalysisJob`, khớp đúng `schemas/07_ai.sql` (schema `ai`, tên/kiểu cột, enum qua `pg_enum`).
  - Test: `tests/integration/test_video_jobs_api.py`, `tests/unit/test_video_job_schemas.py`.
- Sửa:
  - `app/crud/workout.py`: **chỉ thêm** hàm truy vấn cho `workout_ai_service` (ngữ cảnh hiệp theo user, khoá hiệp, xoá rep events). Không sửa hàm cũ.
  - `app/api/v1/router.py`: thêm `video_jobs` vào dòng import và **đúng một dòng** `api_v1_router.include_router(video_jobs.router)` theo thứ tự chữ cái (sau `reports`, trước `workout_sessions`; doc 05 §9.4).

**Bảng/view DB:**
- Ghi: `ai.pose_analyses`, `ai.video_analysis_jobs`. `training.exercise_sets` (`reps`, `source`) và `training.set_rep_events` chỉ được ghi **qua** `workout_ai_service`.
- Đọc:
  - `ai.v_pose_analysis_details` (đã lọc buổi xoá mềm, có `user_id`, `session_id`, `exercise_id`, `exercise_name`).
  - `media.media_files`: chỉ đọc bằng `text()` trong `crud/video_job.py`, vì module Gallery chưa có service.

**Dùng lại, không viết lại:** `require_permission`, `CurrentUser`, `get_db`, `Page`, `ERROR_RESPONSES`, `ErrorDetail`, `decode_keyset_cursor`, `build_page`, `NotFoundError`, `ConflictError`, `DataValidationError`, `pg_enum`, các enum `AnalysisMode`/`JobStatus`/`LogSource`, `RepEventInput`, `body_crud.db_now`.

## 3. Ngoài phạm vi

- Mô hình AI (YOLOv8-Pose, FSM), worker trong `ai-services`, mọi lời gọi HTTP tới `AI_SERVICE_URL`. Hàng đợi là chính các dòng `video_analysis_jobs` ở trạng thái `queued` (design-overview §5 "Hàng đợi job video": worker lấy job bằng `FOR UPDATE SKIP LOCKED`). Không đẩy message sang Redis/RabbitMQ (SRT-13).
- Route HTTP cho worker (`…/{id}/start|result|failure`) và xác thực worker (Q1).
- `GET /api/v1/ai/video-jobs/{id}`, `POST …/{id}/cancel`: chờ mã 404 (Q2).
- Upload video (`/media`, module `progress-gallery`) (Q4). Push notification, `notified_at` (Q5).
- Lỗi tư thế `ai.posture_issues` và quỹ đạo thanh tạ `ai.bar_path_points` trong kết quả video (Q6).
- Retry/requeue job lỗi (`ai_job:retry`), màn hình admin hàng đợi (`ai_job:read`) (Q10).
- Luồng realtime `/workout-sessions` (đã có); giao diện React Native.
- **Không sửa:**
  - file core (trừ đúng dòng import + 1 dòng include trong `router.py`);
  - `tests/conftest.py`, seed, schema DB;
  - `workout_service.py`, `schemas/workout.py`, `models/training.py`, `endpoints/workout_sessions.py`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 6 (và mục 5 Option 1B cho luồng video/hàng đợi).
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §1, §3, §4 (POST hành động bất đồng bộ → 202), §5, §6 (`Location`), §10 (`validation_error`, `permission_denied`, `not_found`, `conflict`, `token_invalid`, `exercise_set_not_found` ở §10.3).
- `docs/architecture/05-tooling-workflow.md`: §2.1 (202 cho job video AI), §2.2–§2.4, §2.6, §4, §6.1–§6.3 (gọi chéo module qua service), §9.4, §10.
- `docs/architecture/04-auth-strategy.md`: §2.1 ("kể cả upload video phân tích dùng chung `ai:use`"), §2.2–§2.4, §8.
- `docs/database/design-overview.md`: §5 (trigger `trg_video_analysis_jobs_mode`, index hàng đợi), §8 "Chức năng 5" dòng 1B, "Chức năng 6".
- `docs/database/data-dictionary.md`: `ai.pose_analyses`, `ai.video_analysis_jobs`, `training.exercise_sets`, `training.set_rep_events`, `media.media_files`.
- SQL:
  - `schemas/07_ai.sql`: `ck_video_analysis_jobs_completed`, `_failed`, `_times`, `_attempts`, `_distinct_media`, `ck_pose_analyses_*`;
  - `schemas/06_training.sql`: `ck_set_rep_events_*`, `pk_set_rep_events`;
  - `schemas/03_media.sql`: `ck_media_files_available`, `uq_media_files_object`;
  - `views/05_ai.sql`, `views/02_training.sql` (`v_set_tempo`).
- Seed: `01_rbac.sql`, `03_exercises.sql` (`supports_ai_tracking`), `93_test_training.sql`, `94_test_power_user.sql`, `95_test_media_reports.sql`; `docs/database/test-dataset.md` §2.
- `docs/guides/coding-standards.md`: toàn bộ. Hàm ≤ 40 dòng, file ≤ 300 dòng, ≤ 4 tham số; vì vậy **không** thêm vào `workout_service.py`.
- Code hiện có: `workout_service.py` (mẫu kiểm tra sở hữu, `create_set` ghi `SetRepEvent`), `crud/workout.py`, `schemas/workout.py` (`RepEventInput`, kiểm tra `rep_no` liên tục), `endpoints/workout_sessions.py` (mẫu `Location`), `tests/integration/test_workout_api.py`, `tests/conftest.py`, `docs/features/posture-correction.md` (ranh giới với module này).

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** (test-dataset §2), UUID `5eed0000-0000-4000-8000-0000000000NN`: `admin` = …01, `editor` = …02, `demo` = …03, `power` = …04, `inprogress` = …07, `trainer` = …16.
- **Fixture:** `client`, `db` (transaction rollback), `auth_headers(persona)` của `tests/conftest.py`. Mọi id đọc qua `db`, không hard-code. Helper đặt trong file test của module.
- **Hiệp seed** (đọc qua `db`):
  - `S1`, `S2`: hiệp `set_no = 1` của bài `barbell-back-squat` trong buổi tập (chưa xoá mềm) **mới nhất** và **thứ 2** của demo có bài này, sắp `workout_sessions.started_at DESC`. `SESS(Sx)` là `session_id`, `SE(Sx)` là `session_exercise_id` của hiệp.
  - `HAMMER`: một hiệp của demo, bài `hammer-curl` (`supports_ai_tracking = false`).
  - `POWER_SET`: một hiệp của power, buổi chưa xoá mềm, bài có `supports_ai_tracking = true`.
  - `DELETED_SET`: hiệp `push-up` trong buổi **đã xoá mềm** "Buổi nhập nhầm" của inprogress.
  - `TRAINER_SET`: một hiệp `barbell-back-squat` của trainer.
- `SQUAT_ID`, `SQUAT_NAME`: `catalog.exercises.id`, `name` của slug `barbell-back-squat`.
- **Media test** `VID(owner, status='available', mime='video/mp4', deleted=False)`: `INSERT INTO media.media_files (uploaded_by_user_id, bucket, object_key, mime_type, size_bytes, checksum_sha256, status, deleted_at) VALUES (owner, 'smart-workout-media', 'tests/srt/<uuid4>.mp4', mime, 1000, repeat('a', 64), status, <now() nếu deleted>) RETURNING id`. Đặt tên:
  - `V_DEMO` = `VID(demo)`, `V_POWER` = `VID(power)`, `V_INPROG` = `VID(inprogress)`, `V_TRAINER` = `VID(trainer)`;
  - `V_PENDING` = `VID(demo, 'pending_upload')`, `V_DELETED` = `VID(demo, deleted=True)`;
  - `V_SYS`, `V_SYS2` = `VID(NULL)` (video kết quả do hệ thống sinh).
  - `IMG_DEMO` = `media_files.id` có `object_key = 'users/demo/progress/w00-front.jpg'` (seed, `image/jpeg`, `available`).
- **Body** `J(set, media)` = `{"set_id": set, "source_video_media_id": media}`.
- **REPS3** = 3 phần tử `RepEventInput`:
  - `{rep_no 1, start_offset_ms 0, eccentric_ms 3000, pause_bottom_ms 200, concentric_ms 1000, pause_top_ms 300, min_joint_angle_deg 78.5, max_joint_angle_deg 172.0, is_full_rom true}`;
  - `{rep_no 2, start_offset_ms 4600, eccentric_ms 2900, pause_bottom_ms 100, concentric_ms 1100, pause_top_ms 300}`;
  - `{rep_no 3, start_offset_ms 9000, eccentric_ms 3100, pause_bottom_ms 0, concentric_ms 900, pause_top_ms 0, is_full_rom false}`.
- **RES(media, reps)** = `VideoJobResultRequest(model_name="yolov8_pose", model_version="8.2.1", result_video_media_id=media, overall_score=85, correct_form_pct=90, feedback_summary="Tempo đều, hạ chậm 3 giây", rep_events=reps)`.
- **KEYS-VJ** (đúng tập key của `VideoJobResponse`): `id, pose_analysis_id, set_id, session_id, exercise_id, exercise_name, status, source_video_media_id, result_video_media_id, model_name, model_version, overall_score, correct_form_pct, detected_rep_count, feedback_summary, queued_at, started_at, finished_at, analyzed_at, created_at`. Không có `user_id`, `worker_id`, `error_message`, `attempt_count`, `priority`, `notified_at`.
- **Kiểu JSON:**
  - `id`, `pose_analysis_id`, `session_id`, `*_media_id` là chuỗi UUID hoặc `null`;
  - `set_id`, `exercise_id`, `detected_rep_count` là số nguyên JSON (hoặc `null`);
  - `overall_score`, `correct_form_pct` là số JSON hoặc `null`;
  - thời điểm là ISO-8601 kết thúc bằng `Z` hoặc `null`.
- **Body lỗi** có đúng một key `error` gồm `code`, `message`, `details` (list), `request_id`. Body thành công không có `success`, `total`, `page`.
- **Lỗi ở service** (SRT-14..20) được kiểm bằng `pytest.raises(<lớp>)` và thuộc tính `status_code`, `code`, `details[].field` của `AppException`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| SRT-01 | `POST /api/v1/ai/video-jobs` | `auth_headers("demo")`, body `J(S1, V_DEMO)` | `202`; header `Location == "/api/v1/ai/video-jobs/<id>"`. Body đúng KEYS-VJ:<br>- `status == "queued"`, `set_id == S1`, `session_id == SESS(S1)`, `exercise_id == SQUAT_ID`, `exercise_name == SQUAT_NAME`;<br>- `source_video_media_id == V_DEMO`, `result_video_media_id == null`;<br>- `model_name == "yolov8_pose"`, `model_version == "8.2.0"`;<br>- `overall_score`, `correct_form_pct`, `detected_rep_count`, `feedback_summary`, `started_at`, `finished_at`, `analyzed_at` đều `null`; `queued_at`, `created_at` khác null, có `Z`.<br>**Qua `db`:** đúng 1 dòng `ai.pose_analyses` có `id = pose_analysis_id`, `mode = 'video_server'`, `set_id = S1`, `analyzed_at IS NULL`. Đúng 1 dòng `ai.video_analysis_jobs` có `id` này: `status = 'queued'`, `priority = 5`, `attempt_count = 0`, `worker_id IS NULL`. Dòng `training.exercise_sets` của `S1` không đổi (`reps`, `source = 'manual'`, `updated_at`), và không có `set_rep_events` cho `S1` |
| SRT-02 | `POST /api/v1/ai/video-jobs` (gửi lặp, dùng lại video) | `auth_headers("demo")`: (a) `J(S1, V_DEMO)` hai lần; (b) `J(S2, V_DEMO)` | Mọi lần `202`, có `Location`. (a) hai `id` khác nhau, hai `pose_analysis_id` khác nhau; qua `db` có đúng 2 job gắn với `S1` (không chặn trùng, mục 6 ý 7). (b) `set_id == S2`, `session_id == SESS(S2)`, `source_video_media_id == V_DEMO` |
| SRT-03 | `POST /api/v1/ai/video-jobs` (validation đầu vào) | `auth_headers("demo")`. Mỗi ca đổi đúng một chỗ so với `J(S1, V_DEMO)`: (1) bỏ `set_id`; (2) `set_id = "abc"`; (3) `set_id = 0`; (4) `set_id = 9223372036854775808`; (5) bỏ `source_video_media_id`; (6) `source_video_media_id = "khong-phai-uuid"` | Mọi ca `422`, `error.code = "validation_error"`; `details[].field` lần lượt chứa `set_id`, `set_id`, `set_id`, `set_id`, `source_video_media_id`, `source_video_media_id`. Không ca nào `500`. Số dòng `ai.pose_analyses` và `ai.video_analysis_jobs` không đổi (đếm qua `db` trước/sau) |
| SRT-04 | `POST /api/v1/ai/video-jobs` (lỗi nghiệp vụ) | `auth_headers("demo")`: (1) `J(HAMMER, V_DEMO)`; (2) `J(S1, IMG_DEMO)` (không phải video); (3) `J(S1, V_PENDING)`; (4) `J(S1, V_DELETED)`; (5) `J(S1, V_POWER)` (video của user khác); (6) `J(S1, <uuid4 ngẫu nhiên>)` | Mọi ca `422`, `error.code = "validation_error"`. `details[0].field` = `set_id` ở ca (1), `source_video_media_id` ở các ca (2)–(6). Ca (5) và (6) có cùng `message` (không lộ media của người khác). Không ca nào `404`/`409`/`500`. Số dòng `ai.pose_analyses`, `ai.video_analysis_jobs` không đổi |
| SRT-05 | `POST /api/v1/ai/video-jobs` (hiệp không thuộc user / không tồn tại) | (1) demo `J(POWER_SET, V_DEMO)`; (2) demo `J(<max(id) training.exercise_sets> + 1000, V_DEMO)`; (3) inprogress `J(DELETED_SET, V_INPROG)`; (4) demo: qua `db` chạy `UPDATE training.workout_sessions SET deleted_at = now() WHERE id = SESS(S1)`, rồi `J(S1, V_DEMO)`; (5) demo `J(POWER_SET, <uuid4 ngẫu nhiên>)` (kiểm tra hiệp trước media) | Mọi ca `404`, `error.code = "exercise_set_not_found"`, `details == []`. Ca (1) và (2) cùng `message` (doc 04 §2.4). Không có dòng `ai.*` mới |
| SRT-06 | `GET /api/v1/ai/video-jobs` (nội dung, thứ tự) | `auth_headers("demo")`. Tạo `A` = POST `J(S1, V_DEMO)`, `B` = POST `J(S2, V_DEMO)`. GET không tham số | `200`; body đúng 2 key `data`, `pagination`; `pagination == {next_cursor: null, has_more: false}`. `len(data) == 2`, tập `id == {A.id, B.id}`. Mỗi phần tử đúng KEYS-VJ và **bằng đúng** body POST tương ứng (so sánh cả dict). Dãy `(created_at, id)` không tăng |
| SRT-07 | `GET /api/v1/ai/video-jobs` (lọc) | `auth_headers("demo")`. Tạo `A` = `J(S1)`, `B` = `J(S2)`, `C` = `J(S1)` (đều dùng `V_DEMO`). Gọi `record_failure(db, C.id, VideoJobFailureRequest(error_message="x"))`. Lần lượt GET: (a) `set_id=S1`; (b) `status=queued`; (c) `status=failed`; (d) `status=failed&set_id=S2`; (e) `set_id=POWER_SET`; (f) `status=completed` | Mọi ca `200`. Tập `id`: (a) `{A, C}`; (b) `{A, B}`; (c) `{C}`, phần tử có `status == "failed"`, `finished_at` khác null; (d) `[]`; (e) `[]` (200, không 404); (f) `[]` |
| SRT-08 | `GET /api/v1/ai/video-jobs` (phân trang) | `auth_headers("demo")`. Tạo 3 job: `J(S1)`, `J(S2)`, `J(S1)`. Gọi `limit=2`, rồi lần theo `next_cursor` | Trang 1: 2 phần tử, `has_more == true`, `next_cursor` là chuỗi. Trang 2: 1 phần tử, `has_more == false`, `next_cursor == null`. Gộp được đúng 3 `id` không trùng, bằng tập đã tạo. Dãy `(created_at, id)` gộp không tăng |
| SRT-09 | `GET /api/v1/ai/video-jobs` (cô lập, xoá mềm) | demo tạo `A` = `J(S1)`, `B` = `J(S2)`. (a) `auth_headers("power")` GET; (b) `auth_headers("admin")` GET; (c) qua `db` xoá mềm `SESS(S1)`, rồi demo GET | (a), (b): `200`, `data == []`, `has_more == false` (admin cũng không thấy job của demo). (c) `200`, tập `id == {B}` |
| SRT-10 | `GET /api/v1/ai/video-jobs` (lỗi tham số) | `auth_headers("demo")`, lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `cursor=<encode_cursor({"foo": 1})>`; `status=done`; `set_id=abc` | Mọi ca `422`, `error.code = "validation_error"`; `details[].field` lần lượt chứa `limit`, `limit`, `cursor`, `cursor`, `status`, `set_id`. Không ca nào `500` |
| SRT-11 | 2 endpoint, không đăng nhập / token sai | (a) Không gửi `Authorization`: POST `J(S1, V_DEMO)` và GET. (b) `Authorization: Bearer khong-phai-jwt`: POST và GET | Mọi ca `401`, `error.code = "token_invalid"`, header `WWW-Authenticate: Bearer`. Không có dòng `ai.video_analysis_jobs` mới |
| SRT-12 | 2 endpoint, thiếu permission (đối chứng có quyền) | (a) `auth_headers("editor")` (`content_editor` không có `ai:use`; `01_rbac.sql`, doc 04 §2.3): POST `J(S1, V_DEMO)` và GET. (b) Đối chứng: `auth_headers("trainer")` (role `user` còn hạn, `content_editor` hết hạn): POST `J(TRAINER_SET, V_TRAINER)`, rồi GET | (a) cả 2 `403`, `error.code = "permission_denied"`; không có job mới. (b) POST `202`, `set_id == TRAINER_SET`; GET `200`, tập `id` == {id vừa tạo} |
| SRT-13 | Không gọi AI service / mạng ngoài | `monkeypatch` `get_settings().AI_SERVICE_URL = "http://127.0.0.1:9"`, và `monkeypatch` `httpx.AsyncHTTPTransport.handle_async_request` bằng hàm đếm số lần gọi rồi ném `httpx.ConnectError` (client test dùng `ASGITransport` nên không bị ảnh hưởng). demo: POST `J(S1, V_DEMO)`, rồi GET | POST `202`, GET `200` chứa job vừa tạo với `status == "queued"`. Bộ đếm lời gọi HTTP ra ngoài `== 0` |
| SRT-14 | `video_job_service.start_job` (thành công) | demo POST `J(S1, V_DEMO)` → job `J`. `await start_job(db, J.id, "worker-01")`. Sau đó demo GET | **Qua `db`:** job `J` có `status = 'processing'`, `started_at IS NOT NULL`, `started_at >= queued_at`, `attempt_count = 1`, `worker_id = 'worker-01'`. GET: phần tử `J` có `status == "processing"`, `started_at` khác null, `finished_at == null`, `analyzed_at == null` |
| SRT-15 | `video_job_service.start_job` (lỗi) | Job `J` như SRT-14 (chưa start). (1) `start_job(db, uuid4(), "w")`. (2) Qua `db` đặt `attempt_count = max_attempts` cho `J`, gọi `start_job(db, J.id, "w")`, rồi đặt lại `attempt_count = 0`. (3) `start_job(db, J.id, "")` và `start_job(db, J.id, "w" * 101)`. (4) `start_job(db, J.id, "w")` thành công, rồi gọi lại lần 2 | (1) `NotFoundError`, `status_code == 404`, `code == "not_found"`. (2) `ConflictError`, `409`, `code == "conflict"`; job vẫn `queued`. (3) `DataValidationError`, `422`, `details[0].field == "worker_id"`; job vẫn `queued`, `attempt_count = 0`. (4) lần 2 `ConflictError` `"conflict"`; qua `db`: `attempt_count = 1`, `status = 'processing'` |
| SRT-16 | `video_job_service.record_result` (thành công, ghi sổ tập qua Training) | demo POST `J(S1, V_DEMO)` → `J`; `start_job(db, J.id, "worker-01")`; `record_result(db, J.id, RES(V_SYS, REPS3))`. Sau đó demo gọi `GET /api/v1/workout-sessions/{SESS(S1)}/exercises/{SE(S1)}/sets/{S1}` và `GET /api/v1/ai/video-jobs` | **Qua `db`:**<br>- job: `status = 'completed'`, `result_video_media_id = V_SYS`, `finished_at >= started_at`; `started_at` bằng giá trị sau `start_job`.<br>- `pose_analyses`: `model_version = '8.2.1'`, `overall_score = 85`, `correct_form_pct = 90`, `detected_rep_count = 3`, `feedback_summary` như gửi, `analyzed_at IS NOT NULL`.<br>- `set_rep_events` của `S1` đúng 3 dòng (`rep_no` 1..3, giá trị như REPS3).<br>- `exercise_sets` `S1`: `reps = 3`, `source = 'ai_video'`, `weight_kg` không đổi.<br>**GET hiệp:** `200`, `reps == 3`, `source == "ai_video"`, `len(rep_events) == 3`, `tempo == {rep_count: 3, avg_eccentric_ms: 3000, avg_pause_bottom_ms: 100, avg_concentric_ms: 1000, avg_pause_top_ms: 200, time_under_tension_ms: 12900, full_rom_pct: 66.7}`.<br>**GET job:** phần tử `J` có `status == "completed"`, `result_video_media_id == V_SYS`, `overall_score == 85.0`, `correct_form_pct == 90.0`, `detected_rep_count == 3`, `model_version == "8.2.1"`; `finished_at`, `analyzed_at` khác null |
| SRT-17 | `record_result` (ghi đè rep cũ, đi thẳng từ queued, rep rỗng) | (a) Qua `db`: `INSERT INTO training.set_rep_events (set_id, rep_no, start_offset_ms, eccentric_ms, concentric_ms) SELECT S2, g, (g-1)*4000, 2000, 1000 FROM generate_series(1,5) g` và `UPDATE training.exercise_sets SET source='ai_realtime', reps=5 WHERE id=S2`. demo POST `J(S2, V_DEMO)` → `J2`. **Không** gọi `start_job`; gọi `record_result(db, J2.id, RES(V_SYS, [rep_no 1 và 2, mỗi rep eccentric_ms 2500, concentric_ms 1200, start_offset_ms 0 / 4000]))`. (b) demo POST `J(S1, V_DEMO)` → `J1`; `record_result(db, J1.id, RES(V_SYS2, []))` | (a) `set_rep_events` của `S2` đúng 2 dòng, `rep_no {1,2}`, `eccentric_ms = 2500` (5 rep cũ đã bị thay). `exercise_sets` `S2`: `reps = 2`, `source = 'ai_video'`. Job `J2`: `status = 'completed'`, `started_at IS NOT NULL`, `started_at = finished_at`. (b) Job `J1` `completed`, `pose_analyses.detected_rep_count = 0`, `analyzed_at IS NOT NULL`. `exercise_sets` `S1` không đổi (`reps`, `source = 'manual'`, `updated_at`); không có `set_rep_events` cho `S1` |
| SRT-18 | `record_result` (lỗi, không ghi gì) | demo POST `J(S1, V_DEMO)` → `J`; `start_job(db, J.id, "w")`. Lần lượt: (1) `record_result(db, uuid4(), RES(V_SYS, REPS3))`; (2) `RES(<uuid4 ngẫu nhiên>, REPS3)`; (3) `RES(V_DEMO, REPS3)` (trùng video gốc); (4) `RES(IMG_DEMO, REPS3)`; (5) `RES(<VID(NULL, deleted=True)>, REPS3)`; (6) `RES(<VID(NULL, 'pending_upload')>, REPS3)`. Sau đó: (7) `J2` = POST `J(S2, V_DEMO)`, `record_result` thành công với `RES(V_SYS, REPS3)` rồi gọi lại lần 2; (8) `J3` = POST `J(S1, V_DEMO)`, `record_failure(db, J3.id, VideoJobFailureRequest(error_message="x"))` rồi `record_result(db, J3.id, RES(V_SYS2, REPS3))` | (1) `NotFoundError`, `404`, `code "not_found"`. (2)–(6) `DataValidationError`, `422`, `code "validation_error"`, `details[0].field == "result_video_media_id"`. (7) lần 2 và (8): `ConflictError`, `409`, `code "conflict"`. Sau các ca (2)–(6), qua `db`: job `J` vẫn `processing`, `result_video_media_id IS NULL`; `pose_analyses` của `J` có `analyzed_at IS NULL`, `model_version = '8.2.0'`; không có `set_rep_events` cho `S1`; `exercise_sets` `S1` không đổi. Sau (8), `J3` vẫn `failed` |
| SRT-19 | `VideoJobResultRequest`, `VideoJobFailureRequest` (Pydantic, unit) | Khởi tạo `VideoJobResultRequest` từ `RES(uuid4(), REPS3)` (dạng dict), mỗi ca đổi một chỗ: (1) `model_name=""`; (2) `model_version` dài 51 ký tự; (3) bỏ `result_video_media_id`; (4) `overall_score=100.01`; (5) `correct_form_pct=-1`; (6) `feedback_summary` dài 2001 ký tự; (7) `rep_events` có `rep_no` [1, 3]; (8) `rep_no` [1, 1]; (9) `rep_events[0].eccentric_ms=-1`; (10) `rep_events[0]` có `min_joint_angle_deg=120, max_joint_angle_deg=90`; (11) 1001 rep hợp lệ liên tục. Thêm: (12) `VideoJobFailureRequest(error_message="")`; (13) `error_message` dài 2001 ký tự. Đối chứng: (14) `RES(uuid4(), REPS3)` và `RES(uuid4(), [])` hợp lệ; `overall_score`, `correct_form_pct`, `feedback_summary` bỏ trống → `None` | (1)–(13): `pydantic.ValidationError`. Với (1)–(6), (9), (11)–(13), `loc` của lỗi đầu chứa đúng field tương ứng: `model_name`, `model_version`, `result_video_media_id`, `overall_score`, `correct_form_pct`, `feedback_summary`, `rep_events` (+ `0`, `eccentric_ms`), `rep_events`, `error_message`, `error_message`. (14) khởi tạo thành công |
| SRT-20 | `video_job_service.record_failure` | demo POST `J(S1, V_DEMO)` → `J`; `start_job(db, J.id, "w")`; `record_failure(db, J.id, VideoJobFailureRequest(error_message="Không giải mã được video H.265"))`. Sau đó demo GET. Thêm: (a) `record_failure(db, uuid4(), …)`; (b) gọi lại `record_failure` cho `J`; (c) `J2` = POST `J(S2, V_DEMO)`, `record_result(db, J2.id, RES(V_SYS, REPS3))`, rồi `record_failure(db, J2.id, …)` | **Qua `db`:** `J` có `status = 'failed'`, `error_message` như gửi, `finished_at >= started_at`. `pose_analyses` của `J` có `analyzed_at IS NULL`; `exercise_sets` `S1` không đổi; không có `set_rep_events` cho `S1`. GET: phần tử `J` có `status == "failed"`, **không** có key `error_message`, `worker_id`. (a) `NotFoundError`, `code "not_found"`. (b), (c) `ConflictError`, `code "conflict"`; `J2` vẫn `completed` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Quyền.** Cả 2 endpoint dùng `Depends(require_permission("ai", "use"))`. Căn cứ: doc 04 §2.1 ("Mọi tính năng AI (kể cả upload video phân tích) dùng chung quyền `ai:use`"), §2.3; `01_rbac.sql`. Dữ liệu luôn lọc `user_id = current.id`, suy ra qua hiệp → bài trong buổi → buổi (COMMENT `ai.pose_analyses`). Không nhận `user_id` từ request (doc 05 §2.6). `description` Swagger ghi rõ quyền và các `error.code` (doc 05 §4).
2. **Status 202 cho POST.** Doc 05 §2.1 ghi "`202` nhận job bất đồng bộ (video AI)". `Claude_api_respone.md` §4 cho phép POST "202 nếu xử lý bất đồng bộ; body = thông tin job". Kèm header `Location: /api/v1/ai/video-jobs/{id}` để client theo dõi, dù route GET chi tiết chưa làm (Q2), giống cách `posture-correction` đã chốt. Nếu nhóm muốn 201 thì xem Q11.
3. **Ghi set/rep qua service Training** (modules.json; doc 05 §6.3: gọi qua service, không import crud/model chéo để sửa dữ liệu).
   - `video_job_service` chỉ import `app.services.workout_ai_service`. Nó không import `app.crud.workout` hay `app.models.training`.
   - `workout_ai_service` là file mới của module Training (cùng owner member3). Không thêm vào `workout_service.py` vì file đó đã 273 dòng, thêm vào sẽ vượt 300 dòng (coding-standards).
   - `apply_ai_rep_events` **không commit**, để `record_result` commit một lần cho cả `pose_analyses` + job + hiệp (doc 05 §6.1).
   - Hàm Training ghi `SetRepEvent` bằng model của chính nó.
4. **Đọc dữ liệu:**
   - Job + ngữ cảnh đọc bằng `text()` trong `crud/video_job.py`: `ai.video_analysis_jobs j JOIN ai.v_pose_analysis_details d ON d.pose_analysis_id = j.pose_analysis_id JOIN ai.pose_analyses pa ON pa.id = j.pose_analysis_id WHERE d.user_id = :user_id`. View đã lọc buổi xoá mềm (SRT-09c). Lấy `feedback_summary`, `created_at` của job từ bảng gốc.
   - `media.media_files` chỉ đọc (Gallery chưa có service).
   - Keyset `(j.created_at DESC, j.id DESC)` qua `decode_keyset_cursor(cursor, "created_at")` và `build_page` (lấy `limit + 1`, không `COUNT(*)`).
   - Lọc theo hiệp của user khác → `200` với `[]`.
5. **`CreateVideoJobRequest`:** `set_id: int` (`gt=0`, `le=9223372036854775807`, bigint) và `source_video_media_id: UUID`, đều bắt buộc. Không nhận `priority`, `mode`, `model_*`.
6. **Thứ tự kiểm tra khi tạo job:**
   1. Pydantic.
   2. `workout_ai_service.get_owned_set_context`. Lỗi → `404 exercise_set_not_found`, cùng một message cho "không tồn tại / của user khác / buổi xoá mềm" (doc 04 §2.4; §10.3).
   3. `supports_ai_tracking = false` → `DataValidationError` field `set_id`. Căn cứ COMMENT `catalog.exercises.supports_ai_tracking`: "có thuật toán AI … đếm rep cho bài này".
   4. Media phải: tồn tại, `uploaded_by_user_id = current.id`, `deleted_at IS NULL`, `status = 'available'`, `mime_type LIKE 'video/%'`. Sai → `DataValidationError` field `source_video_media_id`, cùng message cho mọi lý do. Không dùng `media_not_found` vì mã này chưa đăng ký (Q4).
   5. Insert `pose_analyses (mode='video_server', analyzed_at NULL, model_name='yolov8_pose', model_version='8.2.0')`. Hai giá trị model là hằng số module-level trong service: cột NOT NULL, "Mô tả dự án" mục 5 1B dùng YOLOv8-Pose, COMMENT cột có ví dụ `yolov8_pose`. Kết quả từ worker sẽ ghi đè (Q8).
   6. `flush`, rồi insert `video_analysis_jobs` (mặc định `queued`, `priority 5`).
   7. Một `commit`.
   8. Đọc lại và trả response.
   - Không sửa `training.*`. Không gọi HTTP/Redis để đẩy job: hàng đợi là các dòng `queued` (design-overview §5).
7. **Không chặn nhiều job cho cùng một hiệp hay cùng một video.** DB không có unique; kết quả về sau ghi đè rep (ý 9). Chống gửi lặp: Q12.
8. **Vòng đời job ở service** (khớp CHECK `07_ai.sql`). Mọi hàm khoá job bằng `SELECT … FOR UPDATE`. "now" là giờ DB (`body_crud.db_now`).
   - `start_job`:
     - không có job → `NotFoundError()` (mã `not_found`, đã đăng ký §10; xem Q2);
     - `status ≠ queued` hoặc `attempt_count >= max_attempts` → `ConflictError()` (mã `conflict`, §10; xem Q3);
     - `worker_id` phải dài 1..100 ký tự (`varchar(100)`), sai → `DataValidationError` field `worker_id`.
   - `record_result`:
     1. khoá job;
     2. kiểm tra trạng thái (`queued`/`processing`, ngược lại `conflict`);
     3. kiểm tra media kết quả **trước mọi lệnh ghi**: tồn tại, chưa xoá, `available`, `video/%`, khác video gốc (`ck_video_analysis_jobs_distinct_media`). Không kiểm tra người upload, vì video do hệ thống sinh có `uploaded_by_user_id NULL` (COMMENT `media_files.uploaded_by_user_id`). Sai → `DataValidationError` field `result_video_media_id`;
     4. cập nhật `pose_analyses`: `model_name`, `model_version`, điểm, `feedback_summary`, `detected_rep_count = len(rep_events)`, `analyzed_at = now`;
     5. `workout_ai_service.apply_ai_rep_events(db, set_id, rep_events, LogSource.AI_VIDEO)`;
     6. job → `completed`, `result_video_media_id`, `started_at = coalesce(started_at, now)`, `finished_at = now` (thoả `ck_video_analysis_jobs_completed`, `_times`);
     7. một `commit`.
   - `record_failure`: kiểm tra trạng thái như trên; job → `failed`, `error_message`, `started_at = coalesce(started_at, now)`, `finished_at = now`. Không đụng `pose_analyses` và hiệp.
9. **Ghi rep vào hiệp** (`apply_ai_rep_events`):
   - Xoá rep cũ rồi chèn rep mới, để tránh trùng `pk_set_rep_events`. Đặt `reps = len(rep_events)` và `source = 'ai_video'`. `weight_kg` giữ nguyên, vì video không biết mức tạ.
   - `rep_events` rỗng thì không đổi hiệp.
   - Được ghi cả khi buổi đã `completed`: "Mô tả dự án" mục 5 1B gửi video từ "lịch sử buổi tập".
   - Tempo trung bình và TUT **không tính bằng Python**: đọc từ `training.v_set_tempo` qua route Training đã có (doc 05 §2.2) (Q7).
10. **`VideoJobResultRequest`:**
    - `model_name`, `model_version`: 1..50 ký tự.
    - `result_video_media_id: UUID`, bắt buộc.
    - `overall_score`, `correct_form_pct`: tuỳ chọn, 0..100.
    - `feedback_summary`: tuỳ chọn, ≤ 2000 ký tự.
    - `rep_events: list[RepEventInput]`, import từ `app.schemas.workout` (dùng lại, không định nghĩa lại); mặc định `[]`, tối đa 1000; `model_validator` buộc `rep_no` liên tục từ 1, không trùng.
    - `VideoJobFailureRequest.error_message`: 1..2000 ký tự.
11. **`VideoJobResponse`** đúng KEYS-VJ. `id`, `pose_analysis_id`, `session_id`, media là UUID; `set_id`, `exercise_id` là số nguyên (DB thắng ví dụ `"id": "0001"`, CLAUDE.md §3; doc 05 §2.4); `status` là `JobStatus`; thời điểm UTC có `Z`. Không trả `error_message`, `worker_id`, vì đây là thông tin nội bộ (Claude_api_respone §3, Q9). Có `json_schema_extra` ví dụ squat.
12. **Mã lỗi** chỉ dùng mã đã đăng ký ở §10: `validation_error`, `exercise_set_not_found`, `permission_denied`, `token_invalid` (do `get_current_user` trả), `not_found`, `conflict` (chỉ ở service worker), `internal_error`.
13. **Test:**
    - Không sửa `tests/conftest.py`.
    - Media và dữ liệu `ai.*` tạo qua API hoặc `db`, rollback sau mỗi test; `object_key` có `uuid4` để không đụng `uq_media_files_object`.
    - Không gọi mạng (SRT-13).
14. **Không thêm thư viện, không sửa core** (trừ import + 1 dòng include trong `router.py`). Nếu thấy bắt buộc phải sửa core, `workout_service.py`, `schemas/workout.py` hoặc `models/training.py` thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Worker (`ai-services`) cần route HTTP để báo `start/result/failure` (vd `POST /api/v1/ai/video-jobs/{id}/result`), và cần cơ chế xác thực worker: service token hoặc permission mới (vd `ai_job:report`). Doc 04 và `01_rbac.sql` chưa có, phải bổ sung trước. Vòng này chỉ làm hàm service. Hay nhóm muốn worker ghi thẳng DB?
- **Q2.** Câu hỏi mở: cần đăng ký mã `video_job_not_found` ở §10 (đề xuất status 404) để làm `GET /api/v1/ai/video-jobs/{id}`, `POST …/{id}/cancel` và thay cho `not_found` trong service worker.
- **Q3.** Câu hỏi mở: cần đăng ký mã `video_job_not_pending` ở §10 (đề xuất status 409) cho chuyển trạng thái sai. Hiện dùng `conflict` mặc định.
- **Q4.** Upload video thuộc `/media` (module `progress-gallery`), mà module đó chưa có route. Cần chốt luồng upload (presigned URL, giới hạn dung lượng/thời lượng). Câu hỏi mở: cần đăng ký mã `media_not_found` ở §10 (đề xuất status 404) nếu muốn tách khỏi `422 source_video_media_id`.
- **Q5.** Push notification "Video đã phân tích xong" và cột `notified_at` cần hạ tầng push (`user_devices.push_token`). Làm ở module nào, vòng nào?
- **Q6.** Kết quả video có kèm lỗi tư thế (`ai.posture_issues`) và quỹ đạo thanh tạ (`ai.bar_path_points`) của chức năng 5, Option 1B, không? Nếu có, nên thêm vào `VideoJobResultRequest` ở module này hay để `posture-correction` cung cấp hàm service?
- **Q7.** Kết quả video hiện **ghi đè** rep realtime đã có và ghi đè `reps` user đã xác nhận (COMMENT `exercise_sets.reps`: "số đã được user xác nhận"). Nhóm có muốn giữ `reps` cũ, chỉ lưu `set_rep_events`, hoặc từ chối khi hiệp đã có rep AI không?
- **Q8.** Model mặc định khi tạo job (`yolov8_pose` / `8.2.0`) đang là hằng số trong service. Có muốn đưa vào `Settings` không? Sửa `config.py` là việc của Core owner.
- **Q9.** Có trả lý do lỗi cho user khi job `failed` không, ví dụ một thông điệp thân thiện thay cho `error_message` thô?
- **Q10.** Retry/requeue job lỗi và màn hình hàng đợi cho admin (`ai_job:retry`, `ai_job:read`), dọn job `processing` bị treo: module nào, vòng nào?
- **Q11.** Xác nhận dùng `202` (doc 05 §2.1) thay vì `201` cho `POST /ai/video-jobs`. Nếu đổi thì sửa SRT-01/02/12/13.
- **Q12.** Có cần header `Idempotency-Key` (Claude_api_respone §6) cho `POST /ai/video-jobs` để app retry không tạo job trùng không? Nếu có thì phải thiết kế bảng/cột ở `docs/database/` trước.

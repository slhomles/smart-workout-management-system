---
module: posture-correction
branch: feat/add-pose-analysis-api
commit_scope: posture
owner: phuc
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Chỉnh tư thế luyện tập (Posture Correction): API cầu nối lưu và tra cứu kết quả phân tích tư thế

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend cho **chức năng số 5, Chỉnh tư thế luyện tập (Posture Correction)** trong "Mô tả dự án". Mục đích là phát hiện sai lệch hình học của cơ thể so với tiêu chuẩn an toàn, giảm nguy cơ chấn thương ở lưng, gối, vai. Module **không chạy mô hình AI**. Nó chỉ nhận kết quả do thiết bị (MediaPipe, Option 1A) gửi lên, lưu vào schema `ai`, rồi trả lại để hiển thị lịch sử và báo cáo. Bảng dưới cho biết bước nào của kịch bản do thành phần nào phục vụ:

| Bước (Mô tả dự án, mục 5) | Endpoint / thành phần |
|---|---|
| 1A.1–1A.4: Thiết lập, căn chỉnh, vẽ khung xương realtime, cảnh báo đỏ + bíp | Chạy trên thiết bị (React Native + MediaPipe BlazePose), **ngoài phạm vi** |
| 1A.5: Bấm "Dừng", lưu log phân tích (tỷ lệ % đúng form) vào CSDL để hiển thị | `POST /api/v1/ai/pose-analyses`: ghi `ai.pose_analyses` (`mode='realtime_edge'`) và các lỗi tư thế `ai.posture_issues` (mã lỗi lấy từ `catalog.exercise_mistakes`), theo design-overview §8 "Chức năng 5" |
| Xem lại kết quả (lịch sử hiệp, điểm, lỗi), cả 1A lẫn 1B | `GET /api/v1/ai/pose-analyses`: danh sách phân tích của chính user, lọc theo hiệp / bài / chế độ. Có trạng thái job video nếu là 1B |
| 1B: Upload video, hàng đợi, worker YOLOv8, push | Thuộc module `set-rep-tempo` (route `/ai/video-jobs`, `modules.json`), **ngoài phạm vi**. Module này chỉ **đọc** phân tích `video_server` khi đã có trong DB |

Hiện trạng code (đã kiểm tra):
- **Đã có:**
  - `app/models/training.py` (`WorkoutSession`, `SessionExercise`, `ExerciseSet`). Module này **không import** các model đó (mục 6, ý 3).
  - `app/models/enums.py` có `AnalysisMode`, `IssueSeverity`, `JobStatus`.
  - `app/models/common.py` có `pg_enum`.
  - `app/core/dependencies.py` có `require_permission`, `CurrentUser`.
  - `app/core/exceptions.py` có `NotFoundError`, `DataValidationError`.
  - `app/schemas/base.py` có `Page`, `ERROR_RESPONSES`, `ErrorDetail`, `decode_keyset_cursor`, `build_page`, `encode_cursor`.
  - `app/crud/body.py` có `db_now`.
  - View `ai.v_pose_analysis_details` (`views/05_ai.sql`).
  - Tiền lệ `exercise_set_not_found` và `id` hiệp kiểu `int` ở `app/services/workout_service.py`, `app/schemas/workout.py`.
- **Chưa có:** model `PoseAnalysis`, `PostureIssue`; schema, crud, service và endpoint cho `/ai/pose-analyses`.
- **Seed:** không có dữ liệu AI (test-dataset, đoạn đầu: "Các bảng `ai.*` … đều trống"). Mọi dữ liệu `ai.*` trong test do test tự tạo qua API hoặc qua `db`, và bị rollback khi test kết thúc.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/api/v1/ai/pose-analyses` | JSON `CreatePoseAnalysisRequest` (mục 6, ý 4). Lưu một phân tích realtime (`mode='realtime_edge'`) cho một hiệp của chính user, kèm 0..500 lỗi tư thế, trong **một transaction**. Trả `201` + `Location: /api/v1/ai/pose-analyses/{id}` + `PoseAnalysisResponse` | `ai:use` |
| GET | `/api/v1/ai/pose-analyses` | Phân tích của chính user (cả `realtime_edge` và `video_server`), mỗi phần tử kèm danh sách lỗi. Sắp `created_at DESC, id DESC`. Query: `set_id`, `exercise_id`, `mode`, `limit`, `cursor`. Trả `Page[PoseAnalysisResponse]` | `ai:use` |

**Tiền tố route:** `/ai/pose-analyses`, theo doc 05 §6.3 dòng "AI (API cầu nối)", đặt dưới `/api/v1`. `/ai/video-jobs` và `/ai/equipment-scans` thuộc module khác, không đụng tới.

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/pose_analyses.py`: `router = APIRouter(prefix="/ai/pose-analyses", tags=["AI"])` (doc 05 §4).
  - `app/schemas/pose_analysis.py`: `CreatePoseAnalysisRequest`, `CreatePostureIssueRequest`, `PoseAnalysisResponse`, `PostureIssueSchema`.
  - `app/services/pose_analysis_service.py`.
  - `app/crud/pose_analysis.py`.
  - `app/models/ai.py`: chỉ gồm `PoseAnalysis` và `PostureIssue`, khớp `schemas/07_ai.sql` (schema `ai`, đúng tên/kiểu cột; `posture_issues.id` là `BigInteger` IDENTITY). Module `set-rep-tempo` sẽ thêm các lớp khác vào file này sau.
  - Test: `tests/integration/test_pose_analyses_api.py`.
- Sửa:
  - `app/api/v1/router.py`: thêm `pose_analyses` vào dòng import và **đúng một dòng** `api_v1_router.include_router(pose_analyses.router)`, đặt đúng thứ tự chữ cái (sau `health`, trước `reports`; doc 05 §9.4).

**Bảng/view DB:**
- Ghi: `ai.pose_analyses`, `ai.posture_issues`.
- Đọc:
  - view `ai.v_pose_analysis_details`: cung cấp `session_id`, `exercise_id`, `exercise_name`, `user_id`, `video_job_status`, `result_video_media_id`, `issue_count`, `critical_issue_count`; view đã lọc buổi tập xoá mềm.
  - `ai.pose_analyses`: `feedback_summary`, `keypoints_media_id`, `created_at`.
  - `ai.posture_issues`.
  - Chỉ để kiểm tra đầu vào, đọc `training.exercise_sets` / `session_exercises` / `workout_sessions`, `catalog.exercises`, `catalog.exercise_mistakes` bằng `text()` (mục 6, ý 3).

**Dùng lại code có sẵn, không viết lại:** `require_permission`, `CurrentUser`, `get_db`, `Page`, `ERROR_RESPONSES`, `ErrorDetail`, `decode_keyset_cursor`, `build_page`, `NotFoundError`, `DataValidationError`, `pg_enum`, các enum `AnalysisMode`/`IssueSeverity`/`JobStatus`, `body_crud.db_now` (hoặc `SELECT now()` trong crud của module).

## 3. Ngoài phạm vi

- **Mô hình AI và mọi lời gọi tới `ai-services`:** MediaPipe chạy trên thiết bị (1A), còn YOLOv8 chạy ở worker của `/ai/video-jobs` (1B). Module **không** gọi HTTP ra ngoài (mục 6, ý 2; POSE-13; Q3).
- **Option 1B:** upload video, tạo `ai.video_analysis_jobs`, worker, video kết quả, `ai.bar_path_points`, push notification. Thuộc module `set-rep-tempo`.
- `GET /api/v1/ai/pose-analyses/{id}` và `DELETE …/{id}`: chờ đăng ký mã 404 (Q1).
- Gắn file keypoint thô (`keypoints_media_id`): request không nhận field này, response luôn trả giá trị cột (với dữ liệu tạo qua API là `null`) (Q2).
- Biểu đồ xu hướng điểm kỹ thuật trên Dashboard (`ai.v_form_score_trend`) (Q6).
- Sửa `training.exercise_sets` (vd đổi `source`, `reps` theo AI): thuộc module Training, module này không ghi bảng `training.*`.
- Giao diện React Native (camera, khung xương, âm thanh).
- **Không sửa:** file core (trừ đúng 1 dòng include + dòng import trong `router.py`), `tests/conftest.py`, seed, schema DB, các file của module `workout` (`workout_service.py`, `crud/workout.py`, `models/training.py`, `schemas/workout.py`). Fixture riêng đặt trong file test của module.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 5 Chỉnh tư thế luyện tập (Option 1A, 1B).
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §1, §3, §4 (201 + `Location`), §5 (cursor), §8, §10 (`validation_error`, `permission_denied`, `exercise_set_not_found` ở §10.3, `token_invalid` ở §10.1).
- `docs/architecture/05-tooling-workflow.md`:
  - §2.2 (UUID / số nguyên, độ, `_pct`, điểm 0–100, ms);
  - §2.3 (enum `AnalysisMode`, `IssueSeverity`, `JobStatus`);
  - §2.4 (`exercise_sets.id`, `posture_issues.id` là bigint);
  - §2.6;
  - §4 (tag `AI`, tên schema);
  - §6.1–§6.3;
  - §9.4;
  - §10.
- `docs/architecture/04-auth-strategy.md`: §2.2–§2.4 (`ai:use`; `content_editor` không có `ai:use`; quy tắc sở hữu → 404), §8.
- `docs/database/data-dictionary.md`: schema `ai` (`pose_analyses`, `posture_issues`, `video_analysis_jobs`); `training.exercise_sets`, `session_exercises`, `workout_sessions`.
- `docs/database/design-overview.md`: §5 (trigger `trg_posture_issues_exercise_match`, `trg_video_analysis_jobs_mode`), §8 "Chức năng 5".
- SQL: `database/postgresql/schemas/07_ai.sql` (CHECK, trigger), `views/05_ai.sql`, `schemas/04_catalog.sql` (`exercise_mistakes`, `uq_exercise_mistakes_code`, `supports_ai_tracking`).
- Seed: `01_rbac.sql` (`ai:use`), `03_exercises.sql` (`supports_ai_tracking`, mã lỗi `SQUAT_*`, `BENCH_*`), `05_plan_templates.sql`, `90_test_users.sql` (`log_session`), `93_test_training.sql`, `95_test_media_reports.sql`; `docs/database/test-dataset.md` §2.
- `docs/guides/coding-standards.md` (toàn bộ; handler ≤ 4 tham số không phải `Depends`).
- Code hiện có: `app/services/workout_service.py` (mẫu kiểm tra sở hữu, `exercise_set_not_found`), `app/schemas/workout.py`, `app/services/health_service.py` (mẫu httpx; module này **không** dùng), `tests/integration/test_workout_api.py`, `tests/conftest.py`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** (test-dataset §2), UUID `5eed0000-0000-4000-8000-0000000000NN`: `admin` = …01, `editor` = …02, `demo` = …03, `power` = …04, `inprogress` = …07, `newbie` = …08, `trainer` = …16.
- **Fixture:** `client`, `db` (transaction rollback), `auth_headers(persona)` của `tests/conftest.py`. Mọi id đọc qua `db`, không hard-code.
- **Hiệp seed** (đọc qua `db`):
  - `S1`, `S2`, `S3`: hiệp `set_no = 1` của bài `barbell-back-squat` trong buổi tập (chưa xoá mềm) **mới nhất, thứ 2, thứ 3** của demo có bài này, sắp theo `workout_sessions.started_at DESC`. Ba hiệp thuộc 3 buổi khác nhau. `SESS(Sx)` là `session_id` của hiệp đó.
  - `BENCH`: một hiệp bất kỳ của demo, bài `barbell-bench-press`, buổi chưa xoá mềm.
  - `HAMMER`: một hiệp bất kỳ của demo, bài `hammer-curl` (`supports_ai_tracking = false`).
  - `POWER_SET`: một hiệp bất kỳ của power, buổi chưa xoá mềm, bài có `supports_ai_tracking = true`.
  - `DELETED_SET`: hiệp bài `push-up` trong buổi **đã xoá mềm** "Buổi nhập nhầm" của inprogress.
  - `TRAINER_SET`: một hiệp `barbell-back-squat` của trainer.
- **Mã lỗi bài tập** (đọc qua `db`, theo `code`, `uq_exercise_mistakes_code`): `M_BACK` = `SQUAT_BACK_ROUNDING`, `M_VALGUS` = `SQUAT_KNEE_VALGUS`, `M_HEEL` = `SQUAT_HEEL_LIFT` (3 mã của `barbell-back-squat`); `M_BENCH` = `BENCH_ELBOW_FLARE` (của `barbell-bench-press`).
- **`SQUAT_ID`, `BENCH_ID`**: `catalog.exercises.id` theo slug. `SQUAT_NAME`: `catalog.exercises.name` của `barbell-back-squat`.
- **`NOW`**: `SELECT now()` qua `db`.
  - Chú ý: trong cùng transaction test, `now()` không đổi, nên mọi bản ghi tạo trong một test có cùng `created_at`. Vì vậy test thứ tự dùng điều kiện "(created_at, id) không tăng" hoặc chèn `created_at` tường minh qua `db`.
- **Body hợp lệ tối thiểu** `V(set)` = `{"set_id": set, "model_name": "mediapipe_blazepose", "model_version": "0.10.14", "correct_form_pct": 100}`.
- **KEYS-PA** (đúng tập key của `PoseAnalysisResponse`): `id, set_id, session_id, exercise_id, exercise_name, mode, model_name, model_version, overall_score, correct_form_pct, detected_rep_count, feedback_summary, keypoints_media_id, video_job_status, result_video_media_id, issue_count, critical_issue_count, analyzed_at, created_at, issues`. Không có `user_id`.
- **KEYS-ISSUE** (mỗi phần tử `issues`): `id, mistake_id, rep_no, offset_ms, frame_index, severity, measured_angle_deg`.
- **Kiểu JSON:**
  - `id`, `session_id`, `keypoints_media_id`, `result_video_media_id` là chuỗi UUID hoặc `null`;
  - `set_id`, `exercise_id`, `mistake_id`, `issues[].id`, `issue_count`, `critical_issue_count` là số nguyên JSON;
  - `overall_score`, `correct_form_pct`, `measured_angle_deg` là số JSON hoặc `null`;
  - thời điểm kết thúc bằng `Z`.
- **Body lỗi** có đúng một key `error` gồm `code`, `message`, `details` (list), `request_id`. Body thành công không có `success`, `total`, `page`, `offset`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| POSE-01 | `POST /api/v1/ai/pose-analyses` | `auth_headers("demo")`. Body: `{"set_id": S1, "model_name": "mediapipe_blazepose", "model_version": "0.10.14", "overall_score": 82.5, "correct_form_pct": 76.0, "detected_rep_count": 8, "feedback_summary": "Lưng dưới bị cong ở rep 3", "analyzed_at": <NOW − 10 phút, ISO có Z>, "issues": [{"mistake_id": M_VALGUS, "rep_no": 5, "offset_ms": 21000, "frame_index": null, "severity": "warning", "measured_angle_deg": 165.0}, {"mistake_id": M_BACK, "rep_no": 3, "offset_ms": 12500, "severity": "critical", "measured_angle_deg": 142.5}]}` | `201`; header `Location == "/api/v1/ai/pose-analyses/<id>"`. Body đúng KEYS-PA:<br>- `set_id == S1`, `session_id == SESS(S1)`, `exercise_id == SQUAT_ID`, `exercise_name == SQUAT_NAME`, `mode == "realtime_edge"`;<br>- `model_name`, `model_version`, `feedback_summary` như gửi; `overall_score == 82.5`, `correct_form_pct == 76.0`, `detected_rep_count == 8`;<br>- `analyzed_at` (parse) bằng giá trị gửi; `keypoints_media_id`, `video_job_status`, `result_video_media_id` đều `null`;<br>- `issue_count == 2`, `critical_issue_count == 1`.<br>`issues` có 2 phần tử đúng KEYS-ISSUE, sắp `offset_ms` tăng dần: `[0]` là `M_BACK`, `rep_no 3`, `offset_ms 12500`, `frame_index null`, `severity "critical"`, `measured_angle_deg 142.5`; `[1]` là `M_VALGUS`, `offset_ms 21000`, `severity "warning"`, `measured_angle_deg 165.0`. Hai `issues[].id` là số nguyên khác nhau.<br>**Qua `db`:** đúng 1 dòng `ai.pose_analyses` có `id` này, `set_id = S1`, `mode = 'realtime_edge'`, `analyzed_at` khác null; đúng 2 dòng `ai.posture_issues` có `pose_analysis_id` này. Dòng `training.exercise_sets` của `S1` không đổi (`source`, `reps`, `updated_at` giữ nguyên) |
| POSE-02 | `POST /api/v1/ai/pose-analyses` (giá trị mặc định, biên, gửi lặp) | `auth_headers("demo")`. (a) `V(S2)`. (b) Gửi lại đúng body (a) lần nữa. (c) `V(S3)` + `"issues": [{"mistake_id": M_HEEL, "offset_ms": 0}]`. (d) `V(S1)` với `correct_form_pct = 0`, `overall_score = 100`, `detected_rep_count = 0`, `analyzed_at = NOW + 4 phút` và `issues = [{"mistake_id": M_BACK, "offset_ms": 1, "rep_no": 1, "frame_index": 0, "measured_angle_deg": 360}]` | Mọi ca `201`, có `Location`.<br>(a) `overall_score`, `detected_rep_count`, `feedback_summary` đều `null`; `correct_form_pct == 100.0`; `issues == []`; `issue_count == 0`, `critical_issue_count == 0`; `analyzed_at` cách `NOW` ≤ 60 giây.<br>(b) `id` khác (a); qua `db` có đúng 2 dòng `ai.pose_analyses` với `set_id = S2` (không chặn trùng, mục 6, ý 6).<br>(c) `issues[0].severity == "warning"` (mặc định DB); `rep_no`, `frame_index`, `measured_angle_deg` đều `null`; `offset_ms == 0`.<br>(d) `correct_form_pct == 0.0`, `overall_score == 100.0`, `detected_rep_count == 0`, `issues[0].measured_angle_deg == 360.0`, `issues[0].frame_index == 0` |
| POSE-03 | `POST /api/v1/ai/pose-analyses` (lỗi validation đầu vào) | `auth_headers("demo")`. Mỗi ca đổi đúng một chỗ so với `V(S1)` + `"issues": [{"mistake_id": M_BACK, "offset_ms": 100}]`. Lần lượt:<br>(1) không có `set_id`; (2) `set_id = "abc"`; (3) `set_id = 0`; (4) `set_id = 9223372036854775808`; (5) không có `model_name`; (6) `model_name = ""`; (7) `model_version` dài 51 ký tự; (8) không có `correct_form_pct`; (9) `correct_form_pct = 100.01`; (10) `overall_score = -0.5`; (11) `detected_rep_count = -1`; (12) `feedback_summary` dài 2001 ký tự; (13) `analyzed_at = "2026-01-01T00:00:00"` (không múi giờ); (14) `analyzed_at = NOW + 1 ngày`; (15) `issues[0].offset_ms = -1`; (16) `issues[0].rep_no = 0`; (17) `issues[0].frame_index = -1`; (18) `issues[0].severity = "fatal"`; (19) `issues[0].measured_angle_deg = 360.01`; (20) `issues[0]` không có `mistake_id`; (21) `issues` gồm 501 phần tử hợp lệ | Mọi ca: `422`, `error.code = "validation_error"`. `details[].field` chứa đúng field lỗi, lần lượt: `set_id`, `set_id`, `set_id`, `set_id`, `model_name`, `model_name`, `model_version`, `correct_form_pct`, `correct_form_pct`, `overall_score`, `detected_rep_count`, `feedback_summary`, `analyzed_at`, `analyzed_at`, `issues.0.offset_ms`, `issues.0.rep_no`, `issues.0.frame_index`, `issues.0.severity`, `issues.0.measured_angle_deg`, `issues.0.mistake_id`, `issues`. Không ca nào `500`. Sau tất cả các ca, số dòng `ai.pose_analyses` và `ai.posture_issues` không đổi (đếm qua `db` trước và sau) |
| POSE-04 | `POST /api/v1/ai/pose-analyses` (lỗi nghiệp vụ) | `auth_headers("demo")`. (1) `V(HAMMER)` (bài không hỗ trợ AI). (2) `V(S1)` + `issues = [{"mistake_id": M_BACK, "offset_ms": 100}, {"mistake_id": M_BENCH, "offset_ms": 200}]` (mã lỗi của bài khác). (3) `V(S1)` + `issues = [{"mistake_id": 2147483647, "offset_ms": 100}]` (mã lỗi không tồn tại). (4) `V(BENCH)` + `issues = [{"mistake_id": M_BACK, "offset_ms": 0}]` | Mọi ca: `422`, `error.code = "validation_error"`. `details` lần lượt có `field` = `set_id`, `issues.1.mistake_id`, `issues.0.mistake_id`, `issues.0.mistake_id`. Không ca nào `409`/`500`. Số dòng `ai.pose_analyses` và `ai.posture_issues` không đổi |
| POSE-05 | `POST /api/v1/ai/pose-analyses` (hiệp không thuộc user / không tồn tại) | (1) `auth_headers("demo")`, `V(POWER_SET)`. (2) `auth_headers("demo")`, `V(<SELECT max(id) FROM training.exercise_sets> + 1000)`. (3) `auth_headers("inprogress")`, `V(DELETED_SET)`. (4) `auth_headers("demo")`: qua `db` chạy `UPDATE training.workout_sessions SET deleted_at = now() WHERE id = SESS(S1)`, rồi gửi `V(S1)` | Mọi ca: `404`, `error.code = "exercise_set_not_found"`, `details == []`. Ca (1) và (2) có cùng `message`, để không lộ sự tồn tại (doc 04 §2.4). Không có dòng `ai.pose_analyses` mới |
| POSE-06 | `GET /api/v1/ai/pose-analyses` (nội dung, thứ tự) | `auth_headers("demo")`. Tạo `A` = POST như POSE-01 (S1), `B` = POST `V(S2)`. Qua `db` chèn `Vd`: `INSERT INTO ai.pose_analyses (set_id, mode, model_name, model_version, created_at) VALUES (S3, 'video_server', 'yolov8_pose', '8.2.0', now() - interval '1 day') RETURNING id`. Gọi GET không tham số | `200`; body đúng 2 key `data`, `pagination`; `pagination == {next_cursor: null, has_more: false}`. `len(data) == 3`; `{data[0].id, data[1].id} == {A.id, B.id}`; `data[2].id == Vd`. Mọi phần tử đúng KEYS-PA. Dãy `(created_at, id)` không tăng.<br>Phần tử của `A` **bằng đúng** body trả về của POST `A` (so sánh cả dict, gồm `issues` theo thứ tự `offset_ms`).<br>Phần tử `Vd`: `mode == "video_server"`, `analyzed_at == null`, `model_name == "yolov8_pose"`, `overall_score == null`, `correct_form_pct == null`, `issues == []`, `issue_count == 0`, `video_job_status == null`, `result_video_media_id == null`, `exercise_id == SQUAT_ID`, `session_id == SESS(S3)` |
| POSE-07 | `GET /api/v1/ai/pose-analyses` (lọc, job video) | `auth_headers("demo")`. Tạo như POSE-06 (`A`, `B`, `Vd`), thêm `C` = POST `V(BENCH)`. Lần lượt gọi: (a) `set_id=S1`; (b) `exercise_id=BENCH_ID`; (c) `exercise_id=SQUAT_ID`; (d) `mode=video_server`; (e) `mode=realtime_edge`; (f) `mode=realtime_edge&exercise_id=SQUAT_ID`; (g) `set_id=POWER_SET`. (h) Qua `db` chèn `INSERT INTO ai.video_analysis_jobs (pose_analysis_id, source_video_media_id) VALUES (Vd, <id media_files có object_key 'users/demo/progress/w00-front.jpg'>)` rồi gọi `mode=video_server` | Mọi ca `200`. Tập `id` lần lượt là: (a) `{A}`; (b) `{C}`; (c) `{A, B, Vd}`; (d) `{Vd}`; (e) `{A, B, C}`; (f) `{A, B}`; (g) `data == []` (200, không 404). (h) đúng 1 phần tử `Vd`, `video_job_status == "queued"`, `result_video_media_id == null` |
| POSE-08 | `GET /api/v1/ai/pose-analyses` (phân trang) | `auth_headers("demo")`. Tạo 3 phân tích qua POST: `V(S1)`, `V(S2)`, `V(S3)`. Gọi `limit=2`, rồi lần theo `next_cursor` | Trang 1: 2 phần tử, `has_more == true`, `next_cursor` là chuỗi. Trang 2: 1 phần tử, `has_more == false`, `next_cursor == null`. Gộp lại được đúng 3 `id` không trùng, bằng tập 3 `id` đã tạo. Dãy `(created_at, id)` gộp qua các trang không tăng |
| POSE-09 | `GET /api/v1/ai/pose-analyses` (cô lập dữ liệu, xoá mềm) | Tạo `A` = POST `V(S1)` và `B` = POST `V(S2)` bằng demo. (a) `auth_headers("power")`. (b) `auth_headers("newbie")`. (c) `auth_headers("admin")`. (d) Qua `db` chạy `UPDATE training.workout_sessions SET deleted_at = now() WHERE id = SESS(S1)`, rồi `auth_headers("demo")` gọi GET | (a), (b), (c): `200`, `data == []`, `pagination == {next_cursor: null, has_more: false}`. Không thấy phân tích của demo, kể cả admin. (d) `200`, tập `id == {B}`: phân tích của hiệp trong buổi đã xoá mềm bị ẩn |
| POSE-10 | `GET /api/v1/ai/pose-analyses` (lỗi tham số) | `auth_headers("demo")`, lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `cursor=<encode_cursor({"foo": 1})>`; `mode=offline`; `set_id=abc`; `exercise_id=abc` | Mọi ca: `422`, `error.code = "validation_error"`; `details[].field` lần lượt chứa `limit`, `limit`, `cursor`, `cursor`, `mode`, `set_id`, `exercise_id`. Không ca nào `500` |
| POSE-11 | 2 endpoint, không đăng nhập / token sai | (a) Không gửi `Authorization`: `POST` với `V(S1)`, và `GET`. (b) `Authorization: Bearer khong-phai-jwt`: `POST` với `V(S1)`, và `GET` | Mọi ca: `401`, `error.code = "token_invalid"`, header `WWW-Authenticate: Bearer`. Không có dòng `ai.pose_analyses` mới |
| POSE-12 | 2 endpoint, thiếu permission (đối chứng có quyền) | (a) `auth_headers("editor")` (`content_editor` **không** có `ai:use`, theo `01_rbac.sql`, doc 04 §2.3): `POST V(S1)` và `GET`. (b) **Đối chứng:** `auth_headers("trainer")` (role `user` còn hạn, `content_editor` đã hết hạn): `POST V(TRAINER_SET)`, rồi `GET` | (a) Cả 2: `403`, `error.code = "permission_denied"`. Không có dòng `ai.pose_analyses` mới. (b) POST `201`, `set_id == TRAINER_SET`; GET `200`, tập `id` == {id vừa tạo} |
| POSE-13 | Không phụ thuộc AI service | `monkeypatch` `get_settings().AI_SERVICE_URL = "http://127.0.0.1:9"`, và `monkeypatch` `httpx.AsyncHTTPTransport.handle_async_request` bằng hàm đếm số lần gọi rồi ném `httpx.ConnectError` (client test dùng `ASGITransport` nên không bị ảnh hưởng). `auth_headers("demo")`: POST như POSE-01, rồi GET | POST `201`, GET `200` chứa phân tích vừa tạo. Bộ đếm lời gọi HTTP ra ngoài `== 0` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Quyền.**
   - Cả 2 endpoint dùng `Depends(require_permission("ai", "use"))`. Căn cứ: `seeds/01_rbac.sql` ("Dùng phân tích tư thế…"); doc 04 §2.2–§2.3 (mọi tính năng AI dùng chung `ai:use`; `content_editor` không có quyền này).
   - `description` Swagger ghi rõ quyền và các `error.code` (doc 05 §4).
   - Dữ liệu luôn lọc theo `user_id = current.id`, suy ra qua hiệp → bài trong buổi → buổi tập (data-dictionary `ai.pose_analyses`: "User/bài tập suy ra qua set → session_exercise → session"). Không nhận `user_id` từ request (doc 05 §2.6).
2. **Không gọi `ai-services`.**
   - Option 1A chạy MediaPipe trên thiết bị ("Mô tả dự án" mục 5, 1A: "hoạt động trực tiếp trên thiết bị"). Design-overview §8 ghi: "kết thúc hiệp → `pose_analyses (mode='realtime_edge', correct_form_pct)` + `posture_issues`".
   - Option 1B (server/YOLOv8) đi qua `/ai/video-jobs` của module `set-rep-tempo` (`modules.json`).
   - `ai-services/README.md` chưa có hợp đồng HTTP cho phân tích tư thế.
   - Vì vậy ghi chú "gọi qua httpx, mock khi test" trong danh mục không áp dụng cho phạm vi vòng này. POSE-13 kiểm chứng module không phát sinh lời gọi mạng (Q3).
3. **Ranh giới đọc dữ liệu module khác** (doc 05 §6.3: không import crud/model chéo module **để sửa dữ liệu**).
   - Module chỉ **đọc** bằng `text()` trong `app/crud/pose_analysis.py`. Không import `app.crud.workout`, `app.models.training`, và không sửa file của module workout:
     - `get_owned_set_context(db, user_id, set_id)`: `training.exercise_sets` ⨝ `session_exercises` ⨝ `workout_sessions` ⨝ `catalog.exercises`, với `s.user_id = :user_id AND s.deleted_at IS NULL`. Trả `set_id`, `session_id`, `exercise_id`, `supports_ai_tracking`, hoặc `None`.
     - `valid_mistake_ids(db, exercise_id, ids)`: `SELECT id FROM catalog.exercise_mistakes WHERE exercise_id = :exercise_id AND id = ANY(:ids)`.
   - Danh sách đọc từ view `ai.v_pose_analysis_details` (thuộc schema `ai` của module; view đã lọc buổi xoá mềm), JOIN `ai.pose_analyses` để lấy `feedback_summary`, `keypoints_media_id`, `created_at`. Lỗi lấy từ `ai.posture_issues`.
   - Số dẫn xuất (`issue_count`, `critical_issue_count`) lấy từ view, không tự đếm lại bằng Python (doc 05 §2.2).
   - Nếu nhóm muốn đi qua service Training thì xem Q5.
4. **Request `CreatePoseAnalysisRequest`** (ràng buộc khớp CHECK của `07_ai.sql`, doc 05 §4):
   - `set_id`: `int`, `gt=0`, `le=9223372036854775807` (bigint, tránh tràn khi bind → 500).
   - `model_name`, `model_version`: chuỗi bắt buộc, `min_length=1`, `max_length=50` (khớp `varchar(50)`).
   - `correct_form_pct`: bắt buộc, `0 ≤ x ≤ 100`. Bắt buộc vì kịch bản 1A.5 lưu "tỷ lệ % đúng form".
   - `overall_score`: tuỳ chọn, `0..100`. `detected_rep_count`: tuỳ chọn, `ge=0`, `le=32767`.
   - `feedback_summary`: tuỳ chọn, `max_length=2000` (cột `text` không giới hạn; module tự chốt để chặn payload lớn).
   - `analyzed_at`: tuỳ chọn, phải có múi giờ (`AwareDatetime`, sai → `422 analyzed_at`). Không muộn hơn giờ DB + 5 phút (kiểm tra ở service bằng `DataValidationError`, `field="analyzed_at"`); vắng mặt → giờ DB. Như vậy luôn thoả `ck_pose_analyses_realtime_done`.
   - `issues`: list `CreatePostureIssueRequest`, mặc định `[]`, tối đa 500 phần tử. Mỗi phần tử:
     - `mistake_id`: int bắt buộc, `gt=0`, `le=2147483647`;
     - `rep_no`: tuỳ chọn, `ge=1`, `le=32767`;
     - `offset_ms`: bắt buộc, `ge=0`, `le=2147483647`;
     - `frame_index`: tuỳ chọn, `ge=0`;
     - `severity`: `IssueSeverity`, mặc định `warning`;
     - `measured_angle_deg`: tuỳ chọn, `0..360`.
   - Request **không** có `mode` (server luôn ghi `realtime_edge`; `video_server` do module `/ai/video-jobs` tạo) và **không** có `keypoints_media_id` (Q2).
5. **Thứ tự kiểm tra ở service** (`pose_analysis_service.create_analysis`):
   1. Pydantic.
   2. `analyzed_at` so với giờ DB.
   3. `get_owned_set_context`; `None` → `NotFoundError("exercise_set_not_found", …)` với **một message duy nhất** cho cả "không tồn tại", "của user khác" và "buổi đã xoá mềm" (doc 04 §2.4, doc 05 §2.6; mã đã đăng ký ở §10.3, tiền lệ `workout_service`).
   4. `supports_ai_tracking = false` → `422`, `field="set_id"`. Căn cứ COMMENT `catalog.exercises.supports_ai_tracking`: "TRUE = có thuật toán AI chấm tư thế/đếm rep cho bài này".
   5. Mọi `mistake_id` phải thuộc đúng bài của hiệp, theo trigger `trg_posture_issues_exercise_match`. Kiểm tra **trước** khi insert để không rơi vào handler `IntegrityError` (sẽ thành `409`/`422` không có field). Phần tử sai đầu tiên → `422`, `field="issues.<index>.mistake_id"`. Mã không tồn tại cũng báo như vậy.
   6. Insert `pose_analyses` (`mode=realtime_edge`) → `flush` → insert các `posture_issues` → **một lần `commit`** ở service (doc 05 §6.1).
   7. Đọc lại và trả `PoseAnalysisResponse`.
   - Không sửa `training.exercise_sets`.
6. **Không chặn nhiều phân tích cho cùng một hiệp.** DB không có unique trên `pose_analyses.set_id`, và một hiệp có thể có cả bản realtime lẫn bản video (POSE-02b). Chống gửi lặp khi retry xem Q4.
7. **Response `PoseAnalysisResponse`** đúng KEYS-PA (mục 5).
   - `id` là UUID chuỗi. `set_id`, `exercise_id`, `issues[].id`, `mistake_id` là số nguyên: theo DB và doc 05 §2.4, CLAUDE.md §3 (DB thắng ví dụ `"id": "0001"`), và tiền lệ `ExerciseSetResponse.id: int`.
   - `mode` là `AnalysisMode`; `video_job_status` là `JobStatus | None`; `severity` là `IssueSeverity` (chuỗi trùng DB, doc 05 §2.3).
   - `overall_score`, `correct_form_pct`, `measured_angle_deg` là `float | None`.
   - Thời điểm ISO-8601 UTC hậu tố `Z`. `issues` sắp `offset_ms ASC, id ASC`.
   - Không trả `user_id`. Có `json_schema_extra` ví dụ squat (82.5 điểm, 76 %, lỗi `SQUAT_BACK_ROUNDING`).
8. **Danh sách:**
   - Keyset `(created_at DESC, id DESC)`, cursor qua `decode_keyset_cursor(cursor, "created_at")`, dựng bằng `build_page` (lấy `limit + 1`, không `COUNT(*)`; Claude_api_respone §5).
   - `limit` mặc định 20, `ge=1, le=100`.
   - Lọc `set_id: int`, `exercise_id: int`, `mode: AnalysisMode` (sai kiểu → `422`). Lọc theo hiệp của user khác trả `200` với `data == []`, không 404.
   - Lỗi của các phân tích trong trang được lấy bằng **một** truy vấn `pose_analysis_id = ANY(:ids)`, không N+1.
9. **201 + `Location`** theo Claude_api_respone §4: `/api/v1/ai/pose-analyses/{id}`. Route GET chi tiết chưa làm ở vòng này (Q1); `Location` vẫn là URI định danh theo contract (cùng cách module `progress-gallery` đã chốt).
10. **Mã lỗi** chỉ dùng mã đã đăng ký ở §10: `validation_error`, `exercise_set_not_found`, `permission_denied`, `token_invalid` (do `get_current_user` trả), `internal_error` (handler chung). Không dùng `pose_analysis_not_found` hay bất kỳ mã chưa đăng ký nào.
11. **Test:**
    - Không sửa `tests/conftest.py`; helper tra id seed đặt trong `test_pose_analyses_api.py`.
    - Dữ liệu `ai.*` tạo qua API hoặc `db` trong transaction rollback; không commit, không sửa seed.
    - Không gọi mạng (POSE-13).
12. **Không thêm thư viện** (`allow_new_dependencies: no`). Không sửa file core, trừ đúng dòng import và một dòng `include_router` trong `api/v1/router.py` (doc 05 §9.4). Nếu thấy bắt buộc phải sửa core hoặc file của module workout thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Câu hỏi mở: cần đăng ký mã `pose_analysis_not_found` ở §10 (đề xuất status 404) để làm `GET /api/v1/ai/pose-analyses/{id}`, và có thể cả `DELETE`. Phân tích không tồn tại, của user khác hoặc thuộc buổi đã xoá mềm đều trả 404. Chưa có trả lời thì các route này nằm ngoài phạm vi.
- **Q2.** File keypoint thô (`keypoints_media_id`, phục vụ huấn luyện lại) cần luồng upload media. Luồng này thuộc tiền tố `/media` của module `progress-gallery`, mà module đó chưa có route. Khi có, request có nhận `keypoints_media_id` không, và phải kiểm tra media thuộc user (`uploaded_by_user_id`) ra sao? Cần thêm mã lỗi nào (vd `media_not_found`, 404) thì phải đăng ký ở §10.
- **Q3.** Ghi chú danh mục nói "gọi qua httpx, mock khi test". Theo mục 6 ý 2, phạm vi 1A không cần gọi AI service. Nhóm có muốn backend gọi `ai-services` để chấm lại hoặc kiểm tra kết quả realtime không? Nếu có thì cần hợp đồng HTTP trong `ai-services/README.md` và một mã lỗi khi AI service lỗi (hiện `service_unavailable` §10 chỉ nêu "PostgreSQL, Redis").
- **Q4.** App gửi lại khi mất mạng có thể tạo trùng phân tích. Có cần hỗ trợ header `Idempotency-Key` (Claude_api_respone §6) cho `POST /ai/pose-analyses` không? Nếu có thì cần thêm bảng/cột lưu khoá, nghĩa là phải sửa `docs/database/` trước.
- **Q5.** Module đang đọc `training.*` và `catalog.exercise_mistakes` bằng `text()` chỉ đọc (mục 6, ý 3). Nhóm có muốn module Training (member3) cung cấp hàm public, ví dụ `workout_service.get_owned_set_context(db, user_id, set_id)`, để gọi qua service thay thế không?
- **Q6.** Biểu đồ xu hướng điểm kỹ thuật (`ai.v_form_score_trend`, "hiển thị trên Dashboard" ở bước 1A.5) nên đặt ở `/dashboard` (module `body-dashboard`, đã xong) hay thêm route con dưới `/ai/pose-analyses`?
- **Q7.** `catalog.exercise_mistakes.ai_detectable = false` nghĩa là AI không phát hiện được lỗi đó. Có chặn (`422 issues.N.mistake_id`) khi app gửi mã lỗi loại này không? Hiện tại module **không chặn**.
- **Q8.** Có yêu cầu hiệp phải đã hoàn thành (`exercise_sets.completed_at IS NOT NULL`) trước khi lưu phân tích không? Hiện tại module **không yêu cầu**, vì app có thể lưu phân tích ngay khi bấm "Dừng", trước khi xác nhận hiệp.

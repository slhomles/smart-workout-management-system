---
module: be-system-reports
branch: feat/add-system-summary-report
commit_scope: system-reports
owner: phuc
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Backend: thống kê toàn hệ thống cho admin

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Thêm một endpoint chỉ đọc. Endpoint trả số liệu tổng hợp toàn hệ thống cho trang **Tổng quan** của website quản trị (`admin-web-standards.md` §4.1: menu "Tổng quan", feature `dashboard`, quyền `system_report:read`). Số liệu gồm:
- số user theo trạng thái;
- số user mới theo ngày;
- số buổi tập hoàn thành và tổng khối lượng (kg) theo ngày;
- lượt dùng AI theo ngày (phân tích tư thế realtime, quét thiết bị, job video);
- số job video theo trạng thái.

Module không thuộc chức năng đánh số nào trong "Mô tả dự án" (`feature: null`). Nó phục vụ quản trị và nằm dưới tiền tố `/reports` đã chốt (doc 05 §6.3, dòng Reports). Chỉ trả **số đếm/tổng**, không có dữ liệu cá nhân.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| GET | `/api/v1/reports/system-summary` | Thống kê tổng hợp toàn hệ thống trong khoảng ngày `from`–`to` (UTC) | `system_report:read` (chỉ `admin`, doc 04 §2.3) |

**Query**

| Param | Kiểu | Mặc định | Ràng buộc |
|---|---|---|---|
| `from` | date `YYYY-MM-DD` | `to − 29 ngày` | `from ≤ to` |
| `to` | date `YYYY-MM-DD` | hôm nay theo UTC | `(to − from) + 1 ≤ 90` ngày (tính cả hai đầu) |

- Trong Python, `from` là từ khoá nên dùng `Query(None, alias="from")` (tương tự cho `to`).
- Sai định dạng ngày: FastAPI trả `422 validation_error`, `details[].field = "from"` hoặc `"to"` (handler `_field_path` đã bỏ tiền tố `query`).
- Vi phạm `from > to` hoặc khoảng vượt 90 ngày: service `raise DataValidationError([ErrorDetail(field="from", message=..., code="value_error")])` → `422 validation_error`.

**Response 200**: một object, không phải `Page`. Schema `SystemSummaryResponse` trong `app/schemas/system_report.py`:

```json
{
  "start_date": "2001-03-01",
  "end_date": "2001-03-31",
  "timezone": "UTC",
  "generated_at": "2026-11-30T08:00:00Z",
  "users": {
    "by_status": { "pending_verification": 1, "active": 12, "locked": 1, "disabled": 1 },
    "total": 15,
    "new_total": 2
  },
  "workouts": { "completed_sessions_total": 2, "total_volume_kg": 1400.0 },
  "ai_usage": {
    "pose_analyses_total": 1,
    "equipment_scans_total": 1,
    "video_jobs_total": 2,
    "video_jobs_by_status": { "queued": 1, "processing": 0, "completed": 0, "failed": 1, "cancelled": 0 }
  },
  "daily": [
    { "date": "2001-03-01", "new_users": 0, "completed_sessions": 0, "total_volume_kg": 0.0,
      "pose_analyses": 0, "equipment_scans": 0, "video_jobs": 0 }
  ]
}
```

Quy tắc tính:

1. **Ngày theo UTC.** Mọi mốc thời gian quy về ngày bằng `(ts AT TIME ZONE 'UTC')::date`. Lọc khoảng bằng `ts >= start_date 00:00Z AND ts < (end_date + 1) 00:00Z`, không phụ thuộc `TimeZone` của phiên DB. Swagger `description` phải ghi rõ "ngày tính theo UTC" và quyền `system_report:read` (doc 04 §2.4 ý 2).
2. **`daily` dày đặc.** Mỗi ngày từ `start_date` đến `end_date` có đúng một phần tử, xếp tăng dần, ngày không có dữ liệu thì mọi số là `0` (volume `0.0`). Độ dài = `(end_date − start_date) + 1`.
3. **`users.by_status`** là ảnh chụp hiện tại, không lọc theo khoảng ngày:
   - đếm `auth.users` có `deleted_at IS NULL`, nhóm theo `status` (`auth.user_status`);
   - luôn đủ 4 key của `UserStatus`, trạng thái không có user thì `0`;
   - `total` = tổng 4 giá trị.
4. **`new_users` / `users.new_total`**: `auth.users.created_at` nằm trong khoảng, `deleted_at IS NULL`.
5. **`completed_sessions` / `total_volume_kg`**:
   - lấy từ view `training.v_session_summary`. View đã loại buổi xoá mềm, và `total_volume_kg` đã bỏ hiệp khởi động và hiệp chưa hoàn thành (doc 05 §2.2: không tự tính volume trong Python);
   - điều kiện `status = 'completed'`, ngày theo `ended_at`;
   - JOIN `auth.users` để loại user đã xoá mềm;
   - volume là số thực kg, làm tròn 2 chữ số.
6. **`pose_analyses`**:
   - `ai.pose_analyses` có `mode = 'realtime_edge'`, ngày theo `created_at`;
   - phân tích `video_server` được đếm qua `video_jobs` để không đếm đôi;
   - user suy ra qua `set_id → training.exercise_sets → session_exercises → workout_sessions.user_id`, loại user đã xoá mềm.
7. **`equipment_scans`**: `ai.equipment_scans`, ngày theo `scanned_at`, loại user đã xoá mềm.
8. **`video_jobs` / `video_jobs_by_status`**:
   - `ai.video_analysis_jobs`, ngày theo `created_at`, user suy ra qua `pose_analysis_id → set → session`, loại user đã xoá mềm;
   - `video_jobs_by_status` đếm theo `status` hiện tại (`util.job_status`) của các job tạo trong khoảng, luôn đủ 5 key của `JobStatus`.
9. Các `*_total` = tổng cột tương ứng trong `daily`.

**Vị trí code** (doc 05 §6.1, §6.2):
- **Endpoint** thêm vào `app/api/v1/endpoints/reports.py`, dùng router `/reports` sẵn có:
  - khai báo `@router.get("/system-summary", ...)` **trước** `@router.get("/{report_id}")`, nếu không path sẽ khớp `/{report_id}` và trả 422;
  - dùng `require_permission("system_report", "read")`, `response_model=SystemSummaryResponse`, `status_code=200`, `responses=ERROR_RESPONSES`, có `summary` và `description`.
- **Service**: file mới `app/services/system_report_service.py`, gồm kiểm tra khoảng ngày, gọi crud, ghép `daily`. Chỉ đọc, không commit.
- **CRUD**: file mới `app/crud/system_report.py`, gồm các truy vấn tổng hợp `GROUP BY` ngày qua `text()`/`select(func…)`.
- **Schema**: file mới `app/schemas/system_report.py`. Enum lấy từ `app/models/enums.py` (`UserStatus`, `JobStatus`).
- **Test**: `tests/integration/test_system_reports_api.py`.
- **Không có thay đổi DB**: KHÔNG thêm bảng, view, materialized view hay migration. Chỉ đọc.

Bảng/view DB dùng (chỉ đọc):
- `auth.users`;
- `training.v_session_summary`, `training.exercise_sets`, `training.session_exercises`, `training.workout_sessions`;
- `ai.pose_analyses`, `ai.equipment_scans`, `ai.video_analysis_jobs`.

## 3. Ngoài phạm vi

- Giao diện trang Tổng quan trên `admin-web/` (module riêng).
- Mọi thay đổi schema DB, view, materialized view (`analytics.mv_daily_user_summary` tính theo múi giờ user nên không dùng được cho thống kê UTC), migration Alembic.
- Cache Redis cho số liệu thống kê.
- Danh sách chi tiết user, buổi tập hay job (đã có hoặc sẽ có ở `/users`, `/ai/video-jobs`). Endpoint này chỉ trả số đếm.
- Chọn múi giờ khác UTC, nhóm theo tuần/tháng.
- Sửa file core (`router.py` đã có `reports.router`, không cần thêm dòng).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/architecture/Claude_api_respone.md` §1, §3, §4, §8, §10. Chỉ dùng `validation_error`, `token_invalid`, `permission_denied`.
- `docs/architecture/05-tooling-workflow.md` §2.2 (volume lấy từ view, đơn vị kg), §2.3 (enum), §2.6, §6.1–§6.3, §10.
- `docs/architecture/04-auth-strategy.md` §2.2–§2.4 (`system_report:read` chỉ `admin`; role hết hạn bị bỏ qua).
- `docs/database/data-dictionary.md`: `auth.users`, `training.workout_sessions`, `training.exercise_sets`, `ai.pose_analyses`, `ai.video_analysis_jobs`, `ai.equipment_scans`, mục "Views" (`training.v_session_summary`).
- `database/postgresql/views/02_training.sql` (định nghĩa `v_session_summary`).
- `database/postgresql/seeds/01_rbac.sql`, `90_test_users.sql` (persona, `deleted@` = NN 14, `trainer@` = NN 16 có role `content_editor` hết hạn); `docs/database/test-dataset.md` §2 ("Không có dữ liệu AI").
- `docs/guides/coding-standards.md`: hàm ≤ 40 dòng, file ≤ 300 dòng.
- Code tham khảo:
  - `app/api/v1/endpoints/reports.py`, `app/services/report_service.py` (mẫu `DataValidationError` + `ErrorDetail`);
  - `app/core/dependencies.py` (`require_permission`, 401 `token_invalid`);
  - `app/core/exceptions.py`, `app/schemas/base.py` (`ERROR_RESPONSES`);
  - `tests/conftest.py` (`db`, `client`, `auth_headers`, `persona_id`);
  - `tests/integration/test_pose_analyses_api.py`, `test_equipment_scans_api.py` (mẫu chèn `ai.*` bằng SQL trong transaction rollback).

## 5. Test cases

Quy ước dữ liệu test:
- Seed có thời gian tương đối theo lúc khởi tạo DB, và DB trên VM dùng chung. Vì vậy các ca kiểm tra số liệu **tự chèn dữ liệu trong transaction của fixture `db`** (rollback cuối test), đặt ở **tháng 3/2001**, nơi chắc chắn không có seed. Sau đó gọi API với khoảng ngày năm 2001.
- Các bảng có `created_at`/`queued_at` thì gán tường minh bằng mốc 2001, để thoả `ck_video_analysis_jobs_times`.
- Bài tập dùng slug có thật trong seed, ví dụ `barbell-back-squat`.
- User mới chèn có email dạng `sysr-…@example.com`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| SYSR-01 | `GET /api/v1/reports/system-summary` | admin@, không truyền tham số | `200`; `end_date` = hôm nay UTC, `start_date` = hôm nay UTC − 29 ngày; `timezone = "UTC"`; `daily` có đúng 30 phần tử, `date` liên tiếp tăng dần từ `start_date` đến `end_date`; `generated_at` là ISO-8601 UTC |
| SYSR-02 | như trên | admin@, kiểm tra cấu trúc và không lộ dữ liệu cá nhân | `200`. Key cấp 1 đúng bằng `{start_date, end_date, timezone, generated_at, users, workouts, ai_usage, daily}`; `users.by_status` đủ 4 key `pending_verification, active, locked, disabled`; `ai_usage.video_jobs_by_status` đủ 5 key `queued, processing, completed, failed, cancelled`; mỗi phần tử `daily` đúng key `{date, new_users, completed_sessions, total_volume_kg, pose_analyses, equipment_scans, video_jobs}`; chuỗi JSON không chứa `"@"` và không chứa UUID persona nào (vd `5eed0000-0000-4000-8000-000000000003`); không có key `data`, `pagination`, `success` |
| SYSR-03 | như trên | admin@; trong test chèn 1 user `status='locked'` (chưa xoá) và 1 user `status='disabled'` có `deleted_at` | `200`; `users.by_status` bằng kết quả `SELECT status, count(*) FROM auth.users WHERE deleted_at IS NULL GROUP BY status` chạy trong cùng transaction (trạng thái vắng thì `0`); so với lần gọi trước khi chèn: `locked` tăng đúng 1, `disabled` không đổi; `users.total` = tổng 4 giá trị |
| SYSR-04 | `?from=2001-03-01&to=2001-03-31` | admin@; chèn user có `created_at` `2001-03-10T23:30:00Z`, `2001-03-11T00:30:00Z`, và 1 user `2001-03-10T12:00:00Z` có `deleted_at` | `200`; `daily` ngày `2001-03-10` có `new_users = 1`, ngày `2001-03-11` có `new_users = 1` (chia ngày theo UTC, không theo Asia/Ho_Chi_Minh); `users.new_total = 2`; các ngày khác `new_users = 0` |
| SYSR-05 | `?from=2001-03-01&to=2001-03-31` | admin@; chèn cho demo@: (a) buổi `completed` từ `2001-03-10T10:00Z` đến `11:00Z`, bài `barbell-back-squat` có hiệp `working` 10×100 kg đã hoàn thành, hiệp `warmup` 10×20 kg đã hoàn thành, hiệp `working` 5×100 kg `completed_at = NULL`; (b) buổi `completed` từ `2001-03-10T23:30Z` đến `2001-03-11T00:10Z`, hiệp `working` 8×50 kg đã hoàn thành | `200`; ngày `2001-03-10`: `completed_sessions = 1`, `total_volume_kg = 1000.0`; ngày `2001-03-11`: `completed_sessions = 1`, `total_volume_kg = 400.0` (tính theo `ended_at`); `workouts.completed_sessions_total = 2`, `workouts.total_volume_kg = 1400.0` |
| SYSR-06 | như SYSR-05 | admin@; chèn thêm trong ngày `2001-03-10`: 1 buổi `abandoned` của demo@, 1 buổi `completed` của demo@ có `deleted_at`, 1 buổi `completed` của deleted@ (`persona_id(14)`), mỗi buổi có hiệp `working` đã hoàn thành | `200`; ngày `2001-03-10` vẫn `completed_sessions = 1`, `total_volume_kg = 1000.0` (chỉ buổi (a) của SYSR-05); 3 buổi thêm không được tính |
| SYSR-07 | `?from=2001-03-01&to=2001-03-31` | admin@; trên một hiệp của demo@ chèn: 1 `ai.pose_analyses` `mode='realtime_edge'` (`created_at`, `analyzed_at` = `2001-03-10T08:00Z`), 1 `ai.pose_analyses` `mode='video_server'` kèm 1 `ai.video_analysis_jobs` `status='queued'` (`created_at`, `queued_at` = `2001-03-10T09:00Z`); `ai.equipment_scans` của demo@ `scanned_at='2001-03-11T01:00Z'`; `ai.equipment_scans` của deleted@ `scanned_at='2001-03-10T05:00Z'` | `200`; ngày `2001-03-10`: `pose_analyses = 1`, `video_jobs = 1`, `equipment_scans = 0`; ngày `2001-03-11`: `equipment_scans = 1`; `ai_usage.pose_analyses_total = 1` (không đếm bản `video_server`), `equipment_scans_total = 1`, `video_jobs_total = 1` |
| SYSR-08 | `?from=2001-03-01&to=2001-03-31` | admin@; chèn 2 job video của demo@ trong tháng 3/2001 (mỗi job một `pose_analysis` `video_server` riêng): 1 `queued`, 1 `failed` (`started_at`, `finished_at`, `error_message` hợp lệ); chèn thêm 1 job `completed` ngày `2001-04-05` | `200`; `ai_usage.video_jobs_by_status = {"queued": 1, "processing": 0, "completed": 0, "failed": 1, "cancelled": 0}`; `video_jobs_total = 2` (job tháng 4 nằm ngoài khoảng) |
| SYSR-09 | `?from=2001-02-01&to=2001-02-03` | admin@, khoảng không có dữ liệu | `200`; `daily` có 3 phần tử `2001-02-01`, `2001-02-02`, `2001-02-03`, mọi số `0`, `total_volume_kg = 0.0`; `users.new_total = 0`, `workouts.completed_sessions_total = 0`, `workouts.total_volume_kg = 0.0`, mọi `ai_usage.*_total = 0`, mọi giá trị `video_jobs_by_status` = `0`; `users.by_status` vẫn là ảnh chụp hiện tại (`total > 0`) |
| SYSR-10 | `?from=2001-03-10&to=2001-03-10` | admin@, một ngày | `200`; `start_date = end_date = "2001-03-10"`; `daily` có đúng 1 phần tử |
| SYSR-11 | `?from=2001-01-01&to=2001-03-31` | admin@, đúng 90 ngày (tính cả hai đầu) | `200`; `daily` có đúng 90 phần tử |
| SYSR-12 | `?from=2001-01-01&to=2001-04-01` | admin@, 91 ngày | `422`; `error.code = "validation_error"`; `error.details[0].field = "from"`, `details[0].code = "value_error"` |
| SYSR-13 | `?from=2001-03-10&to=2001-03-01` | admin@, `from > to` | `422`; `error.code = "validation_error"`; `error.details[0].field = "from"` |
| SYSR-14 | `?from=2001-13-01` | admin@, sai định dạng ngày | `422`; `error.code = "validation_error"`; có phần tử `details` với `field = "from"` |
| SYSR-15 | `?to=2001-03-31` | admin@, chỉ truyền `to` | `200`; `start_date = "2001-03-02"`, `end_date = "2001-03-31"`; `daily` có 30 phần tử |
| SYSR-16 | `GET /api/v1/reports/system-summary` | Không gửi `Authorization` | `401`; `error.code = "token_invalid"`; header `WWW-Authenticate: Bearer` |
| SYSR-17 | như trên | editor@ (`content_editor`, không có `system_report:read`) | `403`; `error.code = "permission_denied"` |
| SYSR-18 | như trên | demo@ (role `user`) | `403`; `error.code = "permission_denied"` (không phải `422`: route không bị `/{report_id}` bắt nhầm) |
| SYSR-19 | như trên | trainer@ (role `user` + `content_editor` đã hết hạn) | `403`; `error.code = "permission_denied"` |
| SYSR-20 | `GET /openapi.json` | Đọc tài liệu Swagger của route | `200`; `paths["/api/v1/reports/system-summary"]["get"]` có `description` chứa `"UTC"` và `"system_report:read"`; tham số query có tên `from` và `to`; response `200` tham chiếu schema `SystemSummaryResponse` (không phải `Page`) |
| SYSR-21 | `GET /api/v1/reports` | demo@, kiểm tra hồi quy route cũ sau khi thêm route mới | `200`; body dạng `Page` (`data`, `pagination.has_more`) như trước |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. **Route & quyền.**
   - `GET /api/v1/reports/system-summary` dưới tiền tố `/reports` đã chốt (doc 05 §6.3, notes danh mục); không tạo tiền tố mới.
   - Quyền `require_permission("system_report", "read")`, đã có trong `seeds/01_rbac.sql`, chỉ `admin` (doc 04 §2.3).
   - Server quyết định bằng permission, không theo claim `roles` (doc 04 §2.4).
2. **Thứ tự route.** Route `/system-summary` PHẢI được khai báo trước `/{report_id}` trong `reports.py`. Nếu khai báo sau, Starlette khớp `/{report_id}` rồi trả `422` vì không phải UUID. SYSR-01 và SYSR-18 kiểm chứng điều này.
3. **Mã lỗi.** Chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10:
   - `validation_error` (422);
   - `token_invalid` (401, do `get_current_user` sẵn có, §10.1);
   - `permission_denied` (403).

   Không cần mã mới.
4. **Response là object** (`Claude_api_respone.md` §1, §4 "GET one"), không bọc envelope, không phải `Page`. Lý do: số liệu có kích thước cố định, tối đa 90 phần tử `daily`.
5. **Tên field ngày.** Request dùng `from`/`to` (doc 05 §2.5: chuỗi thời gian dùng `from`/`to`). Response dùng `start_date`/`end_date`, cả hai **tính cả hai đầu**. Không dùng `period_end` để tránh nhầm với `period_end` loại "không bao gồm" của `ReportExportResponse`.
6. **Giới hạn khoảng.** Tối đa 90 ngày tính cả hai đầu, tức `(to − from).days + 1 ≤ 90`. Mặc định 30 ngày gần nhất (`to` = hôm nay UTC, `from = to − 29`).
   - Chỉ có `from`: `to` = hôm nay UTC.
   - Chỉ có `to`: `from = to − 29`.
   - Không chặn `to` ở tương lai (các ngày tương lai cho số 0).
   - Lỗi `from > to` và lỗi vượt 90 ngày dùng `ErrorDetail(field="from", code="value_error")`, theo mẫu `report_service.create_report`.
7. **UTC.** Cả hệ thống dùng chung một múi giờ, không theo `user_profiles.timezone`. Lọc theo nửa khoảng `[start 00:00Z, end+1 00:00Z)` và nhóm bằng `AT TIME ZONE 'UTC'`. Không dùng `analytics.mv_daily_user_summary`, vì view này chia ngày theo múi giờ user và cần refresh.
8. **Loại user đã xoá mềm ở mọi chỉ số.**
   - Notes yêu cầu loại user xoá mềm ở `by_status`.
   - Để nhất quán với `test-dataset.md` §2 (persona `deleted`: "API không được trả dữ liệu này"), spec mở rộng việc loại này cho user mới, buổi tập và lượt dùng AI.
   - Buổi tập xoá mềm đã bị loại sẵn trong `training.v_session_summary`.
9. **`users.by_status` là ảnh chụp hiện tại.** Các chỉ số còn lại lọc theo khoảng ngày. `video_jobs_by_status` đếm trạng thái hiện tại của job **tạo trong khoảng**.
10. **Chống đếm đôi AI.** `pose_analyses` chỉ đếm `mode='realtime_edge'`. Phân tích video (`video_server`) được đếm ở `video_jobs`, vì mỗi job gắn 1-1 với một `pose_analysis` `video_server`.
11. **Mốc ngày của từng nguồn:**
    - user mới: `auth.users.created_at`;
    - buổi hoàn thành: `ended_at` (thời điểm hoàn thành; buổi vắt qua nửa đêm UTC tính vào ngày kết thúc);
    - phân tích tư thế: `ai.pose_analyses.created_at`;
    - quét thiết bị: `ai.equipment_scans.scanned_at`;
    - job video: `ai.video_analysis_jobs.created_at`.
12. **Volume** lấy từ `training.v_session_summary.total_volume_kg` (doc 05 §2.2: không tính lại volume bằng Python). Trả số thực kg làm tròn 2 chữ số, `0.0` khi không có.
13. **Truy cập dữ liệu nhiều schema.**
    - Đây là truy vấn **chỉ đọc**, tổng hợp bằng `text()`/`select(func…)` trong `app/crud/system_report.py`. Notes yêu cầu "tính bằng truy vấn tổng hợp trong crud/service".
    - Doc 05 §6.3 chỉ cấm import crud/model chéo module **để sửa dữ liệu**. Tiền lệ: `report_service` đã import `dashboard_crud`, `auth_crud`.
    - Service không commit.
14. **Không sửa core, không thêm thư viện.** `router.py` đã có `reports.router`. `ERROR_RESPONSES`, `DataValidationError`, `ErrorDetail` đã có sẵn.
15. **Dữ liệu test** dùng tháng 1–4/2001, chèn trong transaction rollback. Lý do: seed tương đối theo lúc init DB, DB trên VM dùng chung, và seed không có dữ liệu `ai.*` (`test-dataset.md`). SYSR-03 so sánh với SQL độc lập thay vì hằng số persona.
16. **Câu hỏi mở (không chặn module, không có TC phụ thuộc):**
    - Q1: Trang Tổng quan có cần thêm chỉ số "user hoạt động theo ngày" (ví dụ theo `auth.login_attempts` thành công hoặc `user_devices.last_seen_at`) không? Hiện ngoài phạm vi.
    - Q2: Có cần cache Redis cho endpoint này (ví dụ TTL 5 phút) khi dữ liệu lớn không? Hiện mỗi lần gọi đều truy vấn trực tiếp.
    - Q3: Có muốn `video_jobs_by_status` là ảnh chụp toàn hàng đợi hiện tại (không lọc khoảng ngày) để theo dõi tồn đọng không? Hiện đang lọc theo `created_at` trong khoảng (ý 9).

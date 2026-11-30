---
module: be-video-worker-api
branch: feat/add-video-worker-api
commit_scope: video-worker
owner: member3
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: yes
allow_new_dependencies: no
---

# Module: Backend route cho worker video: nhận job, tải video gốc, báo kết quả hoặc lỗi

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm nốt phía backend của **luồng video phía server** cho **chức năng số 6, Đếm Set/Rep và Đo Tempo** (và chức năng 5, Option 1B) trong "Mô tả dự án". Module trả lời câu hỏi Q1 của `set-rep-tempo` theo hợp đồng đã chốt ở `docs/architecture/06-ai-contracts.md` §3.

| Bước ("Mô tả dự án", mục 5 1B / mục 6) | Thành phần phục vụ |
|---|---|
| Người dùng gửi video của một hiệp, backend đưa vào hàng đợi | **Đã có** (`set-rep-tempo`): `POST /api/v1/ai/video-jobs` tạo job `queued` |
| "AI Worker kéo tác vụ từ Queue về" | `POST /api/v1/ai/video-jobs/claim` (module này) |
| Worker chạy model trên từng khung hình video gốc | `GET /api/v1/ai/video-jobs/{job_id}/source-video` (module này) |
| "AI Worker đẩy video kết quả lên Storage, báo Core Backend cập nhật trạng thái thành COMPLETED"; điền rep và tempo vào sổ tập | `POST /api/v1/ai/video-jobs/{job_id}/result` (multipart, module này) → `video_job_service.record_result` (đã có) → `workout_ai_service.apply_ai_rep_events` (đã có) |
| Worker gặp lỗi xử lý | `POST /api/v1/ai/video-jobs/{job_id}/failure` (module này) → `video_job_service.record_failure` (đã có) |
| Người dùng xem trạng thái/kết quả | **Đã có:** `GET /api/v1/ai/video-jobs` |

Hiện trạng code (đã kiểm tra bằng Glob/Read):
- **Đã có (module `set-rep-tempo` đã merge):**
  - `app/api/v1/endpoints/video_jobs.py`: `router = APIRouter(prefix="/ai/video-jobs", tags=["AI"])`, có `POST ""` và `GET ""`.
  - `app/services/video_job_service.py` (193 dòng): `create_job`, `list_jobs`, `start_job(db, job_id, worker_id)`, `record_result(db, job_id, req)`, `record_failure(db, job_id, req)`, `_lock_pending_job`, `DEFAULT_MODEL_*`, `WORKER_ID_MAX_LENGTH = 100`.
  - `app/crud/video_job.py` (111 dòng): `JOB_SELECT` (gắn sẵn `WHERE d.user_id = :user_id`), `get_available_video`, `lock_job`, `get_pose_analysis`, `get_job`, `list_jobs`.
  - `app/schemas/video_job.py` (145 dòng): `CreateVideoJobRequest`, `VideoJobListQuery`, `VideoJobResultRequest` (có `field_validator` `_rep_no_continuous`), `VideoJobFailureRequest`, `VideoJobResponse`.
  - `app/models/ai.py`: `PoseAnalysis`, `VideoAnalysisJob`. `app/models/media.py`: `MediaFile`.
  - `app/services/workout_ai_service.py`: `apply_ai_rep_events`.
  - `app/services/storage_service.py`: `put_object(object_key, data, mime_type) -> StoredObject`, `read_object(bucket, object_key) -> bytes | None` (local hoặc S3, chạy trong thread).
  - `app/core/exceptions.py`: `UnauthorizedError` (nhận tham số `code`), `NotFoundError`, `ConflictError`, `DataValidationError`, `ServiceUnavailableError`.
  - `app/core/config.py`: **chưa có** `AI_WORKER_TOKEN`. `ai-services/app/core/config.py` đã có `AI_WORKER_TOKEN: str = ""`.
  - Test: `tests/integration/test_video_jobs_api.py` có các helper `squat_sets`, `persona_user_id`, `make_video`, `make_deleted_video`, `post_job`, `assert_error`, `set_snapshot`, `rep_event_count`, `squat_exercise`, `KEYS_VJ`. `tests/unit/test_core_units.py` dòng 25 dựng `Settings(APP_ENV="production", …)` hợp lệ, **chưa có** `AI_WORKER_TOKEN`.
  - Tiền lệ trả file: `GET /reports/{id}/image` (`response_class=Response`). Tiền lệ lưu file + 503 kho: `gallery_service._store_original` (`ErrorDetail(field="storage", code="down")`). Fixture `local_storage`: `test_body_api.py`, `test_gallery_api.py`.
- **Chưa có:** route worker, xác thực worker, schema `ClaimVideoJobRequest`/`ClaimedVideoJobResponse`, hàm crud lấy job theo hàng đợi.
- **Seed:** không có dữ liệu `ai.*`. Mọi hiệp có `source='manual'`. Không có video `available`, nên test tự chèn `media.media_files` qua `db` (helper `make_video`). Tất cả bị rollback.
- **Phụ thuộc:** `set-rep-tempo` (đã merge).

## 2. Phạm vi

### 2.1. Endpoint HTTP (route cho worker, theo 06-ai-contracts §3.2)

| Method | Path | Mô tả | Quyền |
|---|---|---|---|
| POST | `/api/v1/ai/video-jobs/claim` | Body `ClaimVideoJobRequest` `{ "worker_id": "worker-01" }` (1–100 ký tự). Lấy job `queued` còn lượt thử, ưu tiên cao nhất rồi cũ nhất (`FOR UPDATE OF j SKIP LOCKED`), gọi `start_job`. Trả `200` + `ClaimedVideoJobResponse`, hoặc **`204` không body** khi hết job | Header `X-Worker-Token` = `AI_WORKER_TOKEN` |
| GET | `/api/v1/ai/video-jobs/{job_id}/source-video` | Byte của video gốc, `Content-Type` = `media_files.mime_type`. Chỉ khi job đang `processing` | `X-Worker-Token` |
| POST | `/api/v1/ai/video-jobs/{job_id}/result` | `multipart/form-data`: part `video` (MP4 kết quả) và part `result` (chuỗi JSON `VideoJobWorkerResult`, **không** có `result_video_media_id`). Lưu video qua `storage_service.put_object`, tạo dòng `media.media_files`, rồi gọi `record_result`. Trả `200` + `VideoJobResponse` | `X-Worker-Token` |
| POST | `/api/v1/ai/video-jobs/{job_id}/failure` | Body `VideoJobFailureRequest` `{ "error_message": "…" }`, gọi `record_failure`. Trả `200` + `VideoJobResponse` | `X-Worker-Token` |

`ClaimedVideoJobResponse` có đúng các key `job_id` (UUID), `set_id` (int), `exercise_id` (int), `exercise_slug` (str), `attempt_count` (int, giá trị **sau khi** `start_job`), `source_video_content_type` (str). Các key này theo 06 §3.2.

**Tiền tố route:** `/ai/video-jobs`, dòng "AI (API cầu nối)" của doc 05 §6.3 (06 §3.2). Không đụng `/ai/pose-analyses`, `/ai/equipment-scans`, `/media`, `/workout-sessions`.

### 2.2. Layout (doc 05 §6.2)

- **Tạo mới:**
  - `app/api/v1/endpoints/video_job_worker.py`: `router = APIRouter(prefix="/ai/video-jobs", tags=["AI"], dependencies=[Depends(verify_worker_token)])`. Endpoint mỏng.
  - `app/services/video_job_worker_service.py`: `claim_next_job`, `get_source_video`, `submit_result`, `submit_failure`; hằng số `MAX_RESULT_VIDEO_BYTES = 200 * 1024 * 1024`.
  - Test: `tests/integration/test_video_job_worker_api.py`, `tests/unit/test_video_job_worker_units.py`.
- **Sửa file core (`allow_core_changes: yes`, chỉ đúng phần sau):**
  - `app/core/config.py`: thêm `AI_WORKER_TOKEN: str = ""` vào nhóm `# --- AI Services ---`. Trong `_check_production_safety`, khi `APP_ENV != "development"` mà `len(AI_WORKER_TOKEN) < 32` (gồm cả chuỗi rỗng) thì `raise ValueError("AI_WORKER_TOKEN phải là chuỗi ngẫu nhiên ≥ 32 ký tự ngoài môi trường development")`.
  - `app/core/dependencies.py`: thêm `async def verify_worker_token(x_worker_token: str | None = Header(None, alias="X-Worker-Token")) -> None` (mục 6, ý 2). Không sửa `get_current_user`, `require_permission`.
- **Sửa file khác:**
  - `backend/.env.example`: thêm `AI_WORKER_TOKEN=` vào nhóm `# --- AI Services ---`, kèm comment "≥ 32 ký tự ngẫu nhiên, trùng giá trị ở ai-services; KHÔNG commit giá trị thật" (doc 05 §7.3, §9.4).
  - `app/api/v1/router.py`: thêm `video_job_worker` vào dòng import và **đúng một dòng** `api_v1_router.include_router(video_job_worker.router)`, đặt **trước** `video_jobs` (thứ tự chữ cái, vì `_` < `s`; doc 05 §9.4).
  - `app/schemas/video_job.py`: **chỉ thêm**
    - `ClaimVideoJobRequest` (`worker_id: str`, `min_length=1`, `max_length=100`);
    - `ClaimedVideoJobResponse`;
    - `VideoJobWorkerResult`: lớp cha chứa các field và `_rep_no_continuous` hiện có của `VideoJobResultRequest`, **trừ** `result_video_media_id`. `VideoJobResultRequest(VideoJobWorkerResult)` chỉ khai báo thêm `result_video_media_id`. Hành vi của `VideoJobResultRequest` không đổi: SRT-19 vẫn phải pass.
  - `app/crud/video_job.py`: **chỉ thêm**
    - `claim_next_job_id(db) -> uuid.UUID | None`;
    - `get_claim_context(db, job_id)`;
    - `get_worker_job(db, job_id)`: cùng cột với `JOB_SELECT`, **không** lọc `user_id`, vẫn JOIN `ai.v_pose_analysis_details` nên bỏ qua buổi đã xoá mềm;
    - `get_source_media(db, media_id)`;
    - `insert_system_video(db, stored) -> uuid.UUID`.
    
    Được tách phần SELECT chung của `JOB_SELECT` thành hằng số gốc, miễn hàm cũ giữ nguyên chữ ký và hành vi.
  - `tests/unit/test_core_units.py`: chỉ thêm `AI_WORKER_TOKEN="x" * 32` vào lời gọi `Settings(APP_ENV="production", …)` hợp lệ đang có (dòng 25), để test cũ không gãy vì validator mới.

### 2.3. Bảng DB

- **Ghi:**
  - `ai.video_analysis_jobs`, `ai.pose_analyses`: **chỉ qua** `video_job_service.start_job`/`record_result`/`record_failure`.
  - `training.exercise_sets`, `training.set_rep_events`: chỉ gián tiếp qua `record_result` → `workout_ai_service`.
  - `media.media_files`: **một** dòng cho video kết quả, bằng `text()` trong `crud/video_job.py` (mục 6, ý 6).
- **Đọc** (chỉ đọc, bằng `text()`): `ai.video_analysis_jobs`, view `ai.v_pose_analysis_details`, `catalog.exercises` (`slug`), `media.media_files`.

**Dùng lại, không viết lại:** `start_job`, `record_result`, `record_failure`, `VideoJobResponse`, `VideoJobFailureRequest`, `RepEventInput`, `storage_service.put_object`/`read_object` (gọi qua thuộc tính module để `monkeypatch` được), `UnauthorizedError`, `NotFoundError`, `ConflictError`, `DataValidationError`, `ServiceUnavailableError`, `ErrorDetail`, `ERROR_RESPONSES`, `get_db`, `get_settings`, `JobStatus`.

## 3. Ngoài phạm vi

- Worker trong `ai-services` (vòng lặp claim, YOLOv8-Pose, render MP4, retry backoff; 06 §3.3). Mọi lời gọi tới `AI_SERVICE_URL`.
- Requeue job `failed`, dọn job kẹt ở `processing` do worker chết, job của buổi đã xoá mềm còn nằm `queued` (Q4; Q10 của set-rep-tempo).
- Push notification, `notified_at`. `ai.posture_issues`, `ai.bar_path_points` trong kết quả video (Q6 của set-rep-tempo).
- `Range`/`206`, stream theo khối cho video lớn (Q5). S3 thật trong test.
- `POST …/{id}/cancel`, `GET …/{id}`, mã `video_job_not_found` (Q2).
- Phát video kết quả cho người dùng qua `/media` (module `be-media-delivery`, Q8).
- `docker-compose.yml`, `ai-services/.env.example` (Q7).
- Test chen lấn thật giữa 2 kết nối DB cho `SKIP LOCKED`. Fixture dùng **một** kết nối (`tests/conftest.py`), nên chỉ kiểm qua câu SQL và thứ tự lấy job.
- **Không sửa:**
  - `tests/conftest.py`, seed, schema/view DB;
  - `start_job`, `record_result`, `record_failure`, `create_job`, `list_jobs`, `endpoints/video_jobs.py`;
  - `workout_ai_service.py`, `workout_service.py`, `storage_service.py`, `exceptions.py`, `main.py`, `schemas/base.py`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/architecture/06-ai-contracts.md`: **toàn bộ**, đặc biệt §3.1 (token, `hmac.compare_digest`, không log token), §3.2 (route, body, response claim, mã lỗi), §3.3, §4 (test route worker gửi `X-Worker-Token` đặt trong fixture).
- "Mô tả dự án": mục 6 và mục 5 Option 1B (bước 2, 4).
- `docs/features/set-rep-tempo.md`: §2.2, §5 (quy ước persona/media/REPS3/KEYS-VJ), §6 ý 8–11.
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §3, §4 (bảng status, `204` không body), §8, §10 (`unauthorized`, `not_found`, `conflict`, `validation_error`, `service_unavailable`; §10.1 `token_invalid`).
- `docs/architecture/05-tooling-workflow.md`: §2.1, §2.2–§2.4, §4, §6.1–§6.3, §7.2, §7.3, §7.5 (không log token), §9.4, §10.
- `docs/architecture/04-auth-strategy.md`: §6.4 (mẫu từ chối khởi động khi secret yếu), §8.3.
- `docs/database/design-overview.md`: §5 ("Hàng đợi job video": partial index `(priority DESC, queued_at) WHERE status='queued'`, `FOR UPDATE SKIP LOCKED`), §8 dòng 1B.
- `docs/database/data-dictionary.md`: `ai.video_analysis_jobs`, `ai.pose_analyses`, `media.media_files` (`uploaded_by_user_id` NULL nếu do hệ thống sinh), `docs/database/normalization.md` mục 5 bảng phụ thuộc.
- SQL: `schemas/07_ai.sql` (`ck_video_analysis_jobs_*`, `ix_video_analysis_jobs_queue`), `schemas/03_media.sql` (`ck_media_files_available`, `uq_media_files_object`), `views/05_ai.sql` (`v_pose_analysis_details`).
- `docs/database/test-dataset.md` §2. Seed `03_exercises.sql`, `93_test_training.sql`, `95_test_media_reports.sql`.
- `docs/guides/coding-standards.md`: toàn bộ (hàm ≤ 40 dòng, file ≤ 300 dòng, ≤ 4 tham số).
- Code: các file ở mục 1 "Đã có", `app/services/gallery_service.py` (đọc upload có giới hạn, 503 kho), `app/api/v1/endpoints/reports.py` (trả byte), `tests/integration/test_video_jobs_api.py`, `tests/unit/test_core_units.py`, `ai-services/README.md`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Fixture chuẩn:** `client`, `db` (transaction rollback), `auth_headers(persona)` của `tests/conftest.py`. Fixture riêng đặt trong file test của module.
- **Helper:** được `from tests.integration.test_video_jobs_api import squat_sets, persona_user_id, make_video, make_deleted_video, post_job, assert_error, set_snapshot, rep_event_count, squat_exercise, KEYS_VJ`. Chỉ import **đích danh** helper. KHÔNG import hàm `test_*` hay `import *`, để pytest không thu thập lại test của file đó.
- **`WT`, `WH`:** fixture `worker_token` chạy `monkeypatch.setattr(get_settings(), "AI_WORKER_TOKEN", WT)` với `WT = "wt-test-" + "a" * 40`. `WH = {"X-Worker-Token": WT}`. Không dùng giá trị thật (06 §4).
- **`local_storage`:** `monkeypatch` `get_settings().STORAGE_BACKEND = "local"`, `LOCAL_STORAGE_DIR = str(tmp_path)` (tiền lệ `test_body_api.py`). File nằm ở `tmp_path / <bucket> / <object_key>`.
- **`queue_clear`:** qua `db` chạy `UPDATE ai.video_analysis_jobs SET status = 'cancelled' WHERE status = 'queued'`, rồi `db.commit()` (chỉ release savepoint, cuối test vẫn rollback). Mọi test gọi `claim` đều dùng fixture này, để job `queued` có sẵn trên DB dùng chung không chen vào.
- **Hiệp, media** theo set-rep-tempo §5: `S1`, `S2` (`squat_sets`), `SESS(Sx)`, `SQUAT_ID`, `V_DEMO = make_video(db, <demo id>)` (bucket `smart-workout-media`, key `tests/srt/<uuid4>.mp4`, `video/mp4`). `JOB(Sx)` = body của `post_job(client, auth_headers("demo"), Sx, V_DEMO)` (`202`).
- **Claim:** `CLAIM(w="worker-01")` = `client.post(".../claim", json={"worker_id": w}, headers=WH)`. "Job đang processing" = tạo `JOB(Sx)` trong `queue_clear` rồi `CLAIM()`.
- **Video kết quả:** `MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 1000`.
- **Kết quả:** `REPS3` như set-rep-tempo §5. `RESJ(reps)` = `json.dumps({"model_name": "yolov8_pose", "model_version": "8.2.1", "overall_score": 85, "correct_form_pct": 90, "feedback_summary": "Tempo đều, hạ chậm 3 giây", "rep_events": reps})`.
- **Gửi kết quả:** `POST_RESULT(job, video=MP4, result=RESJ(REPS3))` = `client.post(f".../{job}/result", files={"video": ("result.mp4", video, "video/mp4")}, data={"result": result}, headers=WH)`.
- **`KEYS-CLAIM`** = `{job_id, set_id, exercise_id, exercise_slug, attempt_count, source_video_content_type}`.
- **`RKEY(job)`** = `f"ai/video-jobs/{job}/result.mp4"`.
- **Body lỗi:** có đúng một key `error`, gồm `code`, `message`, `details` (list), `request_id`. Dùng `assert_error`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| VWK-01 | `POST /api/v1/ai/video-jobs/claim` (thứ tự hàng đợi, hết job) | `worker_token`, `queue_clear`. Tạo `A = JOB(S1)`, `B = JOB(S2)`, `C = JOB(S1)`. Qua `db`: `A` `priority=5, queued_at=now()-interval '10 minutes'`; `B` `priority=5, queued_at=now()-interval '20 minutes'`; `C` `priority=8, queued_at=now()-interval '1 minute'`. Gọi `CLAIM()` 4 lần | Lần 1–3: `200`, body đúng `KEYS-CLAIM`, `job_id` lần lượt là `C`, `B`, `A`. Với `C`: `set_id == S1` (số nguyên JSON), `exercise_id == SQUAT_ID`, `exercise_slug == "barbell-back-squat"`, `attempt_count == 1`, `source_video_content_type == "video/mp4"`, `job_id` là chuỗi UUID. Lần 4: `204`, `res.content == b""`. Qua `db`: cả 3 job có `status = 'processing'`, `worker_id = 'worker-01'`, `attempt_count = 1`, `started_at IS NOT NULL` |
| VWK-02 | `POST …/claim` (bỏ qua job không nhận được) | `worker_token`, `queue_clear`. `D = JOB(S1)`, qua `db` đặt `attempt_count = max_attempts`. `E = JOB(S2)`, qua `db` xoá mềm `SESS(S2)`. Gọi `CLAIM()` | `204`, không body. Qua `db`: `D` vẫn `queued`, `attempt_count = 3`, `worker_id IS NULL`. `E` vẫn `queued`, `attempt_count = 0`, `started_at IS NULL` |
| VWK-03 | `POST …/claim` (validation) | `worker_token`, `queue_clear`, `J = JOB(S1)`. Body lần lượt: `{}`; `{"worker_id": ""}`; `{"worker_id": "w" * 101}`; `{"worker_id": 123}` | Mọi ca `422`, `error.code = "validation_error"`, `details[].field` chứa `worker_id`. Không ca nào `500`. Qua `db`: `J` vẫn `queued`, `attempt_count = 0`, `worker_id IS NULL` |
| VWK-04 | 4 route worker (xác thực, `401`) | `worker_token`, `local_storage`, `queue_clear`, `J = JOB(S1)`. Gọi `claim`, `GET …/{J}/source-video`, `POST_RESULT(J)` (header thay đổi theo ca), `POST …/{J}/failure` `{"error_message": "x"}` với: (a) không có header `X-Worker-Token`; (b) `X-Worker-Token: sai-token-` + `"a" * 40`; (c) chỉ `auth_headers("demo")` (JWT user hợp lệ); (d) `monkeypatch` `AI_WORKER_TOKEN = ""`, gửi `X-Worker-Token: ""`, rồi gửi lại `WH` cũ | Mọi ca `401`, `error.code = "unauthorized"`, `details == []`. Body không chứa `WT`. Qua `db`: `J` vẫn `queued`, `attempt_count = 0`, `error_message IS NULL`, `result_video_media_id IS NULL`. Không có dòng `media.media_files` nào có `object_key = RKEY(J)`. Không có file `RKEY(J)` trong `tmp_path` |
| VWK-05 | Tách biệt xác thực worker và user | `worker_token`, `queue_clear`, `J = JOB(S1)`. (a) `GET /api/v1/ai/video-jobs` và `POST /api/v1/ai/video-jobs` (body `J(S1, V_DEMO)`) chỉ với `WH`. (b) `GET /api/v1/ai/video-jobs` với `auth_headers("demo")` | (a) Cả hai `401`, `error.code = "token_invalid"` (route user không nhận worker token). Không có job mới. (b) `200`, tập `id` chứa `J.id`: route user không đổi |
| VWK-06 | `GET …/{job_id}/source-video` (thành công) | `worker_token`, `local_storage`, `queue_clear`. Ghi `CONTENT = b"\x00\x00\x00\x18ftypisom" + bytes(range(256))` vào `tmp_path/smart-workout-media/<object_key của V_DEMO>`. `J = JOB(S1)`, `CLAIM()` | `200`, `res.content == CONTENT`, header `content-type` bắt đầu bằng `video/mp4`. Qua `db`: `J` vẫn `processing` |
| VWK-07 | `GET …/source-video` (lỗi) | `worker_token`, `local_storage`, `queue_clear`. Spy bọc `storage_service.read_object`. (1) `uuid4()` ngẫu nhiên. (2) `J1 = JOB(S1)` còn `queued`. (3) `J2` processing, rồi `POST …/{J2}/failure`, rồi gọi `J2`. (4) `J3` processing, không ghi file. (5) `J4` processing, qua `db` đặt `deleted_at = now()` cho media nguồn. (6) `J5` processing, qua `db` xoá mềm `SESS` của hiệp. (7) path `…/abc/source-video`. (8) `J6` processing, có file, `monkeypatch` `storage_service.read_object` ném `OSError("disk-hong")` | (1), (4), (5), (6): `404`, `error.code = "not_found"`. (2), (3): `409`, `error.code = "conflict"`. (7) `422`, `validation_error`, `details[].field` chứa `job_id`. (8) `503`, `error.code = "service_unavailable"`, `details == [{"field": "storage", "message": <chuỗi>, "code": "down"}]`, body không chứa `disk-hong`. Spy ghi nhận 0 lời gọi `read_object` ở (1), (2), (3), (5), (6), (7) |
| VWK-08 | `POST …/{job_id}/result` (thành công) | `worker_token`, `local_storage`, `queue_clear`. `J = JOB(S1)`, `CLAIM()`. `POST_RESULT(J, result=…)`, trong đó JSON là `RESJ(REPS3)` có thêm key `"result_video_media_id": str(V_DEMO)` (bị bỏ qua). Sau đó demo `GET /api/v1/ai/video-jobs` | `200`, body đúng `KEYS_VJ`: `id == J.id`, `status == "completed"`, `model_version == "8.2.1"`, `overall_score == 85.0`, `correct_form_pct == 90.0`, `detected_rep_count == 3`, `result_video_media_id = R` khác null và `!= V_DEMO`, `finished_at` và `analyzed_at` khác null, kết thúc bằng `Z`. **Qua `db`**, media `R`: `uploaded_by_user_id IS NULL`, `status = 'available'`, `mime_type = 'video/mp4'`, `deleted_at IS NULL`, `size_bytes = len(MP4)`, `checksum_sha256 = sha256(MP4).hexdigest()`, `bucket = get_settings().AWS_S3_BUCKET`, `object_key = RKEY(J)`. File `tmp_path/<bucket>/RKEY(J)` có nội dung đúng bằng `MP4`. `exercise_sets` `S1`: `reps = 3`, `source = 'ai_video'`. `set_rep_events` của `S1`: 3 dòng. GET của demo: phần tử `J` bằng đúng body `200` ở trên |
| VWK-09 | `POST …/result` (job còn `queued`, rep rỗng) | `worker_token`, `local_storage`, `queue_clear`. `J = JOB(S1)` (không claim). Lấy `before = set_snapshot(S1)`. `POST_RESULT(J, result=RESJ([]))` | `200`, `status == "completed"`, `detected_rep_count == 0`. Qua `db`: `J` có `started_at = finished_at`, `attempt_count = 0`. `set_snapshot(S1) == before`, `rep_event_count(S1) == 0` |
| VWK-10 | `POST …/result` (validation, `422`) | `worker_token`, `local_storage`, `queue_clear`, `J` processing. Spy bọc `storage_service.put_object`. Lần lượt: (1) không gửi part `video`; (2) không gửi part `result`; (3) `result = "khong-phai-json"`; (4) `RESJ(REPS3)` với `overall_score = 101`; (5) rep với `rep_no` [1, 3]; (6) `video = b""`; (7) `video = b"day-khong-phai-mp4" * 10`; (8) `monkeypatch` `video_job_worker_service.MAX_RESULT_VIDEO_BYTES = 100`, gửi `MP4` | Mọi ca `422`, `error.code = "validation_error"`. `details[0].field` lần lượt: `video`; `result`; `result`; `result.overall_score`; bắt đầu bằng `result.rep_events`; `video`; `video`; `video`. Không ca nào `500`. Spy `put_object`: 0 lời gọi. Qua `db`: `J` vẫn `processing`, `result_video_media_id IS NULL`; không có `media_files` nào có `object_key = RKEY(J)`; `exercise_sets` `S1` không đổi |
| VWK-11 | `POST …/result` (`404`/`409`, không ghi kho) | `worker_token`, `local_storage`, `queue_clear`. Spy bọc `storage_service.put_object`. (1) `POST_RESULT(uuid4())`. (2) `POST_RESULT(uuid4(), video=b"khong-phai-mp4")`. (3) `J1` processing, `POST_RESULT(J1)` thành công, rồi gọi lại lần 2. (4) `J2` processing, `POST …/failure`, rồi `POST_RESULT(J2)`. (5) `J3` processing, qua `db` xoá mềm `SESS` của hiệp, rồi `POST_RESULT(J3)` | (1), (2), (5): `404`, `error.code = "not_found"`. (3) lần 2 và (4): `409`, `error.code = "conflict"`. Spy `put_object` chỉ ghi nhận **đúng 1** lời gọi, là lần đầu của (3). Qua `db`: `J2` vẫn `failed`; `J3` vẫn `processing`; không có `media_files` có `object_key` bằng `RKEY(J2)` hay `RKEY(J3)` |
| VWK-12 | `POST …/result` (kho lưu trữ lỗi) | `worker_token`, `queue_clear`, `J` processing. `monkeypatch` `storage_service.put_object` ném `OSError("s3-hong")`. `POST_RESULT(J)` | `503`, `error.code = "service_unavailable"`, `details == [{"field": "storage", "message": <chuỗi>, "code": "down"}]`, body không chứa `s3-hong`. Qua `db`: `J` vẫn `processing`, `result_video_media_id IS NULL`; không có `media_files` có `object_key = RKEY(J)`; `rep_event_count(S1) == 0` |
| VWK-13 | `POST …/{job_id}/failure` (thành công) | `worker_token`, `queue_clear`. (a) `J1` processing: body `{"error_message": "Không giải mã được video H.265"}`. (b) `J2 = JOB(S2)` còn `queued`: body `{"error_message": "x"}` | Cả hai `200`, body đúng `KEYS_VJ`, `status == "failed"`, `finished_at` khác null, **không** có key `error_message`, `worker_id`. Qua `db`: `J1.error_message` đúng như gửi, `finished_at >= started_at`. `J2` có `started_at = finished_at`. `set_snapshot` của `S1`, `S2` không đổi; `pose_analyses` của 2 job có `analyzed_at IS NULL` |
| VWK-14 | `POST …/failure` (lỗi) | `worker_token`, `queue_clear`. (1) `uuid4()`. (2) Gọi lại `failure` cho job đã `failed`. (3) Job đã `completed` (qua `POST_RESULT` với `local_storage`). (4) Job processing, qua `db` xoá mềm `SESS` của hiệp. (5) Body `{}`, `{"error_message": ""}`, `{"error_message": "e" * 2001}` cho job processing. (6) Path `…/abc/failure` | (1), (4): `404`, `error.code = "not_found"`. (2), (3): `409`, `error.code = "conflict"`; job ở (3) vẫn `completed`. (5) Mọi ca `422`, `validation_error`, `details[].field` chứa `error_message`; job vẫn `processing`. (6) `422`, `details[].field` chứa `job_id` |
| VWK-15 | `Settings` (unit, không DB) | `monkeypatch.delenv("AI_WORKER_TOKEN", raising=False)`. Base `P = dict(APP_ENV="production", JWT_SECRET_KEY="x" * 40, CORS_ORIGINS=["http://app.local"], _env_file=None)`. (a) `Settings(**P)`. (b) `Settings(**P, AI_WORKER_TOKEN="")`. (c) `Settings(**P, AI_WORKER_TOKEN="k" * 31)`. (d) `Settings(**P, AI_WORKER_TOKEN="k" * 32)`. (e) `Settings(_env_file=None)` (development) | (a), (b), (c): `pytest.raises(ValueError)` (pydantic `ValidationError`), thông điệp chứa `AI_WORKER_TOKEN`. (d) thành công, `AI_WORKER_TOKEN == "k" * 32`. (e) thành công, `AI_WORKER_TOKEN == ""`. Test cũ trong `tests/unit/test_core_units.py` vẫn pass |
| VWK-16 | Bảo mật token | `worker_token`, `queue_clear`, `caplog.set_level(logging.DEBUG)`. `monkeypatch` `hmac.compare_digest` bằng wrapper đếm số lần gọi (vẫn gọi hàm gốc). Gọi `CLAIM()` với `WH`, rồi với `X-Worker-Token: sai-` + `"b" * 40` | Lần 1 `204`, lần 2 `401` `unauthorized`. Wrapper ghi nhận ≥ 2 lời gọi, mỗi lời gọi có 2 tham số kiểu `bytes`. `WT` và chuỗi token sai **không** xuất hiện trong `caplog.text` |
| VWK-17 | OpenAPI | Lấy `app.openapi()` | Có `paths["/api/v1/ai/video-jobs/claim"]["post"]`, `…/{job_id}/source-video` `get`, `…/{job_id}/result` `post`, `…/{job_id}/failure` `post`. Cả 4 có `tags == ["AI"]`, `summary` ≤ 80 ký tự, `description` chứa `X-Worker-Token`, `responses` có key `"401"`. `claim` có `"200"` (tham chiếu `ClaimedVideoJobResponse`), `"204"`, `"422"`. `result` có `requestBody.content["multipart/form-data"]`, schema có property `video` và `result`, `responses` có `"404"`, `"409"`, `"422"`, `"503"`. `source-video` có `"404"`, `"409"`, `"503"`. `failure` có `"404"`, `"409"`, `"422"`. Path `"/api/v1/ai/video-jobs"` (route user) vẫn còn đủ `get` và `post` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Route và hợp đồng.** Đúng 4 route, đúng path, body, response và mã lỗi của 06-ai-contracts §3.2. Hợp đồng này đã chốt ngày 27/11/2026 và trả lời Q1 của set-rep-tempo. Đặt trong file endpoint mới `video_job_worker.py`, cùng prefix `/ai/video-jobs` và tag `AI`, vì nhóm route này có cơ chế xác thực khác hẳn route user (`video_jobs.py`). Path tĩnh `/claim` chỉ có method POST, nên không đụng route `GET ""`/`POST ""` đang có.
2. **Xác thực worker** (06 §3.1). `verify_worker_token` nằm trong `app/core/dependencies.py`, cạnh các dependency xác thực khác (doc 04 §8.3). Hàm này:
   - đọc `get_settings().AI_WORKER_TOKEN` **lúc chạy request**, không đọc ở mức module, để test `monkeypatch` được;
   - trả `UnauthorizedError("unauthorized", "Worker token không hợp lệ")` khi token cấu hình rỗng, khi thiếu header, hoặc khi `hmac.compare_digest(header.encode("utf-8"), token.encode("utf-8"))` sai. Phải gọi qua `hmac.compare_digest` (module attribute) để VWK-16 kiểm được. So sánh bằng bytes để header chứa ký tự không phải ASCII không gây `TypeError` → 500;
   - không log token. Không dùng JWT user, worker không có `user_id`.
   - Mã `unauthorized` (401) đã đăng ký ở `Claude_api_respone.md` §10 và đúng với 06 §3.1. Route user vẫn trả `token_invalid` (VWK-05).
   - **Không có ca "thiếu permission → 403"**: 06 §3.1 quy định worker không dùng RBAC (không có user, không có permission trong `01_rbac.sql`). Doc 05 §10 yêu cầu test 403 cho endpoint "có quyền" của user; ở đây nghĩa tương đương là "đúng client nhưng sai bí mật", và VWK-04/05 đã phủ ca đó.
3. **Cấu hình** (06 §3.1, doc 04 §6.4, doc 05 §7.3). `AI_WORKER_TOKEN: str = ""`. Ngoài `development`, token dưới 32 ký tự (kể cả rỗng) thì `Settings` raise `ValueError`, giống `JWT_SECRET_KEY`. Trong `development`, token rỗng vẫn khởi động được, nhưng mọi request worker bị `401`. Thêm biến vào `backend/.env.example`.
4. **Claim.**
   - `crud.claim_next_job_id`: `SELECT j.id FROM ai.video_analysis_jobs j WHERE j.status = 'queued' AND j.attempt_count < j.max_attempts AND EXISTS (SELECT 1 FROM ai.v_pose_analysis_details d WHERE d.pose_analysis_id = j.pose_analysis_id) ORDER BY j.priority DESC, j.queued_at, j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED`. Câu này dùng được index `ix_video_analysis_jobs_queue` (design-overview §5). `j.id` là khoá phụ để thứ tự tất định.
   - Có id thì gọi `video_job_service.start_job(db, id, worker_id)` (khoá lại cùng transaction, commit), rồi đọc `get_claim_context`: view `ai.v_pose_analysis_details` + `catalog.exercises.slug` + `media.media_files.mime_type` của video nguồn. Không có id thì endpoint trả `Response(status_code=204)`.
   - Job đã hết lượt thử, hoặc thuộc buổi đã xoá mềm, bị bỏ qua (VWK-02). Lấy job kiểu này sẽ chỉ gây `409` ở `start_job` hoặc sinh kết quả cho dữ liệu đã xoá. Dọn các job này: Q4.
   - `worker_id` được Pydantic kiểm (1–100 ký tự, khớp `varchar(100)`). `start_job` vẫn tự kiểm lại.
5. **`204` cho claim khi hết job.** Căn cứ: 06 §3.2 đã chốt, và `204` có trong bảng status của `Claude_api_respone.md` §4 (không body). Đây không phải lỗi nên không cần `error.code`. Muốn ghi chính thức vào §11 thì xem Q1.
6. **Nhận kết quả** (`submit_result`). Thứ tự kiểm tra, mọi bước kiểm tra chạy **trước** lần ghi kho đầu tiên:
   1. Multipart thiếu part → FastAPI trả `422` (field `video`/`result`). Bước này chạy sau `verify_worker_token`, vì dependency chạy trước validate body.
   2. `crud.get_worker_job(db, job_id)` trả None (không tồn tại, hoặc buổi đã xoá mềm) → `NotFoundError()` (`not_found`, theo 06 §3.2).
   3. `status ∉ {queued, processing}` → `ConflictError()` (`conflict`). Khớp `_lock_pending_job` của `record_result`, nên job `queued` vẫn nhận kết quả được (VWK-09, đúng set-rep-tempo SRT-17).
   4. `VideoJobWorkerResult.model_validate_json(result)`. Lỗi → `DataValidationError`, mỗi lỗi một `ErrorDetail` có `field = "result"` nếu `loc` rỗng (JSON hỏng), ngược lại `field = "result." + ".".join(loc)`, `code` = `type` của Pydantic. Key thừa như `result_video_media_id` bị bỏ qua (06 §3.2: JSON không có field này).
   5. Đọc tối đa `MAX_RESULT_VIDEO_BYTES + 1` byte. Rỗng, vượt giới hạn, hoặc `data[4:8] != b"ftyp"` (không phải MP4) → `DataValidationError` field `video`. Không tin `content-type` của client (tiền lệ `gallery_service`). Hằng số 200 MiB đặt trong service (Q6).
   6. `storage_service.put_object(RKEY(job_id), data, "video/mp4")`. Exception → `ServiceUnavailableError(<message cố định>, [ErrorDetail(field="storage", message=<cố định>, code="down")])`, log chi tiết ở server (tiền lệ `gallery_service._store_original`). Key tất định `ai/video-jobs/<job_id>/result.mp4`: một job chỉ `completed` một lần, nên không đụng `uq_media_files_object`. Nếu bước sau lỗi thì lần thử lại ghi đè cùng key.
   7. `crud.insert_system_video`: INSERT `media.media_files` bằng `text()` … `RETURNING id`, với `uploaded_by_user_id` NULL (COMMENT cột; normalization.md mục 5: "video kết quả … NULL"), `storage_provider`/`bucket`/`object_key`/`size_bytes`/`checksum_sha256` lấy từ `StoredObject`, `mime_type 'video/mp4'`, `status 'available'` (thoả `ck_media_files_available`). Chỉ flush, không commit.
   8. `record_result(db, job_id, VideoJobResultRequest(**worker_result.model_dump(), result_video_media_id=<id mới>))`. Hàm này commit **một lần** cho media, job, phân tích và hiệp.
   9. Trả `VideoJobResponse` đọc lại bằng `get_worker_job`.
   - Ghi chéo bảng `media.media_files`: 06 §3.2 bắt buộc "tạo `media_files`", nhưng module Gallery chưa có service công khai cho file hệ thống. Vì vậy ghi bằng `text()` trong `crud/video_job.py`, không import crud/model của Gallery (theo tinh thần doc 05 §6.3; Q3).
7. **Video nguồn** (`get_source_video`): 404 nếu job không thấy (như ý 6.2), 409 nếu `status != processing` (06 §3.2: "Chỉ khi job đang `processing`"). Sau đó đọc media nguồn bằng `crud.get_source_media`: phải chưa xoá và `available`, sai thì `404 not_found`. Tiếp theo gọi `storage_service.read_object(bucket, object_key)`: `None` → `404 not_found`; exception → `503` như ý 6.6. Endpoint trả `Response(content=data, media_type=mime_type)` với `response_class=Response` (tiền lệ `reports.py`). Đọc cả file vào bộ nhớ (Q5).
8. **Báo lỗi** (`submit_failure`): 404/409 như ý 6, rồi `record_failure`, rồi đọc lại bằng `get_worker_job`. Response không có `error_message`, `worker_id` (set-rep-tempo §6 ý 11).
9. **Mã lỗi** chỉ dùng mã đã đăng ký ở §10: `unauthorized`, `not_found`, `conflict`, `validation_error`, `service_unavailable`, `internal_error`, `token_invalid` (chỉ ở route user, VWK-05). Không dùng `video_job_not_found` (Q2).
10. **Ranh giới tầng** (doc 05 §6.1). Endpoint mỏng, chỉ gọi service. Service giữ nghiệp vụ, mỗi hàm ≤ 40 dòng, file ≤ 300 dòng; gọi `storage_service.*` qua thuộc tính module. Crud chỉ truy vấn. `video_job_service.py` không bị sửa: module chỉ gọi `start_job`/`record_result`/`record_failure` (theo ghi chú trong `modules.json`).
11. **Swagger** (doc 05 §4): mọi route có `summary` ≤ 80 ký tự. `description` ghi rõ "Chỉ dành cho worker AI, header `X-Worker-Token`" kèm các mã lỗi. `responses` = `ERROR_RESPONSES` + `503` (route source-video, result) + `204` (claim). Endpoint `result` khai báo `video: UploadFile = File(...)` và `result: str = Form(...)`. `ClaimedVideoJobResponse` có `json_schema_extra` lấy ví dụ squat của 06 §3.2.
12. **Test.**
    - Không sửa `tests/conftest.py`. Fixture `worker_token`, `local_storage`, `queue_clear` đặt trong file test.
    - Dữ liệu tạo qua API hoặc `db`, rollback sau mỗi test. Không gọi S3 thật, không gọi ai-services.
    - Được sửa `tests/unit/test_core_units.py` đúng một chỗ (mục 2.2).
    - Toàn bộ test `test_video_jobs_api.py` và `test_video_job_schemas.py` (SRT-01..20) phải vẫn pass.
13. **Không thêm thư viện:** `python-multipart==0.0.9`, `boto3` đã có trong `requirements.txt`. Chỉ sửa core đúng 2 file `config.py` và `dependencies.py` như mục 2.2. Nếu thấy phải sửa thêm file core khác thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** `POST /ai/video-jobs/claim` trả `204` (không body) khi hết job, theo 06 §3.2. `Claude_api_respone.md` §4 hiện chỉ gắn `204` với DELETE. Có cần ghi ngoại lệ này vào §11 cho đủ thủ tục không?
- **Q2.** Câu hỏi mở: cần đăng ký mã `video_job_not_found` ở §10 (đề xuất status 404) để thay cho `not_found` ở các route worker (06 §3.2; Q2 của set-rep-tempo). Nếu đổi thì sửa VWK-07, 11, 14.
- **Q3.** Module đang ghi chéo `media.media_files` bằng `text()` cho video kết quả. Nhóm có muốn module Gallery cung cấp hàm service công khai (ví dụ `media_service.register_system_file`) để thay không?
- **Q4.** Hai loại job đang bị bỏ lại: job `queued` của buổi đã xoá mềm, và job hết lượt thử vẫn nằm `queued`. Thêm nữa, job `processing` sẽ kẹt nếu worker chết hoặc nếu buổi bị xoá mềm sau khi claim (route worker trả 404). Module nào dọn các job này (requeue, `cancelled`, `failed` tự động), vòng nào? (Trùng Q10 của set-rep-tempo.)
- **Q5.** Route `source-video` đọc cả file vào bộ nhớ, không hỗ trợ `Range`/`206`. Có cần stream theo khối cho video dài không? Việc này phải thêm hàm stream vào `storage_service` và có thể phải ghi `206` vào `Claude_api_respone.md` §4/§11.
- **Q6.** Giới hạn video kết quả đang là hằng số 200 MiB (`MAX_RESULT_VIDEO_BYTES`). Có đưa vào `Settings` không? Có cần giới hạn tương tự cho video gốc lúc upload (Q4 của set-rep-tempo) không?
- **Q7.** `docker-compose.yml` và `ai-services/.env.example` cần truyền cùng `AI_WORKER_TOKEN` cho `backend` và `ai-services`. Module nào cập nhật (Core owner hay module worker phía `ai-services`)?
- **Q8.** Video kết quả có `uploaded_by_user_id` NULL, nên `GET /api/v1/media/{id}` (be-media-delivery) đang trả 404 cho chủ job. Chốt phương án (b) ở Q2 của `be-media-delivery` (xét sở hữu qua `ai.v_pose_analysis_details`) để `fe-video-analysis` phát được video không?
- **Q9.** Response `401` của route worker dùng `UnauthorizedError`, nên có header `WWW-Authenticate: Bearer`, dù worker không dùng Bearer. Có cần đổi sang scheme riêng (ví dụ không gửi header này) không? Đổi thì phải thêm lớp lỗi trong `exceptions.py`.

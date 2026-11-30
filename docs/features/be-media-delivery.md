---
module: be-media-delivery
branch: feat/add-media-delivery-api
commit_scope: media
owner: phuc
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Phát media (Gallery & Media): metadata và URL tạm cho ảnh, GIF, video

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend **phát file media** cho **chức năng số 4, Progress Gallery – Nhật ký ảnh** trong "Mô tả dự án", và cho phần trình chiếu GIF/video của chức năng 1. DB chỉ lưu `(storage_provider, bucket, object_key)`, không lưu URL. Ứng dụng phải tự sinh URL hoặc presigned URL khi cần (design-overview §2). Module này trả lời câu hỏi Q3 còn mở trong spec `exercise-wiki` và `progress-gallery`: client lấy nội dung file bằng cách nào.

| Nhu cầu (nguồn) | Module này đáp ứng bằng |
|---|---|
| Mục 4, bước 4 "Mở lưới ảnh": hiện thumbnail đã in sẵn thông số | `GET /api/v1/media/{thumbnail_media_id}` → `url` |
| Mục 4, bước 5 "So sánh Before/After": hiện 2 ảnh đã đóng watermark | `GET /api/v1/media/{watermarked_media_id}` |
| Mục 4, "Công nghệ": Object Storage AWS S3 | Presigned GET URL của S3 khi `STORAGE_BACKEND=s3` |
| Mục 1, bước 3 "Tải trình chiếu video/GIF minh hoạ" | `GET /api/v1/media/{media_id}`, với `media_id` lấy từ `ExerciseDetailResponse.media[]` |
| Môi trường dev chưa có S3 (`STORAGE_BACKEND=local`) | Route nội dung `GET /api/v1/media/{media_id}/content` |

Hiện trạng code (đã kiểm tra):
- **Đã có:**
  - `app/models/media.py`: `MediaFile`, `ProgressPhoto`, `PhotoComparison`.
  - `app/services/storage_service.py`: `put_object`, `read_object`, `_s3_client`, `_local_path`. **Chưa có** hàm sinh presigned URL.
  - `app/services/permission_service.get_permissions`.
  - `app/core/exceptions.py`: `NotFoundError` (mã mặc định `not_found`), `PermissionDeniedError`, `ServiceUnavailableError`.
  - `app/schemas/base.py`: `ERROR_RESPONSES`, `ErrorDetail`, `ErrorResponse`.
  - Catalog (`/exercises`, `/equipment`) và Gallery (`/progress-photos`, `/photo-comparisons`) mới chỉ trả `*_media_id`, chưa trả URL.
  - Route trả file `GET /reports/{id}/image` (`reports.py`, `report_service.get_report_image`) là tiền lệ cho route nội dung.
- **Chưa có:** route `/media`, `app/schemas/media.py`, `app/services/media_service.py`, `app/crud/media.py`.
- **Phụ thuộc:** `core` (PR #2, #3), `exercise-wiki` (PR #18) và `progress-gallery` (PR #20) đều đã vào `main`.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| GET | `/api/v1/media/{media_id}` | Metadata của file kèm URL tạm để tải. Trả `200` + `MediaResponse` (resource trả thẳng) | Đăng nhập. Media cá nhân: chỉ chủ sở hữu. Media danh mục: `exercise:read` (media bài tập) hoặc `equipment:read` (ảnh thiết bị). Chi tiết ở mục 6, ý 3 |
| GET | `/api/v1/media/{media_id}/content` | Nội dung file, không bọc JSON, `Content-Type` = `mime_type`. Dùng được với cả `local` và `s3` | Như dòng trên |
| — | (service, không có route) `storage_service.presign_get_url(bucket, object_key, expires_in) -> str` | Sinh presigned GET URL của S3 (async) | — |

**Tiền tố route:** `/media`, theo dòng "Gallery & Media" ở doc 05 §6.3, đặt dưới `/api/v1`. Tag Swagger là `Gallery` (doc 05 §4 không có tag `Media`).

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/media.py`: `router = APIRouter(prefix="/media", tags=["Gallery"])`.
  - `app/schemas/media.py`: `MediaResponse`.
  - `app/services/media_service.py`.
  - `app/crud/media.py`.
  - Test: `tests/integration/test_media_api.py`, `tests/unit/test_media_storage.py`.
- Sửa:
  - `app/services/storage_service.py`: **chỉ thêm** hàm `presign_get_url`. Không sửa `put_object`, `read_object`, `_s3_client`, `_local_path`.
  - `api/v1/router.py`: thêm `media` vào dòng import và **đúng một dòng** `api_v1_router.include_router(media.router)`, đặt giữa `health` và `pose_analyses` theo thứ tự chữ cái (doc 05 §9.4).

**Bảng DB (chỉ đọc, module không ghi DB và không commit):**
- `media.media_files`, `media.progress_photos`.
- Đọc chéo, chỉ đọc, bằng `text()`: `catalog.exercise_media`, `catalog.exercises`, `catalog.equipment` (mục 6, ý 9).

**Dùng lại code có sẵn, không viết lại:**
- `app/core/dependencies.py`: `get_current_user`, `CurrentUser`.
- `app/core/database.py`: `get_db`.
- `app/services/permission_service.py`: `get_permissions`.
- `app/core/exceptions.py`: `NotFoundError`, `PermissionDeniedError`, `ServiceUnavailableError`.
- `app/schemas/base.py`: `ERROR_RESPONSES`, `ErrorResponse`, `ErrorDetail`.
- `app/services/storage_service.py`: `read_object`, `_s3_client`.
- `app/models/media.py`: `MediaFile`, `ProgressPhoto`.
- `app/models/enums.py`: `MediaStatus`.

## 3. Ngoài phạm vi

- **Mã 404 riêng `media_not_found`.** Vòng này dùng mã đã đăng ký `not_found` (mục 6, ý 2; Q1).
- **Media cá nhân do hệ thống sinh mà không thuộc ảnh tiến độ:** video kết quả và keypoint của `ai.*`, ảnh quét thiết bị, ảnh thẻ báo cáo `analytics.report_exports`. Những file này có `uploaded_by_user_id` NULL nên vòng này trả `404` (Q2). Ảnh báo cáo đã có route `/reports/{id}/image`.
- Upload media, gồm presigned PUT và luồng `pending_upload → available` (Q8 của progress-gallery); danh sách media (`GET /media`); xoá media.
- Kiểm duyệt `media:moderate`, xem file `quarantined`, job dọn dẹp storage (Q4).
- Adapter `firebase`. Mọi bản ghi hiện có đều là `s3`, và `storage_service` chỉ có S3/local.
- `Range`/`206`, redirect `3xx`, CDN, `ETag`/`Cache-Control` (Q5).
- Sửa response của module khác để nhúng `url` (Catalog, Gallery). Client gọi `/media/{id}` theo `media_id`.
- Gọi AWS thật trong test.
- **Không sửa:**
  - file core;
  - `tests/conftest.py`, seed, schema DB;
  - code của module khác;
  - các hàm đang có của `storage_service.py`.
  
  Ngoại lệ duy nhất là dòng import và một dòng `include_router` trong `router.py`. Fixture riêng của module đặt trong file test.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án": mục 4 Progress Gallery, mục 1 bước 3.
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §1, §2 (ID chuỗi, thời gian `Z`, field null), §3, §4 (GET one `200`), §8, §9, §10 (`not_found`, `validation_error`, `permission_denied`, `service_unavailable`, §10.1 `token_invalid`).
- `docs/architecture/05-tooling-workflow.md`: §2.2 (UUID), §2.6 (không phải chủ sở hữu → 404), §4 (tag `Gallery`, tên schema, `description` ghi quyền), §6.1–§6.3 (tầng, I/O chặn chạy trong thread, đọc chéo module), §9.4, §10.
- `docs/architecture/04-auth-strategy.md`: §2.2–§2.4 (ma trận quyền, cache `perm:{user_id}`, quy tắc sở hữu), §8.1.
- `docs/database/data-dictionary.md`: `media.media_files` (CHECK `ck_media_files_available`), `media.progress_photos`, `catalog.exercise_media`, `catalog.exercises`, `catalog.equipment`.
- `docs/database/design-overview.md`: §2 (không lưu URL, sinh presigned URL khi cần), §4 (xoá mềm), §8 (chức năng 1 và 4).
- Seed: `01_rbac.sql`, `90_test_users.sql` (hàm `test_seed.media`), `91_test_catalog.sql`, `95_test_media_reports.sql`; `docs/database/test-dataset.md` §2, §4.
- Spec `docs/features/progress-gallery.md` và `docs/features/exercise-wiki.md`: mục 6 (Q3, quy ước đọc chéo bằng `text()`).
- Code hiện có:
  - `app/services/storage_service.py`;
  - `app/services/report_service.py::get_report_image` và `app/api/v1/endpoints/reports.py` (route trả file);
  - `app/services/gallery_service.py` (`ServiceUnavailableError` + `ErrorDetail(field="storage", code="down")`, gọi `storage_service.*` qua thuộc tính module);
  - `app/crud/video_job.py` (đọc `media.media_files` bằng `text()`);
  - `tests/integration/test_body_api.py` (fixture `local_storage`);
  - `tests/integration/test_catalog_api.py` (EXW-19: thu hồi role và cache Redis `perm:…08`);
  - `tests/conftest.py`.
- `docs/guides/coding-standards.md`: §1 (≤ 4 tham số, hàm ≤ 40 dòng), §4, §6.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** theo test-dataset §2, UUID `5eed0000-0000-4000-8000-0000000000NN`: `admin` = …01, `editor` = …02, `demo` = …03, `power` = …04, `dung` = …05, `inprogress` = …07, `newbie` = …08.
- **Media seed:** đọc `id` qua `db` bằng `SELECT id FROM media.media_files WHERE object_key = '<key>'`. Tên gọi tắt:
  - `gif-row` = `catalog/exercises/dumbbell-row/demo.gif` (người tải lên là editor);
  - `thumb-row` = `catalog/exercises/dumbbell-row/thumbnail.jpg`;
  - `video-squat` = `catalog/exercises/barbell-back-squat/tutorial.mp4`;
  - `img-dumbbell` = `catalog/equipment/dumbbell.jpg`;
  - `demo-w00` = `users/demo/progress/w00-front.jpg` (người tải lên là demo);
  - `demo-w00-wm` = `users/demo/progress/w00-front.wm.jpg` và `demo-w00-thumb` = `users/demo/progress/w00-front.thumb.jpg`: file do hệ thống sinh, `uploaded_by_user_id` NULL, thuộc ảnh tiến độ của demo;
  - `demo-avatar` = `users/5eed0000-0000-4000-8000-000000000003/avatar.jpg`;
  - `demo-avatar-old` = `users/demo/avatar-old.jpg` (đã xoá mềm);
  - `demo-stale` = `users/demo/uploads/tmp-stale.jpg` (`pending_upload`);
  - `khoa-broken` = `users/khoa/uploads/broken.jpg` (`failed`, người tải lên là …07);
  - `dung-w00` = `users/dung/progress/w00-front.jpg`, `dung-w00-wm` = `users/dung/progress/w00-front.wm.jpg`;
  - `plateau-side` = `users/plateau/progress/side.jpg`;
  - `missing` = `00000000-0000-4000-8000-000000000000` (không tồn tại).
- **Fixture** (đặt trong file test, không sửa `conftest.py`):
  - Mọi test dùng `client`/`db` (transaction rollback).
  - `local_storage`: `monkeypatch` `get_settings().STORAGE_BACKEND = "local"` và `LOCAL_STORAGE_DIR = str(tmp_path)`, giống `test_body_api.py`. Mọi test HTTP dùng fixture này, trừ test ghi rõ `s3_fake`. File local nằm ở `tmp_path / "smart-workout-media" / <object_key>`.
  - `s3_fake`:
    - `monkeypatch` `STORAGE_BACKEND = "s3"` và `AWS_S3_BUCKET = "bucket-khac"`, để chứng minh bucket được lấy từ DB.
    - Thay `app.services.storage_service._s3_client` bằng hàm trả về một client giả. Phương thức `generate_presigned_url(ClientMethod, Params=None, ExpiresIn=3600, **kw)` của client giả ghi lại lời gọi và trả `"https://s3.test/" + Params["Key"] + "?X-Amz-Signature=fake"`.
    - Không gọi AWS.
  - `newbie_perm_cache`: xoá key Redis `permission_service.cache_key(…08)` trước và sau test, theo tiền lệ EXW-19.
- **Body lỗi** có đúng một key `error`, gồm `code`, `message`, `details` (list) và `request_id`.
- **KEYS-MEDIA:** tập key của `MediaResponse` phải đúng bằng `id, mime_type, size_bytes, width_px, height_px, duration_ms, url, url_expires_at, created_at`. Trong đó:
  - `id` là chuỗi UUID;
  - các field kích thước là số nguyên hoặc `null`;
  - thời điểm kết thúc bằng `Z`;
  - không có `bucket`, `object_key`, `storage_provider`, `checksum_sha256`, `uploaded_by_user_id`, `original_filename`, `status`, `deleted_at`.
- **URL-LOCAL** của media `X` là `"/api/v1/media/<X>/content"`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| MED-01 | `GET /api/v1/media/{media_id}` (GIF bài tập, local) | `auth_headers("demo")`, `local_storage`. Spy bọc `storage_service.read_object` (vẫn gọi hàm gốc). Gọi `gif-row` | `200`, body đúng KEYS-MEDIA. `id == gif-row`, `mime_type == "image/gif"`, `width_px == 480`, `height_px == 360`. `size_bytes` và `duration_ms` bằng cột tương ứng đọc qua `db`; `duration_ms` là số nguyên > 0. `created_at` bằng cột `created_at` sau khi parse. `url` == URL-LOCAL, `url_expires_at == null`. Spy `read_object` không được gọi lần nào (endpoint metadata không đọc storage) |
| MED-02 | `GET /api/v1/media/{media_id}` (media danh mục, mọi role) | `local_storage`. (a) `power` → `video-squat`. (b) `dung` → `thumb-row`. (c) `newbie` → `img-dumbbell`. (d) `editor` và `admin` → `gif-row` | Mọi ca `200`, đúng KEYS-MEDIA, `url` == URL-LOCAL. (a) `mime_type == "video/mp4"`, `width_px == 1280`, `height_px == 720`, `duration_ms` là số nguyên > 0. (b) `mime_type == "image/jpeg"`, `width_px == 400`, `height_px == 300`, `duration_ms == null`. (c) `mime_type == "image/jpeg"`, `width_px == 800`, `height_px == 600`. (d) `id == gif-row` |
| MED-03 | `GET /api/v1/media/{media_id}` (media của chính mình) | `local_storage`. `demo` gọi `demo-w00`, `demo-w00-wm`, `demo-w00-thumb`, `demo-avatar`. `dung` gọi `dung-w00-wm` | Mọi ca `200`, đúng KEYS-MEDIA, `url` == URL-LOCAL, `duration_ms == null`, `mime_type == "image/jpeg"`. Kích thước và `size_bytes` lần lượt: `demo-w00` 3024×4032, 2350000; `demo-w00-wm` 1512×2016, 980000; `demo-w00-thumb` 300×400, 42000; `demo-avatar` 512×512, 85000; `dung-w00-wm` 1512×2016, 900000 |
| MED-04 | `GET /api/v1/media/{media_id}` (không phải chủ sở hữu) | `local_storage`. Các cặp: `demo`→`dung-w00`; `demo`→`dung-w00-wm`; `demo`→`plateau-side`; `power`→`demo-w00-thumb`; `editor`→`demo-w00`; `dung`→`demo-avatar`; `demo`→`missing` | Mọi ca `404`, `error.code = "not_found"`, `details == []`. Cả 7 body có cùng `error.code` và cùng `error.message`, nên không lộ media có tồn tại hay không |
| MED-05 | `GET /api/v1/media/{media_id}` (file chưa sẵn sàng hoặc đã xoá, do chính chủ gọi) | `local_storage`. (a) `demo` → `demo-stale` (`pending_upload`). (b) `inprogress` → `khoa-broken` (`failed`). (c) `demo` → `demo-avatar-old` (`deleted_at` có giá trị). (d) Qua `db`: `UPDATE media.media_files SET status='quarantined' WHERE id = <demo-avatar>`, rồi `demo` gọi `demo-avatar`. (e) Qua `db`: cũng `UPDATE` như trên cho `gif-row`, rồi `power` gọi `gif-row` | Mọi ca `404`, `error.code = "not_found"`, `details == []`. `error.message` giống ca `missing` của MED-04 |
| MED-06 | `GET /api/v1/media/{media_id}` (danh mục không còn hiển thị) | `local_storage`. **(a)** Qua `db`, INSERT `media.media_files`: `uploaded_by_user_id` = …02, `storage_provider='s3'`, `bucket='smart-workout-media'`, `object_key='catalog/exercises/test-draft-exercise/demo.gif'`, `mime_type='image/gif'`, `size_bytes=1000`, `checksum_sha256` = sha256 hex của chuỗi key, `status='available'`. Rồi INSERT `catalog.exercise_media` `(exercise_id = id của slug test-draft-exercise, media_id = <mới>, 'gif', true, 1)`. `demo` và `editor` lần lượt gọi media mới. **(b)** Qua `db`: `UPDATE catalog.equipment SET deleted_at = now() WHERE code = 'dumbbell'`. `demo` và `editor` lần lượt gọi `img-dumbbell` | (a) demo: `404`, `error.code = "not_found"`. editor: `200`, vì editor là người tải lên. (b) demo: `404`, `error.code = "not_found"`. editor: `200` |
| MED-07 | 2 route (lỗi validation) | `auth_headers("demo")`, `local_storage`. Gọi lần lượt `GET /api/v1/media/abc`, `GET /api/v1/media/123`, `GET /api/v1/media/abc/content` | Mọi ca `422`, `error.code = "validation_error"`, `details[].field` chứa `media_id`. Không ca nào `500` |
| MED-08 | `GET /api/v1/media/{media_id}` (S3, presigned URL) | `s3_fake`, `auth_headers("demo")`. Ghi `t0` (UTC) trước request và `t1` sau request. (a) `gif-row`. (b) `demo-w00-wm` (client giả mới) | `200`, đúng KEYS-MEDIA. (a) `url == "https://s3.test/catalog/exercises/dumbbell-row/demo.gif?X-Amz-Signature=fake"`. Client giả ghi nhận **đúng 1** lời gọi, với `ClientMethod == "get_object"`, `Params == {"Bucket": "smart-workout-media", "Key": "catalog/exercises/dumbbell-row/demo.gif"}` (bucket lấy từ DB, không phải `bucket-khac`), `ExpiresIn == 900`. `url_expires_at` kết thúc bằng `Z` và nằm trong `[t0 + 899 s, t1 + 901 s]`. `width_px`, `height_px`, `mime_type` như MED-01. (b) `url == "https://s3.test/users/demo/progress/w00-front.wm.jpg?X-Amz-Signature=fake"`, `Params["Key"] == "users/demo/progress/w00-front.wm.jpg"`, `url_expires_at` khác null |
| MED-09 | `GET /api/v1/media/{media_id}` (S3: không ký khi bị từ chối, lỗi khi ký) | `s3_fake`, `auth_headers("demo")`. (a) Gọi `dung-w00`, `demo-stale`, `missing`. (b) Đổi client giả để `generate_presigned_url` ném `botocore.exceptions.NoCredentialsError()`, rồi gọi `gif-row` | (a) Cả 3 trả `404`, `error.code = "not_found"`. Client giả ghi nhận **0** lời gọi. (b) `503`, `error.code = "service_unavailable"`, `details == [{"field": "storage", "message": <chuỗi>, "code": "down"}]`. `error.message` và `details[0].message` không chứa `NoCredentialsError` hay `credentials` |
| MED-10 | `storage_service.presign_get_url` (unit, boto3 thật, không DB) | `monkeypatch` settings: `AWS_ACCESS_KEY_ID="test-access-key"`, `AWS_SECRET_ACCESS_KEY="test-secret-key"`, `AWS_S3_REGION="ap-southeast-1"`. Gọi `await presign_get_url("smart-workout-media", "catalog/exercises/dumbbell-row/demo.gif", 900)` | `inspect.iscoroutinefunction(presign_get_url)` là `True`. Kết quả là `str`, bắt đầu bằng `https://`, chứa `smart-workout-media`, `catalog/exercises/dumbbell-row/demo.gif` và `Signature`. Không có exception, không cần AWS thật |
| MED-11 | `GET /api/v1/media/{media_id}/content` (local) | `local_storage`. Ghi file vào `tmp_path/smart-workout-media/<object_key>`. (a) `gif-row` với nội dung `b"GIF89a" + bytes(range(64))`; `demo` gọi. (b) `demo-w00-wm` với JPEG 20×20 sinh bằng Pillow; `demo` gọi. (c) `img-dumbbell` với 100 byte bất kỳ; `newbie` gọi | Mọi ca `200`, `res.content` đúng bằng các byte đã ghi. Header `content-type` bắt đầu bằng `image/gif` ở (a) và `image/jpeg` ở (b), (c) |
| MED-12 | `GET /api/v1/media/{media_id}/content` (lỗi) | `local_storage`, `auth_headers("demo")`. Spy bọc `storage_service.read_object`. (a) `gif-row`, không có file trong `tmp_path`. (b) Ghi file cho `dung-w00` vào `tmp_path`, rồi gọi `dung-w00`. (c) Ghi file cho `demo-stale`, rồi gọi `demo-stale`. (d) Gọi `missing`. (e) `monkeypatch` `storage_service.read_object` để ném `OSError("disk-hong")`, rồi gọi `gif-row` | (a) `404`, `error.code = "not_found"`. (b), (c), (d): `404`, `error.code = "not_found"`, `error.message` giống nhau. Spy ghi nhận 0 lời gọi `read_object` cho (b), (c), (d), tức là phân quyền chạy trước khi đọc kho. (e) `503`, `error.code = "service_unavailable"`, `details == [{"field": "storage", "message": <chuỗi>, "code": "down"}]`, body không chứa `disk-hong` |
| MED-13 | 2 route, không đăng nhập | Không gửi header `Authorization`: `GET /api/v1/media/<gif-row>`, `GET /api/v1/media/<gif-row>/content`, `GET /api/v1/media/<demo-w00>` | Mọi ca `401`, `error.code = "token_invalid"`, có header `WWW-Authenticate: Bearer` |
| MED-14 | 2 route, thiếu permission | `auth_headers("newbie")`, `local_storage`, `newbie_perm_cache`. Ghi sẵn file cho `gif-row`. **(a)** Qua `db`: `DELETE FROM auth.user_roles WHERE user_id = '…08'`, rồi gọi `gif-row` (metadata), `gif-row/content`, `img-dumbbell`, `dung-w00`. **(b)** Ghi Redis `perm:…08` = `["exercise:read"]`, rồi gọi `gif-row`, `img-dumbbell`. **(c)** Ghi Redis = `["equipment:read"]`, rồi gọi `gif-row`, `img-dumbbell` | (a) `gif-row`, `gif-row/content`, `img-dumbbell`: `403`, `error.code = "permission_denied"`. `dung-w00`: `404`, `error.code = "not_found"`, không phải 403. (b) `gif-row` `200`; `img-dumbbell` `403`, `error.code = "permission_denied"`. (c) `img-dumbbell` `200`; `gif-row` `403`, `error.code = "permission_denied"`. Sau test, Redis không còn key `perm:…08` |
| MED-15 | OpenAPI của module | Lấy `app.openapi()` | Có `paths["/api/v1/media/{media_id}"]["get"]` và `paths["/api/v1/media/{media_id}/content"]["get"]`. Cả hai có `tags == ["Gallery"]`, `summary` ≤ 80 ký tự, và `responses` có đủ các key `"401"`, `"403"`, `"404"`, `"422"`, `"503"`. `description` của cả hai chứa `exercise:read` và `equipment:read`. `responses["200"]` của route metadata tham chiếu schema `MediaResponse` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Hai route và một hàm storage.** Căn cứ:
   - ghi chú của mục `be-media-delivery` trong `modules.json`: "presigned S3; storage local thì route nội dung";
   - design-overview §2: "Ứng dụng sinh URL/presigned URL khi cần";
   - doc 05 §6.3: `/media` thuộc "Gallery & Media";
   - `Claude_api_respone.md` §4: GET one trả `200`, resource trả thẳng.
   
   `/content` là sub-resource GET, theo tiền lệ `/reports/{id}/image`.
2. **Mã lỗi.** Chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10:
   - `not_found`;
   - `validation_error`;
   - `token_invalid` (§10.1, đúng với mã `get_current_user` hiện trả);
   - `permission_denied`;
   - `service_unavailable`.

   Mã riêng cho media chưa được đăng ký. CLAUDE.md §3.1 yêu cầu mã dạng `<resource>_not_found` phải đăng ký trước khi dùng, nên **vòng này tạm dùng `NotFoundError()` với mã chung `not_found`** (§10: "Mặc định cho tài nguyên không xác định"). Đây là quyết định của spec nên agent không phải dừng lại hỏi (Q1).
   - Mọi 404 phát sinh ở bước phân quyền (không tồn tại, đã xoá, chưa `available`, không thuộc user, danh mục không còn hiển thị) dùng **cùng một `message`** (doc 05 §2.6, doc 04 §2.4 ý 3).
   - 404 do file không còn trên kho chỉ xảy ra sau khi đã qua phân quyền, nên được phép dùng `message` khác (tiền lệ `report_service.get_report_image`).
3. **Quy tắc truy cập.** Dùng chung cho cả 2 route và áp dụng **theo đúng thứ tự** sau:
   1. Bản ghi phải tồn tại, có `deleted_at IS NULL` và `status = 'available'`. Nếu không → `404`.
   2. **Sở hữu.** Media thuộc user khi `uploaded_by_user_id = current.id`, **hoặc** media là `original_media_id`, `watermarked_media_id` hay `thumbnail_media_id` của một dòng `media.progress_photos` có `user_id = current.id`. Thuộc user thì cho phép, không cần kiểm permission.
      - Căn cứ: `video_job_service` lấy `uploaded_by_user_id` làm chủ sở hữu video; ảnh watermark và thumbnail có `uploaded_by_user_id` NULL (spec progress-gallery, ý 3).
      - Không xét `deleted_at` của ảnh tiến độ: xoá mềm ảnh không đổi chủ sở hữu, còn xoá file là việc của job dọn dẹp (design-overview §9).
   3. **Danh mục.** Media được `catalog.exercise_media` tham chiếu, với bài tập có `status = 'published' AND deleted_at IS NULL`, thì cần `exercise:read`. Media là `catalog.equipment.image_media_id` của thiết bị có `deleted_at IS NULL` thì cần `equipment:read`. Có ít nhất một quyền tương ứng thì cho phép; không có thì `403 permission_denied`.
      - Căn cứ: các endpoint Catalog trả các `media_id` này với đúng permission đó (spec exercise-wiki, ý 1).
      - Mọi role (`user`, `content_editor`, `admin`) đều có cả hai quyền (doc 04 §2.3), nên thực tế "mọi user đăng nhập xem được", đúng như `modules.json` mô tả.
      - Permission đọc qua `permission_service.get_permissions(db, current.id)` (có cache Redis).
   4. Không rơi vào các trường hợp trên → `404`, cùng body với ca không tồn tại.
   - `admin` không có ngoại lệ. Chức năng kiểm duyệt bằng `media:moderate` nằm ngoài phạm vi (Q4).
   - Hệ quả của quy tắc: media cá nhân do hệ thống sinh mà không thuộc ảnh tiến độ (`ai.*`, `analytics.report_exports`) trả `404` (Q2).
   - Không kiểm `storage_provider` (mọi bản ghi hiện là `s3`).
4. **Quyền ở route.** Route dùng `Depends(get_current_user)`, tức loại "đăng nhập" theo doc 04 §2.4 ý 2. Permission được kiểm trong service theo ý 3, vì `01_rbac.sql` không có quyền `media:read`, và tài nguyên này vừa là danh mục vừa là dữ liệu cá nhân (Q4).
   - `description` Swagger của cả 2 route ghi rõ: cần đăng nhập; media cá nhân chỉ chủ sở hữu (404); media danh mục cần `exercise:read` hoặc `equipment:read` (403).
   - `responses={**ERROR_RESPONSES, 503: {...}}`, theo mẫu `STORAGE_DOWN` của `gallery.py`.
5. **URL tạm trong `MediaResponse`.**
   - `STORAGE_BACKEND == "s3"`:
     - `url = await storage_service.presign_get_url(media.bucket, media.object_key, PRESIGNED_URL_TTL_SECONDS)`, với bucket và key **lấy từ bản ghi DB**;
     - `url_expires_at` = thời điểm UTC ngay trước khi ký + 900 giây.
   - `STORAGE_BACKEND == "local"`:
     - `url = f"/api/v1/media/{id}/content"`. Đây là đường dẫn tương đối, client tự ghép base URL. Không dựng URL tuyệt đối từ header `Host`, để tránh host-header injection;
     - `url_expires_at = null`;
     - client tải file kèm header Bearer (React Native hỗ trợ `source.headers`).
   - `PRESIGNED_URL_TTL_SECONDS = 900` là hằng số trong `media_service.py`, vì `core/config.py` là file core (Q3).
   - Chỉ ký **sau khi** đã qua phân quyền (MED-09a).
   - Lỗi bất kỳ khi ký → `ServiceUnavailableError(<message cố định>, [ErrorDetail(field="storage", message=<cố định>, code="down")])`. Ghi log chi tiết ở server; không đưa tên exception ra response (`Claude_api_respone.md` §3; tiền lệ `gallery_service._store_original`).
6. **`storage_service.presign_get_url(bucket: str, object_key: str, expires_in: int) -> str`.**
   - Hàm `async`, chạy `_s3_client().generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": object_key}, ExpiresIn=expires_in)` trong `run_in_threadpool` (doc 05 §6.1).
   - Phải gọi `_s3_client()` qua biến toàn cục của module, để test `monkeypatch` được.
   - Không đổi cấu hình client, không thêm tham số khác vào `Params`. Việc ký chạy cục bộ, không gọi mạng.
7. **Route nội dung.**
   - Phân quyền theo ý 3 **trước** khi đọc kho (MED-12).
   - Đọc bằng `storage_service.read_object(media.bucket, media.object_key)`, áp dụng được cho cả `local` và `s3`.
   - Kết quả `None` → `404 not_found`. Exception → `503 service_unavailable`, `details` giống ý 5.
   - Trả `Response(content=data, media_type=media.mime_type)` với `response_class=Response`. Không redirect `3xx`, vì mã này không có trong bảng §4.
   - Đọc cả file vào bộ nhớ là chấp nhận được, vì route này phục vụ dev/local; production dùng presigned URL (Q5).
   - `media_service` gọi `storage_service.*` qua thuộc tính module, giống `gallery_service`.
8. **`MediaResponse`** (`app/schemas/media.py`, tên theo doc 05 §4):
   - Field: `id: uuid.UUID`, `mime_type: str`, `size_bytes: int | None`, `width_px: int | None`, `height_px: int | None`, `duration_ms: int | None`, `url: str`, `url_expires_at: datetime | None`, `created_at: datetime`.
   - Có validator chuyển thời điểm sang UTC (giống `ProgressPhotoResponse._as_utc`).
   - Có `json_schema_extra` với ví dụ lấy từ seed `gif-row` (`image/gif`, 480×360, `url` dạng local).
   - Không trả bucket, key, checksum, người tải lên hay tên file gốc. Tên file gốc có thể chứa thông tin cá nhân.
9. **Ranh giới tầng** (doc 05 §6.1):
   - Endpoint mỏng.
   - `media_service` giữ toàn bộ nghiệp vụ: phân quyền, sinh URL, đọc file. Gom phần phân quyền vào một hàm dùng chung cho 2 route.
   - `crud/media.py` chỉ truy vấn:
     - `MediaFile`/`ProgressPhoto` qua ORM;
     - kiểm tra media danh mục bằng `text()` **chỉ đọc** trên `catalog.exercise_media`, `catalog.exercises`, `catalog.equipment`. Hàm này trả các loại tham chiếu (`exercise`, `equipment`).
   - Căn cứ cho việc đọc chéo: `catalog_service` không có hàm cho nhu cầu này. Doc 05 §6.3 chỉ cấm import crud/model chéo module "để sửa dữ liệu". Đã có tiền lệ đọc chéo chỉ đọc bằng `text()`: spec exercise-wiki ý 9, `crud/video_job.py`, `crud/workout.py::get_published_exercise`. Không import crud/model của module Catalog, không sửa code module khác.
   - Module không ghi DB nên không gọi `commit`.
10. **Test.**
    - Không gọi AWS:
      - test HTTP chạy với `STORAGE_BACKEND=local` + `tmp_path`, hoặc dùng `s3_fake`;
      - MED-10 chỉ ký cục bộ với khoá giả.
    - Dữ liệu tạo thêm (MED-05, MED-06, MED-14) được ghi qua `db` và bị rollback.
    - MED-14 chỉ chạm key Redis `perm:…08` và luôn xoá key này ở teardown. Không `FLUSHDB`.
11. **Thư viện và core.** Không cần thư viện mới: `boto3==1.35.0` (kèm `botocore`) đã có trong `requirements.txt`. Không sửa file core, trừ dòng import và một dòng `include_router` trong `router.py`. Nếu thấy bắt buộc phải sửa core thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Câu hỏi mở: cần đăng ký mã `media_not_found` ở §10 (đề xuất status 404) cho cả 2 route `/media/{media_id}` và `/media/{media_id}/content`.
  - Vòng này tạm trả `not_found`.
  - Nếu đổi mã sau khi `fe-exercise-wiki`, `fe-progress-gallery`, `fe-workout` đã dùng thì là breaking change (doc 05 §1.2). Nên trả lời trước khi chạy các module đó; khi đó sửa MED-04, 05, 06, 09, 12, 14.
- **Q2.** Media cá nhân do hệ thống sinh ngoài ảnh tiến độ: video kết quả phân tích (`ai.video_analysis_jobs.result_video_media_id`, mà `fe-video-analysis` cần), keypoint, ảnh quét thiết bị, ảnh báo cáo. Vòng này các file đó trả 404. Hai phương án:
  - (a) Route ghi kết quả của `be-video-worker-api` đặt `uploaded_by_user_id` = chủ job. Phương án này trái COMMENT "NULL nếu do hệ thống sinh", nên phải sửa COMMENT trong `database/postgresql/schemas/` trước.
  - (b) Module này thêm quy tắc sở hữu, đọc chỉ đọc view `ai.v_pose_analysis_details`, giống `crud/video_job.py`.
  
  Đề xuất (b).
- **Q3.** TTL presigned URL đang là hằng số 900 giây trong service. Có chuyển thành `Settings.MEDIA_URL_TTL_SECONDS` không? Việc này sửa `core/config.py` và `.env.example`, do Core owner làm (doc 05 §7.3).
- **Q4.** Mô hình quyền:
  - `01_rbac.sql` không có `media:read`;
  - media cá nhân chỉ kiểm tra sở hữu;
  - media danh mục dùng `exercise:read`/`equipment:read`;
  - `admin` không xem được media của user, kể cả file `quarantined`.
  
  Nhóm có muốn thêm quyền riêng, hoặc cho `media:moderate` xem mọi media để kiểm duyệt không? Cả hai cách đều phải sửa `seeds/01_rbac.sql` và doc 04 §2.2–§2.4 trước.
- **Q5.** Route `/content` ở chế độ local yêu cầu header Bearer và chưa hỗ trợ `Range`/`206`, nên tua video khi dev có thể bị hạn chế. Production dùng presigned S3, vốn hỗ trợ `Range`. Nếu cần `206` thì phải ghi vào `Claude_api_respone.md` §4/§11 trước.
- **Q6.** Ý nghĩa của `service_unavailable` ở §10 hiện chỉ nêu PostgreSQL và Redis. Đề xuất thêm "Object Storage", status vẫn 503. Câu hỏi này trùng Q7 của progress-gallery.

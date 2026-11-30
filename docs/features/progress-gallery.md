---
module: progress-gallery
branch: feat/add-progress-gallery-api
commit_scope: gallery
owner: phuc
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Progress Gallery (Nhật ký ảnh): tải ảnh vóc dáng, tự đóng watermark chỉ số, lưới ảnh, so sánh Before/After

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend cho **chức năng số 4, Progress Gallery – Nhật ký ảnh** trong "Mô tả dự án". Đây là nhật ký hình ảnh ghi lại sự thay đổi vóc dáng theo thời gian. Mỗi ảnh được tự động đóng dấu Ngày chụp – Cân nặng – % Mỡ, và người dùng có thể so sánh Before/After. Bảng dưới đây cho biết bước nào của kịch bản do endpoint nào phục vụ:

| Bước (Mô tả dự án, mục 4) | Endpoint / thành phần trong module này |
|---|---|
| 1. Khởi tạo: chọn "Chụp ảnh trực tiếp" hoặc "Tải ảnh từ thư viện" | Giao diện (ngoài phạm vi). Lựa chọn được gửi lên qua field `capture_source` = `camera` / `library` |
| 2. Chọn/chụp ảnh, gán nhãn góc chụp (Mặt trước / Mặt bên / Mặt sau) | Field `angle` = `front` / `side` / `back` của `POST /progress-photos` |
| 3. "Lưu vào nhật ký": backend nhận file, lấy Cân nặng, % Mỡ, Ngày tháng từ Dashboard (chức năng 3) rồi đóng watermark lên góc ảnh | `POST /api/v1/progress-photos` (multipart). Số đo lấy từ view `media.v_progress_photo_cards`. Ảnh được vẽ bằng Pillow (`app/utils/photo_watermark.py`) và lưu qua `storage_service` |
| 4. Xem bộ sưu tập: lưới ảnh theo mốc thời gian, mỗi ảnh có (Ngày chụp – Cân nặng – % Mỡ) | `GET /api/v1/progress-photos` |
| 5. Chọn 2 ảnh ở 2 thời điểm và bấm "So sánh" | `POST /api/v1/photo-comparisons` (lưu cặp), `GET /api/v1/photo-comparisons` (xem lại). Thanh trượt so sánh là việc của giao diện |

Hiện trạng code (đã kiểm tra):
- **Đã có:**
  - `app/models/media.py` với lớp `MediaFile`.
  - `app/services/storage_service.py`, gồm `put_object` và `read_object`, chạy với `STORAGE_BACKEND=local|s3`. Đây là adapter S3; khi test dùng `local` + `tmp_path`.
  - Các enum `PhotoAngle`, `CaptureSource`, `JobStatus`, `MediaStatus`, `StorageProvider` trong `app/models/enums.py`.
  - Pillow 10.4 và `python-multipart` trong `requirements.txt`.
  - Tiền lệ module Reports (`report_service.py`) vẽ ảnh bằng Pillow, ghi `media_files` và lưu Object Storage ngay trong request. File test `test_body_api.py` có fixture `local_storage` dùng `monkeypatch` cho `STORAGE_BACKEND`/`LOCAL_STORAGE_DIR`.
- **Chưa có:** model `ProgressPhoto` và `PhotoComparison`; schema, crud, service và endpoint cho `/progress-photos`, `/photo-comparisons`, `/media`.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/api/v1/progress-photos` | `multipart/form-data`: `file` (bắt buộc), `angle` (bắt buộc), `capture_source` (mặc định `camera`), `taken_at` (ISO-8601 có múi giờ, mặc định là thời điểm server), `note` (≤ 500). Lưu ảnh gốc, ghi `media.media_files` + `media.progress_photos`. Đóng watermark và tạo thumbnail **ngay trong request**. Trả `201` + `Location` + `ProgressPhotoResponse` | `progress_photo:manage_own` |
| GET | `/api/v1/progress-photos` | Lưới ảnh của chính user, sắp `taken_at DESC, id DESC`. Query: `angle`, `limit`, `cursor`. Trả `Page[ProgressPhotoResponse]` | `progress_photo:manage_own` |
| POST | `/api/v1/photo-comparisons` | JSON `{before_photo_id, after_photo_id, title?}`. Lưu cặp Before/After và trả `201` + `Location` + `PhotoComparisonResponse` (gồm 2 ảnh đầy đủ thông số) | `progress_photo:manage_own` |
| GET | `/api/v1/photo-comparisons` | Các cặp so sánh của chính user, sắp `created_at DESC, id DESC`. Query: `limit`, `cursor`. Trả `Page[PhotoComparisonResponse]` | `progress_photo:manage_own` |
| — | (service, không có route) `gallery_service.process_photo(db, photo_id)` | Đóng watermark và tạo thumbnail cho ảnh `queued`/`failed`. `POST` dùng lại hàm này; sau này worker bất đồng bộ cũng gọi nó (Q5) | — |

**Tiền tố route:** `/progress-photos`, `/photo-comparisons` theo doc 05 §6.3, dòng "Gallery & Media", đặt dưới `/api/v1`. Tiền tố `/media` được giữ cho module này, nhưng vòng này **không có route** nào dưới `/media` (Q3).

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/gallery.py`: **một** `router` gộp 2 router con `/progress-photos` và `/photo-comparisons`, tag Swagger `Gallery` (doc 05 §4).
  - `app/schemas/gallery.py`.
  - `app/services/gallery_service.py`. Được tách thêm `app/services/photo_comparison_service.py` nếu vượt 300 dòng.
  - `app/crud/gallery.py`.
  - `app/utils/photo_watermark.py`: các hàm thuần `watermark_text`, `render_watermark`, `make_thumbnail`.
  - Test: `tests/integration/test_gallery_api.py`, `tests/unit/test_gallery_watermark.py`.
- Sửa:
  - `app/models/media.py`: **thêm** lớp `ProgressPhoto` và `PhotoComparison`, khớp `schemas/08_gallery.sql`. Không sửa `MediaFile`.
  - `api/v1/router.py`: thêm `gallery` vào dòng import và **đúng một dòng** `api_v1_router.include_router(gallery.router)`, đặt giữa `dashboard` và `health` theo thứ tự chữ cái (doc 05 §9.4).

**Bảng/view DB:**
- Ghi: `media.media_files`, `media.progress_photos`, `media.photo_comparisons`.
- Đọc: view `media.v_progress_photo_cards`. View này đã JOIN số đo gần nhất ≤ `taken_at` và múi giờ của user, nên module không phải đọc chéo `body` hay `auth`.

**Dùng lại code có sẵn, không viết lại:**
- `app/core/dependencies.py`: `require_permission`, `CurrentUser`.
- `app/core/database.py`: `get_db`.
- `app/schemas/base.py`: `Page`, `ERROR_RESPONSES`, `ErrorDetail`, `decode_keyset_cursor`, `build_page`, `encode_cursor`.
- `app/core/exceptions.py`: `DataValidationError`, `ConflictError`, `ServiceUnavailableError`.
- `app/services/storage_service.py`: `put_object`, `read_object`.
- `app/models/media.py`: `MediaFile`.
- `app/models/enums.py`: `PhotoAngle`, `CaptureSource`, `JobStatus`, `MediaStatus`.
- `body_crud.db_now` (`app/crud/body.py`), chỉ để lấy giờ DB. Hoặc dùng `SELECT now()` trong crud của module.

## 3. Ngoài phạm vi

- **Mọi route `/{id}` đang chờ đăng ký mã 404** (Q1, Q2, Q3):
  - `GET`/`PATCH`/`DELETE /progress-photos/{photo_id}`;
  - tải nội dung ảnh (`/progress-photos/{photo_id}/image` hoặc `/media/{media_id}/content`);
  - `GET`/`DELETE /photo-comparisons/{comparison_id}`.
- **Phát URL ảnh** (presigned URL S3 / CDN) cho client. Response vòng này chỉ trả `media_id` (Q3).
- **Worker bất đồng bộ** (hàng đợi, Celery/RabbitMQ). Vòng này xử lý đồng bộ trong request (mục 6, ý 4; Q5).
- **Upload hai bước bằng presigned URL** (`pending_upload → available`). Vòng này nhận file qua backend (mục 6, ý 3; Q8).
- **Ảnh HEIC/WebP/GIF**: trả `422` (Q6).
- Job dọn dẹp `pending_upload` treo và kiểm duyệt `media:moderate`.
- Giao diện React Native (image picker, slider so sánh).
- Chia sẻ mạng xã hội.
- Lưu file lên S3 thật trong test: test luôn dùng `STORAGE_BACKEND=local` + `tmp_path`.
- **Không sửa:** file core (trừ đúng 1 dòng include + dòng import trong `router.py`), `tests/conftest.py`, seed, schema DB, `app/utils/report_card.py`, `app/services/storage_service.py`. Fixture riêng của module đặt trong file test.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 4 Progress Gallery.
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §1, §2 (boolean, thời gian), §4 (201 + `Location`), §5 (cursor), §6, §8, §10 (`validation_error`, `conflict`, `permission_denied`, `service_unavailable`, `token_invalid`).
- `docs/architecture/05-tooling-workflow.md`: §2.2 (UUID, kg, `_pct`), §2.3 (enum `PhotoAngle`, `CaptureSource`, `JobStatus`), §2.6 (dữ liệu cá nhân, xoá mềm), §4 (tag `Gallery`, tên schema), §6.1–§6.3 (tầng, I/O chặn chạy trong thread), §9.4, §10.
- `docs/architecture/04-auth-strategy.md`: §2.2–§2.4 (`progress_photo:manage_own`, quy tắc sở hữu), §8.1.
- `docs/database/data-dictionary.md`: `media.media_files`, `media.progress_photos`, `media.photo_comparisons`, view `media.v_progress_photo_cards`.
- `docs/database/design-overview.md`: §2 (không lưu URL), §8 "Chức năng 4 — Progress Gallery", §9.
- SQL: `database/postgresql/schemas/03_media.sql`, `08_gallery.sql` (CHECK, trigger cùng chủ sở hữu), `views/04_media.sql`.
- Seed: `01_rbac.sql`, `90_test_users.sql` (hàm `test_seed.media`, múi giờ), `92_test_body.sql` (số đo), `94_test_power_user.sql`, `95_test_media_reports.sql`; `docs/database/test-dataset.md` §2, §4.
- `docs/guides/coding-standards.md`: §1 (≤ 4 tham số: gom field form vào một dependency/model), §4, §6.
- Code hiện có:
  - `app/services/report_service.py`, `app/api/v1/endpoints/reports.py`: mẫu ghi `MediaFile` + `put_object`, `run_in_threadpool`, `Location`, `description` quyền.
  - `app/utils/report_card.py`: cách chọn font có dấu tiếng Việt (`REPORT_FONT_PATH`, danh sách font ứng viên).
  - `app/services/health_service.py`: mẫu `ServiceUnavailableError` + `details`.
  - `tests/integration/test_body_api.py`: fixture `local_storage`.
  - `tests/conftest.py`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** theo test-dataset §2, UUID `5eed0000-0000-4000-8000-0000000000NN`:
  - `demo` = …03, `power` = …04, `dung` = …05, `newbie` = …08, `unspecified` = …09, `editor` = …02, `admin` = …01.
- **Fixture:**
  - Mọi test dùng `client`/`db` (transaction rollback).
  - Mọi test chạm upload dùng fixture `local_storage` riêng trong file test: `monkeypatch` `get_settings().STORAGE_BACKEND = "local"` và `LOCAL_STORAGE_DIR = str(tmp_path)`, giống `test_body_api.py`. Không gọi S3 thật.
- **Ảnh seed** được nhận diện qua `object_key` của ảnh gốc, đọc id qua `db`:
  - `SELECT p.id FROM media.progress_photos p JOIN media.media_files f ON f.id = p.original_media_id WHERE f.object_key = '<key>'`.
  - Gọi tắt: `demo-w00` = `users/demo/progress/w00-front.jpg`; `demo-w06` = `users/demo/progress/w06-front.jpg`; `demo-side` = `users/demo/progress/w06-side.jpg`; `demo-w03-deleted` = `users/demo/progress/w03-front.jpg`; `dung-queued` = `users/dung/progress/w08-front.jpg`; `dung-failed` = `users/dung/progress/w04-back.heic`; `dung-w00` = `users/dung/progress/w00-front.jpg`.
- **Ảnh test** được sinh bằng Pillow trong test (ảnh một màu, không có EXIF):
  - `jpeg(w, h)`: JPEG màu `(40, 120, 200)`;
  - `png(w, h)`: PNG RGBA.
- **Thời gian tương đối** (vì `now()` của seed khác thời điểm chạy test): mọi mốc thời gian đọc qua `db`, không hard-code ngày.
- **Body lỗi** có đúng một key `error` gồm `code`, `message`, `details` (list) và `request_id`.
- **Body thành công** không có key `success`, `total`, `page`, `offset`.
- **Kiểu JSON:**
  - `id`, `*_media_id`, `measurement_id` là chuỗi UUID.
  - `weight_kg`, `body_fat_pct` là số JSON.
  - Thời điểm kết thúc bằng `Z`; `taken_date` dạng `YYYY-MM-DD`.
- **Key của `ProgressPhotoResponse`** (gọi tắt **KEYS-PHOTO**), đúng tập: `id, angle, capture_source, taken_at, taken_date, note, processing_status, original_media_id, watermarked_media_id, thumbnail_media_id, measurement_id, measured_at, weight_kg, body_fat_pct, created_at`. Không có `processing_error`, `user_id`, `object_key`, `bucket` hay URL.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| GAL-01 | `POST /api/v1/progress-photos` | `auth_headers("demo")`, `local_storage`. Multipart: `file=jpeg(1200,1600)` (tên `a.jpg`), `angle=front`, `capture_source=library`, `note="Tuần 7"`, không gửi `taken_at` | `201`; header `Location == "/api/v1/progress-photos/<id>"`. Body đúng KEYS-PHOTO, với: `angle="front"`, `capture_source="library"`, `note="Tuần 7"`, `processing_status="completed"`. `taken_at` cách `SELECT now()` của DB ≤ 60 giây. `weight_kg == 70.0`, `body_fat_pct == 18.4`; `measurement_id` = id lần đo mới nhất của demo (đọc qua `db`). `original_media_id`, `watermarked_media_id`, `thumbnail_media_id` là 3 UUID khác nhau. **Kiểm tra qua `db`:** (1) dòng `progress_photos` có `user_id = …03`, `deleted_at IS NULL`. (2) 3 dòng `media_files` có `status='available'`, `storage_provider='s3'`, `bucket` = `AWS_S3_BUCKET`, `object_key` bắt đầu bằng `users/5eed0000-0000-4000-8000-000000000003/progress/`. (3) Ảnh gốc: `uploaded_by_user_id = …03`, `mime_type='image/jpeg'`, `width_px=1200`, `height_px=1600`, `size_bytes` = số byte gửi lên, `checksum_sha256` = sha256 hex của byte gửi lên, `original_filename='a.jpg'`. (4) Watermark: `image/jpeg`, 1200×1600. (5) Thumbnail: `image/jpeg`, 300×400. **Kiểm tra file:** cả 3 file tồn tại dưới `tmp_path/<bucket>/<object_key>`; file watermark khác byte so với file gốc; file thumbnail mở được bằng Pillow, kích thước (300, 400) |
| GAL-02 | `POST /api/v1/progress-photos` (thời điểm chụp, số đo, PNG lớn) | `local_storage`. Đọc qua `db`: `t0` = `measured_at` nhỏ nhất của demo. (a) demo: `file=png(3000,4000)`, `angle=side`, không gửi `capture_source`, `taken_at = t0 + 1 giờ` (ISO có `Z`). (b) demo: `file=jpeg(1200,1600)`, `angle=back`, `taken_at = t0 − 1 ngày`. (c) `auth_headers("unspecified")`: `jpeg(1200,1600)`, `angle=front`. (d) `auth_headers("newbie")`: `jpeg(1200,1600)`, `angle=front` | Mọi ca `201`, `processing_status="completed"`. (a) `capture_source="camera"`, `weight_kg == 72.4`, `body_fat_pct == 20.0`. `taken_date` bằng `((t0 + 1h) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date` tính qua `db`. Ảnh gốc `mime_type='image/png'`, 3000×4000. Watermark `image/jpeg`, 1536×2048. Thumbnail 300×400. (b) `weight_kg`, `body_fat_pct`, `measurement_id`, `measured_at` đều `null`. (c) `weight_kg == 65.0`, `body_fat_pct == null`. (d) `weight_kg == null`, `body_fat_pct == null` |
| GAL-03 | `POST /api/v1/progress-photos` (lỗi validation) | `auth_headers("demo")`, `local_storage`. Mỗi ca đổi đúng một chỗ so với body hợp lệ (`jpeg(1200,1600)`, `angle=front`). Lần lượt: (1) không gửi `file`; (2) `file` là byte `b"khong-phai-anh"`, tên `x.jpg`, content-type `image/jpeg`; (3) `file` là ảnh GIF 10×10 hợp lệ; (4) `file` dài 10 485 761 byte; (5) không gửi `angle`; (6) `angle=top`; (7) `capture_source=screenshot`; (8) `taken_at` = giờ DB + 1 ngày; (9) `taken_at=2026-01-01T00:00:00` (không múi giờ); (10) `note` dài 501 ký tự | Mọi ca: `422`, `error.code = "validation_error"`. `details[].field` chứa đúng field lỗi, lần lượt: `file`, `file`, `file`, `file`, `angle`, `angle`, `capture_source`, `taken_at`, `taken_at`, `note`. Sau tất cả các ca: số dòng `media.progress_photos` của demo không đổi (đếm qua `db` trước và sau); `tmp_path` không có file nào. Không ca nào `500` |
| GAL-04 | `POST /api/v1/progress-photos` (xử lý ảnh lỗi, kho lưu trữ lỗi) | `auth_headers("demo")`, `local_storage`, body hợp lệ. (a) `monkeypatch` `app.utils.photo_watermark.render_watermark` để ném `RuntimeError`. (b) `monkeypatch` `app.services.storage_service.put_object` để ném `OSError` | (a) `201`, `processing_status="failed"`, `watermarked_media_id == null`, `thumbnail_media_id == null`, `original_media_id` là UUID. Qua `db`: `processing_error` khác null và không chứa chuỗi `RuntimeError`; ảnh gốc `status='available'`. (b) `503`, `error.code = "service_unavailable"`, `details == [{"field": "storage", "message": <chuỗi>, "code": "down"}]`. Qua `db`: không có dòng `progress_photos`/`media_files` mới của demo |
| GAL-05 | `app/utils/photo_watermark.py` (unit, không DB) | (a) `watermark_text(date(2026,10,5), 70.0, 18.4)`; (b) `watermark_text(date(2026,1,9), 65.0, None)`; (c) `watermark_text(date(2026,1,9), None, None)`. (d) `render_watermark(jpeg(1200,1600), "05/10/2026 · 70,0 kg · 18,4% mỡ")`; (e) `render_watermark(png(3000,4000), "x")`; (f) `make_thumbnail(<kết quả d>)` | (a) `"05/10/2026 · 70,0 kg · 18,4% mỡ"`. (b) `"09/01/2026 · 65,0 kg"`. (c) `"09/01/2026"`. (d) Trả `bytes` là JPEG, mở bằng Pillow được `size == (1200, 1600)`. Mọi pixel trong 1/4 trên-trái lệch màu gốc `(40,120,200)` ≤ 8 ở mỗi kênh. Có ít nhất 1 pixel trong 1/4 dưới-phải lệch > 60 ở ít nhất một kênh (watermark ở góc dưới phải). (e) JPEG, `mode == "RGB"`, `size == (1536, 2048)`. (f) JPEG, `size == (300, 400)` |
| GAL-06 | `GET /api/v1/progress-photos` | (a) `auth_headers("demo")`, không tham số. (b) `auth_headers("dung")` | (a) `200`; body đúng 2 key `data`, `pagination`; `pagination == {next_cursor: null, has_more: false}`. `[p.id] == [demo-side, demo-w06, demo-w00]`; không có `demo-w03-deleted`. Mỗi phần tử đúng KEYS-PHOTO. `demo-side`: `angle="side"`, `capture_source="library"`, `processing_status="processing"`, `watermarked_media_id == null`, `thumbnail_media_id == null`, `weight_kg == 70.0`, `body_fat_pct == 18.4`, `note == null`. `demo-w00`: `processing_status="completed"`, `watermarked_media_id`/`thumbnail_media_id` là UUID, `weight_kg == 72.4`, `body_fat_pct == 20.0`. Mọi `taken_date` bằng cột `taken_date` của `media.v_progress_photo_cards` cho cùng `photo_id` (đọc qua `db`). (b) `[p.id] == [dung-queued, dung-failed, dung-w00]`; `processing_status` lần lượt `queued`, `failed`, `completed`; `weight_kg` lần lượt `54.0`, `53.0`, `52.0`. `taken_date` khớp view (múi giờ `Asia/Tokyo`). Không phần tử nào có key `processing_error` |
| GAL-07 | `GET /api/v1/progress-photos` (phân trang, lọc) | `auth_headers("power")`. (a) `limit=4`, lần theo `next_cursor` đến hết. (b) `angle=side&limit=100`. (c) `angle=front&limit=100` | (a) Các trang có 4, 4, 3 phần tử; `has_more` lần lượt `true`, `true`, `false`; trang cuối `next_cursor == null`. Gộp lại được 11 `id` không trùng, bằng số dòng `media.progress_photos` của …04 có `deleted_at IS NULL` (đếm qua `db`). Dãy `taken_at` gộp qua các trang không tăng. (b) 4 phần tử, đều `angle="side"`. (c) 7 phần tử, đều `angle="front"` |
| GAL-08 | `GET /api/v1/progress-photos` (lỗi, rỗng) | `auth_headers("demo")`, lần lượt: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `cursor=encode_cursor({"foo": 1})`; `angle=top`. Sau đó `auth_headers("newbie")`, không tham số | 5 ca đầu: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor`, `cursor`, `angle`. newbie: `200`, `data == []`, `has_more == false`, `next_cursor == null` |
| GAL-09 | `POST /api/v1/photo-comparisons` | `auth_headers("demo")`, JSON `{"before_photo_id": demo-w00, "after_photo_id": demo-side, "title": "Trước/Sau mặt bên"}`. Sau đó gửi thêm `{"before_photo_id": demo-w00, "after_photo_id": <id ảnh mới tạo qua POST /progress-photos trong test>}` (không có `title`) | Lần 1: `201`; `Location == "/api/v1/photo-comparisons/<id>"`. Body đúng các key `id, title, before, after, created_at`; `title == "Trước/Sau mặt bên"`; `created_at` kết thúc bằng `Z`. `before` và `after` đều đúng KEYS-PHOTO; `before.id == demo-w00`, `before.weight_kg == 72.4`; `after.id == demo-side`, `after.weight_kg == 70.0`. Qua `db`: có dòng `media.photo_comparisons` với cặp id này. Lần 2: `201`, `title == null` |
| GAL-10 | `POST /api/v1/photo-comparisons` (lỗi validation) | `auth_headers("demo")`, lần lượt: (1) `before == after == demo-w00`; (2) `before = dung-w00`, `after = demo-w06`; (3) `before = demo-w00`, `after = demo-w03-deleted`; (4) `before = 00000000-0000-4000-8000-000000000000`, `after = demo-w06`; (5) `before = demo-w06`, `after = demo-w00` (before chụp sau after); (6) `before_photo_id = "abc"`; (7) không có `after_photo_id`; (8) `before = demo-w00`, `after = demo-side`, `title` dài 101 ký tự | Mọi ca: `422`, `error.code = "validation_error"`. `details[].field` chứa lần lượt: `after_photo_id`, `before_photo_id`, `after_photo_id`, `before_photo_id`, `after_photo_id`, `before_photo_id`, `after_photo_id`, `title`. Ca (2) và (4) có cùng `message` (không lộ ảnh tồn tại hay không). Số dòng `media.photo_comparisons` không đổi. Không ca nào `500` |
| GAL-11 | `POST /api/v1/photo-comparisons` (trùng cặp) | `auth_headers("demo")`, `{"before_photo_id": demo-w00, "after_photo_id": demo-w06, "title": "lặp"}`. Seed đã có cặp này | `409`, `error.code = "conflict"`, `details == []`. Qua `db`: vẫn đúng 1 dòng có cặp này, `title` vẫn là `"6 tuần giảm mỡ"` |
| GAL-12 | `GET /api/v1/photo-comparisons` | (a) `auth_headers("demo")`. (b) `auth_headers("power")`. (c) `auth_headers("newbie")`. (d) demo: qua `db` chạy `UPDATE media.progress_photos SET deleted_at = now() WHERE id = demo-w06` rồi gọi lại | (a) `200`, đúng 1 phần tử: `title == "6 tuần giảm mỡ"`, `before.id == demo-w00`, `after.id == demo-w06`, `before.weight_kg == 72.4`, `after.weight_kg == 70.0`; `pagination == {next_cursor: null, has_more: false}`. Mỗi phần tử đúng các key `id, title, before, after, created_at`. (b) 1 phần tử `title == "6 tháng tăng cơ"`, `before.taken_at < after.taken_at`, cả hai `angle="front"`. (c) `data == []`. (d) `data == []`: cặp có ảnh đã xoá mềm bị ẩn |
| GAL-13 | `GET /api/v1/photo-comparisons` (phân trang, lỗi) | `auth_headers("demo")`, `local_storage`. Tạo thêm 2 cặp qua API (`demo-w00`→`demo-side`; `demo-w06`→ảnh mới upload trong test). (a) `limit=2`, lần theo `next_cursor`. (b) Lần lượt `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor` | (a) Trang 1: 2 phần tử, `has_more == true`. Trang 2: 1 phần tử, `has_more == false`, `next_cursor == null`. Gộp được 3 `id` không trùng, gồm cặp seed. Thứ tự là `created_at` không tăng. (b) Mọi ca: `422`, `error.code = "validation_error"`, `details[].field` lần lượt `limit`, `limit`, `cursor` |
| GAL-14 | `gallery_service.process_photo(db, photo_id)` (không có route) | `local_storage`. (a) `dung-queued`: file gốc không có trong kho. (b) Tạo ảnh qua `POST /progress-photos` (demo). Qua `db`: `UPDATE … SET processing_status='queued', watermarked_media_id=NULL, thumbnail_media_id=NULL`, rồi gọi hàm. (c) `demo-w00` (đã `completed`) | (a) Không ném exception. Qua `db`: `processing_status='failed'`, `processing_error` khác null. (b) Qua `db`: `processing_status='completed'`; `watermarked_media_id`, `thumbnail_media_id` khác null và trỏ tới `media_files` `available`, `image/jpeg`; file tồn tại trong `tmp_path`. (c) Không đổi gì: `processing_status`, `watermarked_media_id`, `thumbnail_media_id`, `updated_at` giữ nguyên |
| GAL-15 | 4 endpoint của module, không đăng nhập | Không gửi header `Authorization`, body/tham số hợp lệ: `POST /progress-photos` (multipart hợp lệ), `GET /progress-photos`, `POST /photo-comparisons` (JSON hợp lệ của demo), `GET /photo-comparisons` | Mọi ca: `401`, `error.code = "token_invalid"`, header `WWW-Authenticate: Bearer`. Không có dòng/file mới |
| GAL-16 | 4 endpoint của module, thiếu permission | `auth_headers("editor")` (content_editor có `media:upload` nhưng **không** có `progress_photo:manage_own`, theo `01_rbac.sql`) gọi 4 endpoint như GAL-15. **Đối chứng:** `auth_headers("admin")` gọi `GET /progress-photos` và `GET /photo-comparisons` | editor: cả 4 trả `403`, `error.code = "permission_denied"`. Không có dòng `progress_photos`/`media_files` mới, `tmp_path` rỗng. admin: cả 2 trả `200`, `data == []` (admin không có ảnh; không thấy ảnh của user khác) |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Quyền.**
   - Cả 4 endpoint dùng `Depends(require_permission("progress_photo", "manage_own"))`. Căn cứ: doc 04 §2.2–§2.3; `seeds/01_rbac.sql`; design-overview §6.1 (`user`: `progress_photo:manage_own`).
   - Không yêu cầu thêm `media:upload`. Quyền này thuộc luồng upload media chung, mà vòng này không có (Q3). Role `user` có cả hai quyền nên kết quả không đổi.
   - `description` Swagger ghi rõ quyền (doc 04 §2.4).
   - Dữ liệu luôn lọc theo `user_id = current.id`; không bao giờ nhận `user_id` từ request (doc 05 §2.6).
2. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10:
   - `validation_error`;
   - `conflict` (trùng cặp so sánh; Q4);
   - `permission_denied`;
   - `token_invalid` (§10.1, đúng như `get_current_user` hiện trả);
   - `service_unavailable` (kho lưu trữ lỗi; Q7).

   Không dùng mã `*_not_found` nào, vì chưa đăng ký (Q1–Q3).
3. **Upload qua backend (multipart), không dùng presigned URL.** Căn cứ: "Mô tả dự án" bước 3 ("Core Backend nhận file ảnh"); tiền lệ `report_service` ghi file qua `storage_service.put_object` rồi ghi `media_files` `status='available'` kèm `size_bytes` + `checksum_sha256` (thoả `ck_media_files_available`).
   - Định dạng thật xác định bằng Pillow (`Image.open(...).format`), **không** tin content-type của client. Chỉ nhận `JPEG` → `image/jpeg` (đuôi `.jpg`) và `PNG` → `image/png` (đuôi `.png`). Định dạng khác, byte không phải ảnh, `DecompressionBombError` hay ảnh > 40 000 000 pixel đều trả `422`, `field="file"`.
   - Giới hạn `file` ≤ 10 485 760 byte (10 MiB), kiểm tra **trước** khi giải mã.
   - Ảnh gốc được lưu nguyên byte. `width_px`/`height_px` lấy theo ảnh sau `ImageOps.exif_transpose`.
   - `object_key`, với `{photo_id}` sinh bằng `uuid.uuid4()` trước khi insert, theo quy ước `users/<...>/...` (test-dataset §4):
     - ảnh gốc: `users/{user_id}/progress/{photo_id}.{jpg|png}`;
     - ảnh watermark: `users/{user_id}/progress/{photo_id}.wm.jpg`;
     - thumbnail: `users/{user_id}/progress/{photo_id}.thumb.jpg`.
   - `original_filename` = tên file client gửi, cắt còn ≤ 255 ký tự.
   - `uploaded_by_user_id` = user cho ảnh gốc, `NULL` cho file do hệ thống sinh (watermark, thumbnail). Giống seed `95_test_media_reports.sql`.
   - Mọi I/O chặn (Pillow, ghi file) chạy qua `run_in_threadpool` (doc 05 §6.1).
   - Các field form được gom vào một dependency hoặc model (vd `UploadProgressPhotoForm`) để handler ≤ 4 tham số không phải `Depends` (coding-standards §1, §6).
   - Ràng buộc `taken_at`:
     - phải có múi giờ, nếu không thì `422 taken_at`;
     - không được muộn hơn giờ DB + 5 phút (dung sai lệch đồng hồ), nếu không thì `422 taken_at`;
     - vắng mặt thì dùng giờ DB.
   - `note` ≤ 500 ký tự (khớp `varchar(500)`); chuỗi rỗng sau `strip()` thành `null`.
4. **Đóng watermark đồng bộ trong `POST`.**
   - Trình tự:
     1. Insert `progress_photos` với `processing_status='queued'` và flush.
     2. Gọi `gallery_service.process_photo(db, photo_id)`.
     3. Commit một lần ở service.
   - Căn cứ: backend chưa có hạ tầng hàng đợi/worker (doc 05 §1.3 giao worker cho AI team; `requirements.txt` không bật Celery/RabbitMQ); tiền lệ Reports vẽ ảnh đồng bộ.
   - Contract vẫn tương thích khi chuyển sang worker (Q5): client đã phải xử lý đủ `queued`/`processing`/`failed`/`completed`, vì seed có cả bốn.
   - `process_photo`:
     - chỉ xử lý ảnh có `processing_status` ∈ {`queued`, `failed`}; ảnh khác thì không làm gì;
     - đọc ảnh gốc bằng `storage_service.read_object`;
     - lấy `taken_date`, `weight_kg`, `body_fat_pct` từ `media.v_progress_photo_cards` (doc 05 §2.2: số dẫn xuất lấy từ view; design-overview §8);
     - gọi `photo_watermark.render_watermark` rồi `photo_watermark.make_thumbnail`. Gọi **qua thuộc tính module** để test `monkeypatch` được;
     - `put_object` hai file, ghi 2 `media_files`, cập nhật `watermarked_media_id`, `thumbnail_media_id`, `processing_status='completed'`, `processing_error=NULL`, `updated_at=now()`.
   - Khi lỗi (không đọc được file gốc, Pillow lỗi, lưu file lỗi):
     - `processing_status='failed'`;
     - `processing_error` là thông điệp cố định tiếng Việt, ví dụ "Không xử lý được ảnh", không chứa tên exception (Claude_api_respone §3);
     - log chi tiết ở server;
     - **không** ném lỗi ra ngoài, nên `POST` vẫn `201` (GAL-04a).
   - Lỗi **lưu ảnh gốc** trong `POST` thì ném `ServiceUnavailableError` với `details=[ErrorDetail(field="storage", message=…, code="down")]` (giống `health_service`), và không ghi dòng nào.
5. **Quy cách ảnh sinh ra** (`app/utils/photo_watermark.py`, hàm thuần, không I/O):
   - `watermark_text(taken_date, weight_kg, body_fat_pct) -> str`:
     - nối bằng `" · "` các phần `dd/mm/yyyy`, `"{kg:.1f} kg"`, `"{pct:.1f}% mỡ"`;
     - dấu thập phân là dấu phẩy;
     - phần nào `None` thì bỏ phần đó.
   - `render_watermark(image_bytes, text) -> bytes`:
     - áp `exif_transpose`, chuyển sang RGB;
     - chỉ thu nhỏ (LANCZOS) sao cho cạnh dài ≤ 2048 px, không phóng to, giữ tỉ lệ;
     - vẽ text trên nền mờ ở **góc dưới phải** ("đóng dấu lên góc bức ảnh");
     - trả JPEG quality 85.
   - `make_thumbnail(image_bytes) -> bytes`:
     - cạnh dài ≤ 400 px, giữ tỉ lệ, JPEG;
     - tạo **từ ảnh đã watermark**, vì lưới ảnh phải "in sẵn thông số" (Mô tả dự án bước 4).
   - Font tiếng Việt chọn giống cách của `app/utils/report_card.py` (`REPORT_FONT_PATH` hoặc dò font hệ thống). Không sửa file đó.
6. **Response `ProgressPhotoResponse`** đọc từ `media.v_progress_photo_cards` (có sẵn `taken_date` theo múi giờ user và số đo gần nhất ≤ `taken_at`) cộng `note`/`created_at` của `progress_photos`.
   - Không trả `processing_error` (nội bộ), `user_id`, bucket/key hay URL (design-overview §2: DB không lưu URL).
   - Enum trả chuỗi trùng DB (`PhotoAngle`, `CaptureSource`, `JobStatus`).
   - `weight_kg`, `body_fat_pct` là `float` hoặc `null`.
   - Thời điểm ISO-8601 UTC hậu tố `Z`.
   - Tên schema theo doc 05 §4: `ProgressPhotoResponse`, `CreatePhotoComparisonRequest`, `PhotoComparisonResponse`. Có `json_schema_extra` với ví dụ từ seed demo (70.0 kg, 18.4 %).
7. **Danh sách** dùng keyset và `build_page` (lấy `limit + 1`):
   - `/progress-photos`: `(taken_at DESC, id DESC)`, cursor qua `decode_keyset_cursor(cursor, "taken_at")`.
   - `/photo-comparisons`: `(created_at DESC, id DESC)`, cursor qua `decode_keyset_cursor(cursor, "created_at")`.
   - `limit` mặc định 20, `ge=1, le=100` (§5). Lọc `angle` là enum `PhotoAngle`.
   - Ảnh đã xoá mềm bị loại (view đã lọc `deleted_at IS NULL`).
   - Cặp so sánh chỉ hiện khi **cả hai** ảnh thuộc user và chưa xoá mềm. Chủ sở hữu suy ra từ ảnh; bảng không có `user_id` (data-dictionary).
8. **Tạo cặp so sánh.**
   - Kiểm tra trong service theo thứ tự sau; mọi lỗi trả `422 validation_error` qua `DataValidationError`:
     1. `before_photo_id == after_photo_id` → `field="after_photo_id"`.
     2. Mỗi ảnh phải thuộc user và chưa xoá mềm. Nếu không → field tương ứng, **cùng một message** cho cả ca "không tồn tại" và "của người khác" (doc 05 §2.6, doc 04 §2.4: không lộ sự tồn tại).
     3. `before.taken_at < after.taken_at`. Nếu không → `field="after_photo_id"`. Căn cứ: Mô tả dự án bước 5, "2 thời điểm khác nhau", Before trước After.
   - Trùng cặp `(before, after)`: kiểm tra trước khi insert và ném `ConflictError("conflict", …)`. Handler `IntegrityError` của `uq_photo_comparisons_pair` cũng ra `409 conflict` nếu có race.
   - `title` ≤ 100 ký tự (khớp `varchar(100)`); rỗng sau `strip()` thành `null`.
   - Response nhúng `before`, `after` dạng `ProgressPhotoResponse`, để slider có đủ dữ liệu. Không tự tính chênh lệch cân nặng (doc 05 §2.2).
9. **201 + `Location`** theo §4: `/api/v1/progress-photos/{id}` và `/api/v1/photo-comparisons/{id}`. Hai route GET chi tiết tương ứng chưa làm ở vòng này (Q1, Q2). `Location` vẫn là URI định danh của resource theo contract.
10. **Ranh giới tầng** (doc 05 §6.1):
    - Endpoint mỏng.
    - Service giữ nghiệp vụ và transaction (commit ở service).
    - Crud chỉ truy vấn (ORM cho bảng `media`, `text()` cho view).
    - Không import crud/model của module khác để ghi. Đọc số đo chỉ qua view `media.v_progress_photo_cards` thuộc schema của module.
11. **Test:**
    - Mọi test upload PHẢI dùng `STORAGE_BACKEND=local` + `tmp_path` qua `monkeypatch`. Không gọi AWS.
    - Ảnh test sinh bằng Pillow trong bộ nhớ.
    - Không sửa `tests/conftest.py`; fixture `local_storage` đặt trong `test_gallery_api.py`.
12. Không thêm thư viện: Pillow, `python-multipart`, boto3 đã có. Không sửa file core, trừ đúng một dòng `include_router` và dòng import trong `api/v1/router.py` (doc 05 §9.4). Nếu thấy bắt buộc phải sửa core thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Câu hỏi mở: cần đăng ký mã `progress_photo_not_found` ở §10 (đề xuất status 404) cho:
  - `GET /api/v1/progress-photos/{photo_id}`;
  - `PATCH /api/v1/progress-photos/{photo_id}` (sửa `angle`/`note`);
  - `DELETE /api/v1/progress-photos/{photo_id}` (xoá mềm, `204`).

  Ảnh không tồn tại, của user khác hoặc đã xoá mềm đều trả 404. Chưa có trả lời thì các route này nằm ngoài phạm vi.
- **Q2.** Câu hỏi mở: cần đăng ký mã `photo_comparison_not_found` ở §10 (đề xuất status 404) cho `GET` và `DELETE /api/v1/photo-comparisons/{comparison_id}`.
- **Q3.** Client lấy nội dung ảnh (gốc/watermark/thumbnail) bằng cách nào? Hai phương án:
  - (a) Câu hỏi mở: cần đăng ký mã `media_not_found` ở §10 (đề xuất status 404) để làm `GET /api/v1/media/{media_id}/content`. Route này stream file qua `storage_service.read_object` và chỉ cho chủ sở hữu (`uploaded_by_user_id`, hoặc media thuộc ảnh tiến độ của user). Đây là cách dùng được cả với `STORAGE_BACKEND=local`, giống tiền lệ `/reports/{id}/image`.
  - (b) Sinh presigned URL S3 ngay trong response; cách này không làm được khi chạy `local`.

  Tới khi có trả lời, response chỉ có `media_id`, nên giao diện chưa hiển thị được ảnh.
- **Q4.** Trùng cặp so sánh đang trả mã chung `conflict`. Có muốn đăng ký mã riêng `photo_comparison_already_exists` ở §10 (đề xuất status 409) không? Đổi sau khi đã merge là breaking change (doc 05 §1.2).
- **Q5.** Đóng watermark đang chạy đồng bộ trong `POST` (mục 6, ý 4). Khi có hạ tầng worker, nhóm muốn `POST` trả `201` với `queued` rồi để worker gọi `gallery_service.process_photo`, hay trả `202`? Phương án `201` + `queued` giữ nguyên contract.
- **Q6.** Ảnh HEIC từ thư viện iOS hiện bị `422`. Có cần hỗ trợ không? Nếu có thì cần thêm thư viện `pillow-heif` (`allow_new_dependencies`), hoặc yêu cầu app chuyển sang JPEG trước khi gửi.
- **Q7.** Ý nghĩa của `service_unavailable` ở §10 hiện chỉ nêu "PostgreSQL, Redis". Đề xuất bổ sung "Object Storage" vào cột ý nghĩa, để khớp với cách dùng ở GAL-04b (status 503 như cũ).
- **Q8.** COMMENT của `media.media_status` mô tả luồng hai bước `pending_upload (đã cấp presigned URL) → available`. Module chọn upload qua backend theo "Mô tả dự án" bước 3. Có cần thêm luồng presigned cho file lớn (video của chức năng 5) dưới tiền tố `/media` ở vòng sau không?

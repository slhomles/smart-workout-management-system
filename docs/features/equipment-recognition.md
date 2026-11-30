---
module: equipment-recognition
branch: feat/add-equipment-scan-api
commit_scope: equipment-scan
owner: member2
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Nhận diện thiết bị phòng tập và gợi ý bài tập (Equipment Recognition): API cầu nối quét ảnh, lưu kết quả và gợi ý bài tập

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần backend cho **chức năng số 7, Nhận diện thiết bị phòng tập và gợi ý bài tập** trong "Mô tả dự án". Mục tiêu của chức năng là làm một "Google Lens cho phòng gym": người dùng chụp ảnh một cỗ máy, hệ thống trả lời "Máy này dùng để làm gì?" và gợi ý ngay các bài tập phù hợp. Backend **không chạy mô hình**. Nó nhận ảnh, chuyển ảnh sang AI service (YOLOv8 Classification, `ai-services/src/equipment-recognition/`) qua `httpx`, ánh xạ nhãn trả về sang thiết bị trong danh mục, lưu lần quét vào schema `ai`, rồi lấy bài tập gợi ý qua service của module Catalog.

| Bước (Mô tả dự án, mục 7) | Endpoint / thành phần |
|---|---|
| 1. Quét thiết bị: khung quét, bắt nét | React Native, **ngoài phạm vi** |
| 2. Phân tích ảnh: gửi ảnh về server | `POST /api/v1/ai/equipment-scans` (multipart, field `image`). Backend gọi AI service (mục 6, ý 4) |
| 3. Nhận diện máy: AI trả nhãn (vd "Cable Crossover Machine") | Nhãn lớp → `catalog.equipment_aliases (alias_type='ai_label')` → thiết bị. Ghi `ai.equipment_scans` và `ai.equipment_scan_predictions`. Top-1 và cờ `is_confident` đọc từ view `ai.v_equipment_scan_results` (design-overview §8 "Chức năng 7") |
| 4. Gợi ý bài tập: danh sách bài liên quan | Trong response của POST, trường `suggested_exercises`. Lấy qua `catalog_service.list_exercises_for_ai_label`, hàm bọc `catalog.fn_exercises_for_ai_label` |
| 5. Thêm vào bài tập hôm nay | **Đã có** ở module Training: `POST /api/v1/workout-sessions/{session_id}/exercises` với `added_via="equipment_scan"` (`app/schemas/workout.py`). **Ngoài phạm vi** |
| Xem lại lịch sử quét | `GET /api/v1/ai/equipment-scans` |

Hiện trạng code (đã kiểm tra):
- **Đã có:**
  - `app/core/dependencies.py`: `require_permission`, `CurrentUser`.
  - `app/core/exceptions.py`: `DataValidationError`, `ServiceUnavailableError` (503 `service_unavailable`).
  - `app/schemas/base.py`: `Page`, `ErrorDetail`, `encode_cursor`, `decode_keyset_cursor`, `build_page` (và `ERROR_RESPONSES` như các module khác đang dùng).
  - `app/models/enums.py` có `ScanFeedback`. `app/models/common.py` có `pg_enum`.
  - `app/core/config.py` có `AI_SERVICE_URL`.
  - `app/services/health_service.py`: mẫu gọi AI service bằng `httpx.AsyncClient`.
  - `requirements.txt` đã có `python-multipart`, `httpx`, `Pillow`.
  - View `ai.v_equipment_scan_results`, hàm `catalog.fn_exercises_for_ai_label`.
- **Chưa có:**
  - Model, schema, crud, service và endpoint cho `/ai/equipment-scans`.
  - **`app/services/catalog_service.py` chưa tồn tại.** Hàm này do module `exercise-wiki` cung cấp (EXW-17). Đây là phụ thuộc bắt buộc, xem mục 6, ý 1.
- **Seed:** không có dữ liệu AI ("Các bảng `ai.*` … đều trống", test-dataset). Danh mục thiết bị và nhãn `ai_label` có trong `02_reference.sql`. Thiết bị xoá mềm `test_retired_machine` có nhãn AI nằm trong `91_test_catalog.sql`.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/api/v1/ai/equipment-scans` | `multipart/form-data`, field file `image` (JPEG/PNG, 1 byte – 10 MiB). Gọi AI service, ánh xạ nhãn → thiết bị, lưu lần quét và tối đa 5 dự đoán trong **một transaction**, kèm gợi ý bài tập. Trả `201`, header `Location: /api/v1/ai/equipment-scans/{id}` và `EquipmentScanResponse` | `ai:use` |
| GET | `/api/v1/ai/equipment-scans` | Lịch sử quét của chính user, sắp `scanned_at DESC, id DESC`. Query `limit`, `cursor`. Trả `Page[EquipmentScanSummaryResponse]` | `ai:use` |

**Tiền tố route:** `/ai/equipment-scans` theo doc 05 §6.3 dòng "AI (API cầu nối)", đặt dưới `/api/v1`. Module không đụng `/ai/pose-analyses`, `/ai/video-jobs` hay các tiền tố của Catalog.

**Layout** (doc 05 §6.2):
- Tạo mới:
  - `app/api/v1/endpoints/equipment_scans.py`: `router = APIRouter(prefix="/ai/equipment-scans", tags=["AI"])`.
  - `app/schemas/equipment_scan.py`: `EquipmentScanResponse`, `EquipmentScanSummaryResponse`, `EquipmentPredictionSchema`, `SuggestedExerciseSchema`, `EquipmentScanListQuery` (nếu cần), và model nội bộ `AiClassifyResult` để kiểm tra response của AI.
  - `app/services/equipment_scan_service.py`: nghiệp vụ.
  - `app/services/equipment_recognition_client.py`: gọi AI service bằng `httpx.AsyncClient`.
  - `app/crud/equipment_scan.py`.
  - `app/models/equipment_scan.py`: `EquipmentScan`, `EquipmentScanPrediction`, khớp `schemas/07_ai.sql` (schema `ai`; `feedback` dùng `pg_enum(ScanFeedback, "scan_feedback", "ai")`). **Không** dùng `app/models/ai.py`, vì module `posture-correction` tạo file đó.
  - Test: `tests/integration/test_equipment_scans_api.py`.
- Sửa `app/api/v1/router.py`: thêm `equipment_scans` vào dòng import và **đúng một dòng** `api_v1_router.include_router(equipment_scans.router)`, đúng thứ tự chữ cái (sau `dashboard`, trước `health`; doc 05 §9.4).

**Bảng/view DB:**
- Ghi: `ai.equipment_scans`, `ai.equipment_scan_predictions`.
- Đọc:
  - view `ai.v_equipment_scan_results`: top-1, `is_confident`, `resolved_equipment_id`;
  - `ai.equipment_scan_predictions` JOIN `catalog.equipment` cho danh sách dự đoán;
  - `catalog.equipment_aliases` JOIN `catalog.equipment`, chỉ đọc bằng `text()`, để ánh xạ nhãn (mục 6, ý 6).
- Bài tập gợi ý: **chỉ** qua `catalog_service.list_exercises_for_ai_label`.

**Dùng lại code có sẵn, không viết lại:** `require_permission`, `CurrentUser`, `get_db`, `get_settings`, `Page`, `ErrorDetail`, `ERROR_RESPONSES`, `decode_keyset_cursor`, `build_page`, `DataValidationError`, `ServiceUnavailableError`, `pg_enum`, `ScanFeedback`.

## 3. Ngoài phạm vi

- Huấn luyện/fine-tune YOLOv8, mã trong `ai-services/`, giao diện React Native (camera, khung quét).
- Bước 5 "Thêm vào bài tập hôm nay": đã có ở Training (`added_via="equipment_scan"`). Không sửa module Training.
- `GET /api/v1/ai/equipment-scans/{id}` và phản hồi đúng/sai `…/{id}/feedback` (`feedback`, `feedback_at`, `corrected_equipment_id`): cần đăng ký mã 404 trước (Q1). Cột vẫn được đọc và trả ở response (với dữ liệu tạo qua API thì luôn `null`).
- Lưu ảnh đã quét (`image_media_id`): luôn ghi `NULL` (Q4).
- URL GIF/thumbnail của bài gợi ý (Q6).
- Rate limit riêng cho endpoint quét (Q9).
- **Không sửa:** file core (trừ đúng dòng import và một dòng `include_router` trong `router.py`), `app/core/config.py`, `tests/conftest.py`, seed, schema DB, `requirements.txt`, và file của module khác (`catalog_service.py`, `crud/catalog.py`, `workout_*`, `models/ai.py`).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 7: Nhận diện thiết bị phòng tập và gợi ý bài tập.
- `docs/architecture/Claude_api_respone.md`: toàn bộ; đặc biệt §3, §4 (201 + `Location`; 502/503 `service_unavailable` khi phụ thuộc bên ngoài lỗi), §5, §8, §10 (`validation_error`, `permission_denied`, `service_unavailable`, `token_invalid` ở §10.1).
- `docs/architecture/05-tooling-workflow.md`: §1.3 (AI team giao tiếp qua hợp đồng riêng), §2.2–§2.4 (UUID cho `equipment_scans`, số nguyên cho `equipment.id`/`exercises.id`), §2.6, §4, §6.1 (I/O async, gọi AI qua `httpx.AsyncClient`), §6.2, §6.3, §7.3, §9.4, §10.
- `docs/architecture/04-auth-strategy.md`: §2.2–§2.4 (`ai:use`; `content_editor` không có quyền này), §8.
- `docs/database/data-dictionary.md`: `ai.equipment_scans`, `ai.equipment_scan_predictions`, `ai.v_equipment_scan_results`, `catalog.equipment`, `catalog.equipment_aliases` (`uq_equipment_aliases_ai_label`).
- `docs/database/design-overview.md`: §8 "Chức năng 7".
- SQL: `database/postgresql/schemas/07_ai.sql` (CHECK `ck_equipment_scans_*`, `confidence numeric(5,4)`), `views/05_ai.sql`, `views/03_catalog_functions.sql` (`fn_exercises_for_ai_label`).
- Seed: `01_rbac.sql`, `02_reference.sql` (thiết bị + `ai_label`), `03_exercises.sql`, `04_exercises_more.sql`, `91_test_catalog.sql` (`test_retired_machine`); `docs/database/test-dataset.md` §2.
- `docs/features/exercise-wiki.md`: mục 6 ý 12 và EXW-17 (chữ ký và field của `list_exercises_for_ai_label`).
- `docs/guides/coding-standards.md` (toàn bộ).
- Code: `app/services/health_service.py` (mẫu httpx), `app/core/exceptions.py`, `app/schemas/base.py`, `app/services/workout_service.py`, `tests/conftest.py`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Persona** (test-dataset §2), UUID `5eed0000-0000-4000-8000-0000000000NN`: `admin` = …01, `editor` = …02, `demo` = …03, `power` = …04, `newbie` = …08, `trainer` = …16.
- **Fixture:**
  - Từ `tests/conftest.py`: `client`, `db` (transaction rollback), `auth_headers(persona)`.
  - Fixture riêng trong file test: `fake_ai`. Fixture này dùng `monkeypatch` thay `httpx.AsyncHTTPTransport.handle_async_request` bằng hàm (1) ghi lại request (method, URL, header, body đã `aread()`) vào danh sách `fake_ai.calls`, (2) trả `httpx.Response` hoặc ném exception do test cấu hình. Client test dùng `ASGITransport` nên không bị ảnh hưởng. **Không test nào gọi mạng thật.**
- **Ảnh:**
  - `PNG`: ảnh PNG RGB 32×32 sinh bằng Pillow trong test; `JPG`: tương tự, định dạng JPEG.
  - `UP(data, name, type)` = `files={"image": (name, data, type)}`. Mặc định `UP(PNG, "scan.png", "image/png")`.
- **Response giả của AI:** `AI_OK(preds, latency=180)` = `200` JSON `{"model_name": "yolov8_cls_gym", "model_version": "1.0.0", "latency_ms": latency, "predictions": preds}`, với `preds` là list `{"label", "confidence"}`.
- **ID danh mục** đọc qua `db` theo `code`/`slug`, ví dụ `EQ("cable_crossover")` = `SELECT id FROM catalog.equipment WHERE code='cable_crossover'`.
- `CABLE_SLUGS` = {`cable-chest-fly`, `face-pull`, `cable-triceps-pushdown`, `cable-lateral-raise`, `cable-crunch`}.
- `FN(label)` = danh sách slug theo đúng thứ tự của `SELECT slug FROM catalog.fn_exercises_for_ai_label(:label)`, chạy qua `db`.
- `NOW` = `SELECT now()` qua `db`.
- **Bộ key:**
  - **KEYS-SUM** (`EquipmentScanSummaryResponse`): `id, model_name, model_version, latency_ms, scanned_at, predicted_equipment_id, predicted_equipment_code, predicted_equipment_name, confidence, is_confident, feedback, corrected_equipment_id, resolved_equipment_id`. Không có `user_id`.
  - **KEYS-SCAN** (`EquipmentScanResponse`) = KEYS-SUM + `predictions`, `suggested_exercises`.
  - **KEYS-PRED**: `equipment_id, equipment_code, equipment_name, confidence`.
  - **KEYS-SUG**: `exercise_id, slug, exercise_name, difficulty_rank`.
- **Kiểu JSON:**
  - `id` là chuỗi UUID;
  - `*_equipment_id`, `equipment_id`, `exercise_id`, `difficulty_rank`, `latency_ms` là số nguyên hoặc `null`;
  - `confidence` là số JSON hoặc `null`;
  - `is_confident` là boolean, không bao giờ `null`;
  - `scanned_at` kết thúc bằng `Z`.
- **Body lỗi** có đúng một key `error` gồm `code`, `message`, `details` (list), `request_id`. Body thành công không có `success`, `total`, `page`, `offset`.
- **"Không có dòng mới"** nghĩa là số dòng `ai.equipment_scans` và `ai.equipment_scan_predictions` đếm qua `db` trước và sau bằng nhau.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| EQS-01 | `POST /api/v1/ai/equipment-scans` (happy path) | `auth_headers("demo")`. `fake_ai` trả `AI_OK([{"label": "cable_crossover_machine", "confidence": 0.9234}, {"label": "lat_pulldown_machine", "confidence": 0.0512}, {"label": "seated_cable_row_machine", "confidence": 0.0154}])`. Gửi `UP(PNG, "scan.png", "image/png")` | `201`; header `Location == "/api/v1/ai/equipment-scans/<id>"`. Body đúng KEYS-SCAN:<br>- `model_name == "yolov8_cls_gym"`, `model_version == "1.0.0"`, `latency_ms == 180`;<br>- `scanned_at` cách `NOW` ≤ 60 giây;<br>- `predicted_equipment_id == EQ("cable_crossover")`, `predicted_equipment_code == "cable_crossover"`, `predicted_equipment_name == "Máy kéo cáp đôi"`;<br>- `confidence == 0.9234`, `is_confident == true`, `feedback == null`, `corrected_equipment_id == null`, `resolved_equipment_id == EQ("cable_crossover")`.<br>`predictions`: 3 phần tử đúng KEYS-PRED, theo thứ tự `equipment_code` [`cable_crossover`, `lat_pulldown_machine`, `seated_row_machine`] với `confidence` [0.9234, 0.0512, 0.0154]; `predictions[1].equipment_name == "Máy kéo xô"`.<br>`suggested_exercises`: đúng KEYS-SUG; tập slug == `CABLE_SLUGS`; dãy slug == `FN("cable_crossover_machine")`; `difficulty_rank` không giảm.<br>**AI:** `len(fake_ai.calls) == 1`; method `POST`; URL == `get_settings().AI_SERVICE_URL.rstrip("/") + "/equipment-recognition/classify"`; header `content-type` bắt đầu bằng `multipart/form-data`; body chứa nguyên vẹn bytes `PNG`.<br>**Qua `db`:** đúng 1 dòng `ai.equipment_scans` có `id` này, `user_id = …03`, `image_media_id IS NULL`, `latency_ms = 180`, `feedback IS NULL`; đúng 3 dòng `ai.equipment_scan_predictions` có `scan_id` này |
| EQS-02 | `POST /api/v1/ai/equipment-scans` (ánh xạ nhãn, trùng, cắt top-5, làm tròn) | `auth_headers("demo")`, gửi `UP(JPG, "scan.jpg", "image/jpeg")`. `fake_ai` trả `AI_OK` với `preds` = `[{" Dumbbell ", 0.30}, {"dumbbell", 0.25}, {"khong_co_nhan", 0.99}, {"test_retired_machine", 0.98}, {"barbell", 0.20}, {"flat_bench", 0.20}, {"kettlebell", 0.10}, {"power_rack", 0.04996}, {"treadmill", 0.01}]` (dạng `{label, confidence}`) và `latency_ms = null` | `201`.<br>`predictions` có đúng 5 phần tử. `equipment_code` theo thứ tự: `dumbbell` (0.3), rồi `barbell` và `flat_bench` (cùng 0.2, sắp `equipment_id` tăng, so với id đọc qua `db`), rồi `kettlebell` (0.1), `power_rack` (0.05, DB làm tròn `numeric(5,4)`).<br>Không có `treadmill` (bị cắt top-5). Không có phần tử nào cho `khong_co_nhan` hay `test_retired_machine` (nhãn không ánh xạ được hoặc thiết bị đã xoá mềm).<br>`predicted_equipment_code == "dumbbell"`, `confidence == 0.3`, `is_confident == false`, `suggested_exercises == []`, `latency_ms == null`. Qua `db`: đúng 5 dòng `ai.equipment_scan_predictions` cho scan này |
| EQS-03 | `POST /api/v1/ai/equipment-scans` (ngưỡng tin cậy, gọi qua service Catalog) | `auth_headers("demo")`. `monkeypatch` bọc `app.services.catalog_service.list_exercises_for_ai_label` bằng spy: ghi `(ai_label, limit)` rồi gọi hàm thật. Lần lượt: (a) `[{"cable_crossover_machine", 0.5999}]`; (b) `[{"cable_crossover_machine", 0.6}]`; (c) `[{"TREADMILL", 0.95}]`; (d) `predictions = []` | Mọi ca `201`.<br>(a) `is_confident == false`, `predicted_equipment_code == "cable_crossover"`, `len(predictions) == 1`, `suggested_exercises == []`, spy **không** được gọi.<br>(b) `is_confident == true`; tập slug của `suggested_exercises` == `CABLE_SLUGS`; spy được gọi đúng 1 lần với `ai_label == "cable_crossover_machine"`.<br>(c) `predicted_equipment_code == "treadmill"`; dãy slug == `FN("treadmill")`, không rỗng; spy được gọi với `ai_label == "treadmill"`.<br>(d) `predicted_equipment_id`, `predicted_equipment_code`, `predicted_equipment_name`, `confidence`, `resolved_equipment_id` đều `null`; `is_confident == false`; `predictions == []`; `suggested_exercises == []`; spy không được gọi. Qua `db`: 1 dòng `ai.equipment_scans`, 0 dòng prediction cho scan này |
| EQS-04 | `POST /api/v1/ai/equipment-scans` (lỗi ảnh đầu vào) | `auth_headers("demo")`, `fake_ai` trả `AI_OK([...])` hợp lệ. Lần lượt: (1) multipart chỉ có `data={"foo": "bar"}`, không có `image`; (2) body JSON `{"image": "abc"}`; (3) `UP(<ảnh GIF sinh bằng Pillow>, "a.gif", "image/gif")`; (4) `UP(b"", "a.jpg", "image/jpeg")`; (5) `UP(b"\xff" * (10 * 1024 * 1024 + 1), "big.jpg", "image/jpeg")`; (6) `UP(b"khong-phai-anh", "a.png", "image/png")` | Mọi ca: `422`, `error.code = "validation_error"`, `details[].field` chứa `image`. Không ca nào `500`. `len(fake_ai.calls) == 0` sau tất cả các ca. Không có dòng mới |
| EQS-05 | `POST /api/v1/ai/equipment-scans` (AI service lỗi) | `auth_headers("demo")`, `UP(PNG)`. `fake_ai` lần lượt: (1) ném `httpx.ConnectError`; (2) ném `httpx.ReadTimeout`; (3) trả `500` JSON `{"detail": "boom"}`; (4) trả `400` JSON `{"detail": "bad image"}`; (5) trả `200` body `"khong-phai-json"`; (6) trả `200` JSON thiếu `model_name`; (7) `AI_OK([{"label": "dumbbell", "confidence": 1.5}])`; (8) trả `200` JSON có `"predictions": "dumbbell"` | Mọi ca: `503`, `error.code = "service_unavailable"`, `details == []`. `message` giống nhau ở cả 8 ca và không chứa `AI_SERVICE_URL`, `"boom"`, `"httpx"`. Không ca nào `500`. Không có dòng mới |
| EQS-06 | `GET /api/v1/ai/equipment-scans` (nội dung, thứ tự) | `auth_headers("demo")`. Tạo `A` = POST như EQS-01, `B` = POST như EQS-03(d). Qua `db` chèn `C`: `INSERT INTO ai.equipment_scans (user_id, model_name, model_version, scanned_at, feedback, feedback_at, corrected_equipment_id) VALUES ('…03', 'yolov8_cls_gym', '0.9.0', now() - interval '1 day', 'incorrect', now() - interval '1 day', EQ('lat_pulldown_machine')) RETURNING id`, rồi `INSERT INTO ai.equipment_scan_predictions VALUES (C, EQ('cable_crossover'), 0.4500)`. Gọi GET không tham số | `200`; body đúng 2 key `data`, `pagination`; `pagination == {next_cursor: null, has_more: false}`. `len(data) == 3`; `{data[0].id, data[1].id} == {A.id, B.id}`; `data[2].id == C`. Mọi phần tử đúng KEYS-SUM (không có `predictions`, `suggested_exercises`). Dãy `(scanned_at, id)` không tăng.<br>Phần tử `A` bằng đúng body POST `A` sau khi bỏ 2 key `predictions`, `suggested_exercises`.<br>Phần tử `C`: `model_version == "0.9.0"`, `latency_ms == null`, `predicted_equipment_code == "cable_crossover"`, `confidence == 0.45`, `is_confident == false`, `feedback == "incorrect"`, `corrected_equipment_id == EQ("lat_pulldown_machine")`, `resolved_equipment_id == EQ("lat_pulldown_machine")`.<br>Phần tử `B`: `is_confident == false`, `predicted_equipment_id == null`, `resolved_equipment_id == null` |
| EQS-07 | `GET /api/v1/ai/equipment-scans` (phân trang) | `auth_headers("demo")`. Tạo 3 lần quét qua POST (`fake_ai` trả `AI_OK([{"dumbbell", 0.8}])`). Gọi `limit=2`, rồi lần theo `next_cursor` | Trang 1: 2 phần tử, `has_more == true`, `next_cursor` là chuỗi. Trang 2: 1 phần tử, `has_more == false`, `next_cursor == null`. Gộp được đúng 3 `id` không trùng, bằng tập 3 `id` đã tạo. Dãy `(scanned_at, id)` gộp qua các trang không tăng (cả 3 bản ghi có cùng `scanned_at` trong transaction test) |
| EQS-08 | `GET /api/v1/ai/equipment-scans` (cô lập dữ liệu) | Tạo `A` = POST bằng demo. Qua `db` chèn `P`: `INSERT INTO ai.equipment_scans (user_id, model_name, model_version) VALUES ('…04', 'yolov8_cls_gym', '1.0.0') RETURNING id`. Gọi GET bằng: (a) `auth_headers("power")`; (b) `auth_headers("newbie")`; (c) `auth_headers("admin")`; (d) `auth_headers("demo")` | Mọi ca `200`. (a) tập `id == {P}`. (b) và (c): `data == []`, `pagination == {next_cursor: null, has_more: false}`; admin cũng không thấy dữ liệu của người khác. (d) tập `id == {A}`, không có `P` |
| EQS-09 | `GET /api/v1/ai/equipment-scans` (lỗi tham số) | `auth_headers("demo")`, lần lượt: `limit=0`; `limit=101`; `limit=abc`; `cursor=!!!khong-phai-cursor`; `cursor=<encode_cursor({"foo": 1})>`; `cursor=<encode_cursor({"scanned_at": "abc", "id": "x"})>` | Mọi ca: `422`, `error.code = "validation_error"`; `details[].field` lần lượt chứa `limit`, `limit`, `limit`, `cursor`, `cursor`, `cursor`. Không ca nào `500` |
| EQS-10 | 2 endpoint, không đăng nhập / token sai | `fake_ai` trả `AI_OK([...])` hợp lệ. (a) Không gửi `Authorization`: `POST UP(PNG)` và `GET`. (b) `Authorization: Bearer khong-phai-jwt`: `POST UP(PNG)` và `GET` | Mọi ca: `401`, `error.code = "token_invalid"`, header `WWW-Authenticate: Bearer`. `len(fake_ai.calls) == 0`. Không có dòng mới |
| EQS-11 | 2 endpoint, thiếu permission (đối chứng có quyền) | (a) `auth_headers("editor")` (`content_editor` không có `ai:use`, theo `01_rbac.sql`): `POST UP(PNG)` và `GET`. (b) **Đối chứng:** `auth_headers("trainer")` (role `user` còn hạn, `content_editor` đã hết hạn): `POST UP(PNG)` với `AI_OK([{"dumbbell", 0.8}])`, rồi `GET` | (a) Cả 2: `403`, `error.code = "permission_denied"`; `len(fake_ai.calls) == 0`; không có dòng mới. (b) POST `201`; GET `200`, tập `id` == {id vừa tạo}. Qua `db`: dòng mới có `user_id = …16` |
| EQS-12 | `POST /api/v1/ai/equipment-scans` (không giữ dữ liệu khi lỗi sau khi AI trả kết quả) | `auth_headers("demo")`, `AI_OK([{"cable_crossover_machine", 0.9}])`. `monkeypatch` `app.services.catalog_service.list_exercises_for_ai_label` thành hàm ném `RuntimeError("boom")` | `500`, `error.code = "internal_error"`, message không chứa `"boom"`. Không có dòng mới trong `ai.equipment_scans` / `ai.equipment_scan_predictions` (ghi scan, ghi dự đoán và lấy gợi ý nằm trong cùng một transaction, chỉ `commit` khi xong) |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Phụ thuộc bắt buộc: module `exercise-wiki`.**
   - Module gọi `catalog_service.list_exercises_for_ai_label(db, ai_label, limit=20)`. Chữ ký và field trả về (`equipment_id, equipment_name, exercise_id, slug, exercise_name, difficulty_rank`) lấy theo `docs/features/exercise-wiki.md` mục 6 ý 12 và EXW-17. Căn cứ: ghi chú danh mục "gợi ý bài tập qua service của Catalog"; doc 05 §6.3 "gọi qua service của module kia".
   - Gọi qua module, không import tên hàm: `from app.services import catalog_service` rồi `catalog_service.list_exercises_for_ai_label(...)`, để EQS-03 và EQS-12 `monkeypatch` được.
   - Lúc soạn spec, `app/services/catalog_service.py` **chưa tồn tại** trong `backend/app/`. Nếu khi bắt đầu mà nhánh gốc vẫn chưa có hàm này, implementer **dừng lại và báo**. KHÔNG tự tạo `catalog_service.py`, và KHÔNG gọi `catalog.fn_exercises_for_ai_label` trực tiếp để thay thế.
2. **Quyền.**
   - Cả 2 endpoint dùng `Depends(require_permission("ai", "use"))`. Căn cứ: `01_rbac.sql` ("Dùng phân tích tư thế, đếm rep, nhận diện thiết bị"); doc 04 §2.2–§2.3.
   - `user_id` lấy từ token, không nhận từ request (doc 05 §2.6). GET luôn lọc `user_id = current.id`, kể cả với admin.
   - `description` Swagger ghi rõ quyền và các `error.code`: `validation_error`, `service_unavailable`, `token_invalid`, `permission_denied`, `internal_error`.
3. **Kiểm tra ảnh** (endpoint nhận `image: UploadFile = File(...)`; service kiểm tra theo thứ tự):
   1. thiếu file → Pydantic/FastAPI `422`, field `image`;
   2. `content_type` ∉ {`image/jpeg`, `image/png`} → `DataValidationError`, field `image`;
   3. đọc tối đa `10 MiB + 1` byte; rỗng hoặc > 10 MiB (10 485 760 byte) → `422`, field `image`;
   4. Pillow `Image.open(...).verify()` lỗi, hoặc `format ∉ {JPEG, PNG}` → `422`, field `image`.
   - Mọi kiểm tra ảnh chạy **trước** khi gọi AI.
   - Vượt kích thước dùng `422` chứ không dùng `413`, vì `413` không có trong bảng status của `Claude_api_respone.md` §4.
   - Hằng số giới hạn đặt trong module.
4. **Hợp đồng với AI service.** Đây là giả định của module, vì `ai-services/README.md` chưa có hợp đồng HTTP (doc 05 §1.3); cần AI team xác nhận ở Q2.
   - Request: `POST {AI_SERVICE_URL.rstrip('/')}/equipment-recognition/classify`, `multipart/form-data`, part `image` giữ nguyên bytes, tên file và content type.
   - Response `200` JSON: `{"model_name": str(1..50), "model_version": str(1..50), "latency_ms": int ≥ 0 | null, "predictions": [{"label": str(1..100), "confidence": 0..1}] (tối đa 20)}`. Kiểm tra bằng model Pydantic `AiClassifyResult`.
   - Client nằm ở `app/services/equipment_recognition_client.py`:
     - dùng `httpx.AsyncClient` (doc 05 §6.1), URL lấy từ `get_settings().AI_SERVICE_URL`;
     - timeout là hằng số module `10.0` giây (không thêm biến vào `config.py` vì đó là file core, Q8);
     - mọi `httpx.HTTPError`, status ≠ 200, JSON hỏng hoặc sai schema → `ServiceUnavailableError` với **một message chung** (vd "Dịch vụ nhận diện thiết bị tạm thời không khả dụng"), `details=[]`. Chi tiết chỉ ghi log server (Claude_api_respone §3).
   - Gọi AI **trước** khi ghi DB, nên AI lỗi thì không có dòng nào được ghi.
5. **Mã `service_unavailable` (503)** dùng cho AI service lỗi. Căn cứ: mã đã đăng ký ở §10, và `Claude_api_respone.md` §4 ghi "502/503 `service_unavailable`: Phụ thuộc bên ngoài lỗi". Dòng §10 hiện chỉ nêu ví dụ "(PostgreSQL, Redis)"; đề xuất bổ sung ở Q3.
6. **Ánh xạ nhãn → thiết bị.**
   - Chuẩn hoá nhãn `strip().lower()`, khớp `catalog.fn_exercises_for_ai_label` (`lower(btrim(...))`).
   - Tra một lần cho cả danh sách: `SELECT a.alias, eq.id FROM catalog.equipment_aliases a JOIN catalog.equipment eq ON eq.id = a.equipment_id AND eq.deleted_at IS NULL WHERE a.alias_type = 'ai_label' AND a.alias = ANY(:labels)`. Truy vấn này chỉ đọc, dùng `text()` trong `crud/equipment_scan.py`.
   - Căn cứ chọn cách này:
     - spec `exercise-wiki` chưa cung cấp hàm phân giải nhãn;
     - `fn_exercises_for_ai_label` không trả thiết bị nào không có bài tập;
     - doc 05 §6.3 chỉ cấm import crud/model chéo module **để sửa dữ liệu**;
     - view `ai.v_equipment_scan_results` của chính schema `ai` cũng đọc `catalog.equipment`;
     - tiền lệ `crud/workout.py`.
     - Muốn chuyển sang hàm của Catalog thì xem Q5.
   - Nhãn không ánh xạ được, hoặc thiết bị đã xoá mềm, thì bỏ qua (không lưu, không báo lỗi).
   - Nhiều nhãn ra cùng một thiết bị thì giữ `confidence` lớn nhất (PK `(scan_id, equipment_id)`).
   - Lưu tối đa **5** dự đoán có `confidence` cao nhất. Hoà thì `equipment_id` nhỏ hơn đứng trước, cùng thứ tự với view. "Top-k" theo data-dictionary; k = 5 là module tự chốt.
   - `confidence` lưu vào `numeric(5,4)`, response trả giá trị đọc lại từ DB (đã làm tròn).
7. **Top-1, tin cậy, gợi ý.**
   - `predicted_equipment_*`, `confidence`, `is_confident`, `feedback`, `corrected_equipment_id`, `resolved_equipment_id` đọc từ view `ai.v_equipment_scan_results`, không tự tính lại (doc 05 §2.2). Nhận `is_confident` qua `coalesce(is_confident, false)`.
   - `suggested_exercises` chỉ lấy khi `is_confident = true` (ngưỡng ≥ 0.60 của view). Khi đó gọi `catalog_service.list_exercises_for_ai_label` với **nhãn đã chuẩn hoá** ứng với thiết bị top-1, `limit=20`, giữ nguyên thứ tự hàm trả về. Ngược lại trả `[]` và không gọi Catalog (Q7).
8. **Transaction** (doc 05 §6.1): kiểm tra ảnh → gọi AI → phân giải nhãn → insert `equipment_scans` (`image_media_id = NULL`, `scanned_at` mặc định DB) → `flush` → insert predictions → đọc view và predictions → lấy gợi ý → **một lần `commit`** ở service → trả response. Lỗi ở bất kỳ bước nào thì không còn dòng nào (EQS-12).
9. **Response.**
   - KEYS-SCAN / KEYS-SUM như mục 5. `id` là UUID; ID thiết bị và bài tập là số nguyên (doc 05 §2.2, §2.4; CLAUDE.md §3).
   - `feedback` là `ScanFeedback | None`; `confidence` là `float | None`; thời gian ISO UTC hậu tố `Z`.
   - `predictions` sắp `confidence DESC, equipment_id ASC`.
   - Có `json_schema_extra` ví dụ máy kéo cáp đôi (`cable_crossover`, 0.9234, bài `cable-chest-fly`).
   - Không trả `user_id`, `image_media_id`.
10. **Danh sách.** Đọc view `ai.v_equipment_scan_results` với `WHERE user_id = :uid`. Keyset `(scanned_at DESC, id DESC)`, dùng `decode_keyset_cursor(cursor, "scanned_at")` và `build_page` (lấy `limit + 1`, không `COUNT(*)`). `limit` mặc định 20, `ge=1, le=100`. Không lọc thêm.
11. **201 + `Location`** theo Claude_api_respone §4: `/api/v1/ai/equipment-scans/{id}`. Route chi tiết chưa làm (Q1), `Location` vẫn là URI định danh, giống cách `posture-correction` đã chốt.
12. **Chỉ dùng mã đã đăng ký ở §10:** `validation_error`, `service_unavailable`, `permission_denied`, `token_invalid` (do `get_current_user` trả), `internal_error` (handler chung). Không dùng `equipment_scan_not_found` hay mã nào chưa đăng ký.
13. **Công nghệ.** "Mô tả dự án" nhắc Golang/Java và MongoDB full-text search. Dự án đã chốt FastAPI + PostgreSQL; ánh xạ nhãn dùng `equipment_aliases` và `fn_exercises_for_ai_label` (CLAUDE.md §3: DB thắng; design-overview §8).
14. **Test.** Không sửa `tests/conftest.py`; fixture `fake_ai`, hàm sinh ảnh và helper tra id đặt trong file test của module. Không gọi mạng thật. Dữ liệu `ai.*` tạo qua API hoặc `db` trong transaction rollback.
15. **Không thêm thư viện** (`python-multipart`, `httpx`, `Pillow` đã có). Không sửa file core, trừ dòng import và một dòng `include_router` trong `router.py`. Nếu thấy bắt buộc phải sửa core hoặc file của module khác thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Câu hỏi mở: cần đăng ký mã `equipment_scan_not_found` ở §10 (đề xuất status 404) cho `GET /api/v1/ai/equipment-scans/{id}` và endpoint phản hồi kết quả `POST /api/v1/ai/equipment-scans/{id}/feedback` (ghi `feedback`, `feedback_at`, `corrected_equipment_id` để fine-tune). Lần quét không tồn tại hoặc của user khác đều trả 404. Chưa có trả lời thì 2 route này nằm ngoài phạm vi.
- **Q2.** AI team xác nhận hợp đồng HTTP ở mục 6 ý 4 (đường dẫn `/equipment-recognition/classify`, part `image`, schema response, giới hạn 20 nhãn) và ghi vào `ai-services/README.md`.
- **Q3.** Đề xuất sửa dòng `service_unavailable` ở `Claude_api_respone.md` §10 thành "Phụ thuộc bắt buộc (PostgreSQL, Redis, AI service) không kết nối được hoặc trả dữ liệu sai", để khớp §4 và quyết định ở mục 6 ý 5. Có tách `502` cho trường hợp AI trả dữ liệu sai không?
- **Q4.** Có lưu ảnh quét (`image_media_id`) để fine-tune không? Nếu có thì cần luồng upload của `/media` (module `progress-gallery`), sự đồng ý của user vì quyền riêng tư ("có thể không lưu vì quyền riêng tư" ở COMMENT cột), và chính sách xoá.
- **Q5.** Module Catalog có muốn cung cấp hàm `catalog_service.resolve_ai_labels(db, labels)` để thay truy vấn chỉ đọc `catalog.equipment_aliases` của module này (mục 6 ý 6) không?
- **Q6.** Kịch bản yêu cầu bài gợi ý "kèm ảnh GIF". `fn_exercises_for_ai_label` không trả media. Có mở rộng hàm service của Catalog để trả `thumbnail_media_id`/GIF không, hay client gọi `GET /api/v1/exercises/{id}`? Việc này còn phụ thuộc cách sinh URL media (Q3 của `exercise-wiki`).
- **Q7.** Xác nhận ngưỡng: chỉ gợi ý bài khi `is_confident` (≥ 0.60, theo view). Khi không đủ tin cậy, có gợi ý bài theo top-1 kèm cảnh báo, hoặc theo cả top-3, không?
- **Q8.** Có thêm biến `AI_EQUIPMENT_TIMEOUT_SECONDS` vào `app/core/config.py` và `.env.example` (file core, Core owner) không? Hiện timeout là hằng số 10 giây trong module.
- **Q9.** Có cần rate limit riêng cho `POST /ai/equipment-scans` (`rate_limit_exceeded`, 429) để chống spam gọi GPU không?
- **Q10.** Có hỗ trợ ảnh HEIC (iPhone) hoặc WebP không? Hiện chỉ nhận JPEG/PNG; client cần chuyển định dạng trước khi gửi.

---
module: ai-recovery-predict
branch: feat/add-recovery-predict-heuristic
commit_scope: ai-recovery
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: AI dự đoán phục hồi cơ (heuristic-v1): `POST /recovery/predict` của ai-services

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.
> **Cập nhật 11/12/2026:** thuật toán (mục 6 ý 5, 6) và giá trị mong đợi theo `heuristic-v1` đã được thay bằng `heuristic-v2` trong [`ai-recovery-base-v2.md`](ai-recovery-base-v2.md). Q1, Q2, Q5 được trả lời ở đó.

## 1. Mục tiêu

Module làm phần AI service cho **chức năng số 2 (Workout Routine, kiểm soát nhóm cơ để nghỉ)**, bước 3 "Xử lý dự đoán phục hồi" trong "Mô tả dự án": "Đưa khối lượng vận động qua AI để tính toán tốc độ hồi phục… Đếm ngược thời gian nghỉ cần thiết cho cơ ngực (vd: 48-72h)".

Luồng xử lý:
- Backend gửi tải tập theo nhóm cơ của một buổi. Dữ liệu lấy từ `training.v_session_muscle_load`, cộng thêm `catalog.muscle_groups.base_recovery_hours`.
- AI service trả về cho từng nhóm cơ: mức mệt `fatigue_score` (0–100) và thời điểm hồi phục hoàn toàn `recovered_at`.
- Backend lưu kết quả vào `training.recovery_predictions`. Heatmap (bước 1) và cảnh báo xếp lịch (bước 4) đọc từ bảng này.

Phiên bản này là thuật toán **tất định** `heuristic-v1`, dùng tạm thay cho model PyTorch. Model PyTorch là hướng phát triển sau (`ai-services/README.md`, mục "Model dự kiến").

Hiện trạng code (đã kiểm tra):
- **Đã có** (module `ai-core`, PR #27, `status: done`):
  - `app/main.py`: `create_app()`, middleware `X-Request-ID`, đăng ký handler lỗi.
  - `app/core/errors.py`:
    - `AppError`, `BadRequestError`, `ServiceUnavailableError`;
    - lỗi validation trả `422 validation_error`, `details[].field` là đường dẫn đã bỏ tiền tố `body` (vd `muscle_loads.0.avg_rpe`);
    - lỗi framework trả `http_<status>`, lỗi bất ngờ trả `500 internal_error`.
  - `app/core/models.py`: `registry` với `register(key, required=True)`, `mark_ready(key, version)`, `is_ready()`, `versions()`.
  - `app/contracts.py`: `MuscleLoad`, `RecoveryPredictionInput` (`trained_at: AwareDatetime`), `PredictedRecovery` (`fatigue_score` 0–100, `recovered_at` có múi giờ), `RecoveryPredictionOutput` (`model_version` 1–50 ký tự).
  - `app/api/router.py`: hiện chỉ include `health`. `app/api/health.py`: `GET /health`.
  - `tests/conftest.py`: fixture `client` (`TestClient(create_app())` trong `with`) và fixture autouse `clean_registry` (registry trống ở đầu mỗi test). `pytest.ini` đã đăng ký marker `tc`.
  - Test sẵn có: `test_health.py`, `test_errors.py`, `test_contracts.py`.
- **Phía backend đã có bên gọi:**
  - `backend/app/services/recovery_ai_client.py` gọi `POST {AI_SERVICE_URL}/recovery/predict`, timeout 10 giây, validate response bằng `RecoveryPredictionOutput`.
  - `recovery_service._ensure_known_muscles` từ chối response có `muscle_group_id` trùng hoặc không có trong tải đã gửi.
- **Chưa có:** package `app/recovery/`, route `/recovery/predict`, việc đăng ký model `recovery` vào registry.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/recovery/predict` | Nhận `RecoveryPredictionInput` (06 §2.3), tính `heuristic-v1` cho từng phần tử `muscle_loads`, trả `200` + `RecoveryPredictionOutput` (`model_version = "heuristic-v1"`) | Không xác thực (API nội bộ, 06 §2) |

- Đường dẫn **không** có tiền tố `/api/v1`, theo 06-ai-contracts §2 (API nội bộ, chỉ mở trong mạng docker/Tailscale).
- DB: không dùng. AI service không truy cập PostgreSQL (06 §1), nên `db_schemas` rỗng.

**Layout** (theo `ai-services/README.md`, mục "Cấu trúc"):
- Tạo mới:
  - `ai-services/app/recovery/__init__.py`;
  - `ai-services/app/recovery/schemas.py`: `MuscleLoadRequest`, `RecoveryPredictRequest` (validate đầu vào, mục 6 ý 4);
  - `ai-services/app/recovery/heuristic.py`:
    - hằng số `MODEL_KEY = "recovery"`, `MODEL_VERSION = "heuristic-v1"` và các hằng số thuật toán (mục 6 ý 5);
    - hàm `predict_recovery(request: RecoveryPredictRequest) -> RecoveryPredictionOutput` (hàm thuần);
    - hàm `register_recovery_model() -> None`;
  - `ai-services/app/recovery/router.py`: `router = APIRouter(tags=["Recovery"])`, route `POST /recovery/predict`, và lời gọi đăng ký model lúc import (mục 6 ý 7);
  - test: `ai-services/tests/test_recovery_api.py` (qua HTTP, fixture `client`) và `ai-services/tests/test_recovery_heuristic.py` (unit).
- Sửa: `ai-services/app/api/router.py`. File này không phải core (`targets.py`). Chỉ thêm đúng 1 dòng import (`from app.recovery import router as recovery`) và 1 dòng `api_router.include_router(recovery.router)`, đặt sau `health` theo thứ tự chữ cái.

**Dùng lại, không viết lại:**
- `app.contracts`: `RecoveryPredictionOutput`, `PredictedRecovery` (dùng làm `response_model` và kiểu trả về), `MuscleLoad`, `RecoveryPredictionInput` (để đối chiếu tập field).
- `app.core.models.registry`.
- `app.core.errors.AppError` nếu cần tự ném lỗi `422 validation_error`.
- Fixture `client`, `clean_registry` trong `tests/conftest.py`.

## 3. Ngoài phạm vi

- Model PyTorch, huấn luyện, cá nhân hoá theo lịch sử tải hoặc `muscle_soreness_reports` (Q5).
- `/equipment-recognition/classify` (module `ai-equipment-classify`) và worker video (module `ai-video-worker`).
- Code backend. `recovery_ai_client.py` và `recovery_service.py` đã có, không sửa.
- Xác thực cho API nội bộ (06 §2: "Không có xác thực").
- Trả `400 bad_request` cho JSON hỏng. Handler core hiện trả `422` (Q4), không sửa core.
- **Không sửa:**
  - file core: `app/core/*`, `app/main.py`, `app/contracts.py`, `tests/conftest.py`;
  - test có sẵn: `test_health.py`, `test_errors.py`, `test_contracts.py`. Các test này PHẢI pass nguyên trạng;
  - `requirements*.txt`;
  - `docs/` (kể cả ví dụ số trong 06 §2.3, xem Q2).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 2 Workout Routine (bước 2, 3; ví dụ ngực 48–72 giờ).
- `docs/architecture/06-ai-contracts.md`: §1, §2.1, §2.2, §2.3, §4, §5 (checklist).
- `ai-services/README.md`: cấu trúc, quy tắc, đăng ký model vào registry, lệnh test/lint.
- `docs/architecture/Claude_api_respone.md`: §3 (format lỗi), §4 (POST hành động → 200), §10 (mã đã đăng ký).
- `docs/guides/coding-standards.md` (toàn bộ): hàm ≤ 40 dòng, ≤ 4 tham số, không log dữ liệu cá nhân.
- `AGENT_RESOURCES.md`:
  - §2: volume và số set mỗi nhóm cơ, căn cứ cho hằng số ở mục 6 ý 5;
  - §4: chỉ để biết, không áp dụng vì là phần AI tư thế.
- Code: toàn bộ `ai-services/app/` và `ai-services/tests/`. Ở backend: `backend/app/schemas/recovery.py`, `backend/app/services/recovery_ai_client.py`, `backend/app/services/recovery_service.py` (`_ensure_known_muscles`).
- SQL (để hiểu giới hạn đầu vào):
  - `database/postgresql/schemas/04_catalog.sql`: `ck_muscle_groups_recovery_hours` (12–168), `ck_exercise_muscles_activation`;
  - `database/postgresql/schemas/06_training.sql`: `ck_exercise_sets_rpe` (1–10), `ck_recovery_predictions_fatigue`, `fatigue_score numeric(5,2)`;
  - `database/postgresql/views/02_training.sql`: `v_session_muscle_load`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Cách test:**
  - test HTTP dùng fixture `client` (`TestClient`), test unit gọi thẳng hàm. Không DB, không gọi mạng, không cần GPU hay trọng số;
  - heuristic là hàm thuần, chạy nhanh, nên test dùng thẳng, không cần model giả;
  - registry luôn trống ở đầu mỗi test (fixture `clean_registry`).
- **`T0`** = `"2026-11-27T01:00:00Z"`.
- **`BODY(loads, trained_at=T0)`** = `{"session_id": "7c1e9a52-3b8d-4f60-a2e4-9d5b1c7f3a10", "user_id": "00000000-0000-0000-0000-000000000003", "trained_at": trained_at, "muscle_loads": loads}`. Đây là UUID giả lập lấy từ ví dụ 06 §2.3.
- **`L(id, eff, vol, rpe, base)`** = `{"muscle_group_id": id, "direct_sets": 4, "effective_sets": eff, "total_reps": 40, "weighted_volume_kg": vol, "avg_rpe": rpe, "base_recovery_hours": base}`. `rpe` có thể là `null`.
- **`DOC`** = `RECOVERY_INPUT` trong `tests/test_contracts.py` (ví dụ 06 §2.3) = `BODY([L(1, 5.5, 2400.0, 8.0, 72)])`.
- **`MULTI`** = `BODY([L(13, 4.0, 2000.0, 8.0, 60), L(1, 2.4, 1800.0, null, 60), L(7, 12.0, 6000.0, 10.0, 72), L(20, 0.5, 10000.0, 8.0, 48), L(22, 0.0, 0.0, 8.0, 36)])`.
- **OK-BODY** (response thành công):
  - body có đúng 2 key `model_version`, `predictions`; mỗi phần tử có đúng 3 key `muscle_group_id`, `fatigue_score`, `recovered_at`;
  - `RecoveryPredictionOutput.model_validate(body)` không lỗi;
  - mọi `recovered_at` kết thúc bằng `Z`.
- **ERR** (response lỗi):
  - body có đúng 1 key `error`, gồm đúng 4 key `code`, `message`, `details` (list), `request_id`;
  - gửi header `X-Request-ID` thì `error.request_id` và header phản hồi bằng đúng giá trị đã gửi;
  - body không chứa `Traceback`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AIRP-01 | `POST /recovery/predict` (ví dụ hợp đồng) | Gửi `DOC` kèm header `X-Request-ID: req_airp0001` | `200`; header `X-Request-ID == "req_airp0001"`; body `== {"model_version": "heuristic-v1", "predictions": [{"muscle_group_id": 1, "fatigue_score": 67.0, "recovered_at": "2026-11-30T13:14:24Z"}]}`, gồm 55,0 điểm hiệp + 12,0 điểm volume, phục hồi 72 × 1,17 = 84,24 giờ; thỏa OK-BODY |
| AIRP-02 | `POST /recovery/predict` (nhiều nhóm cơ) | Gửi `MULTI` | `200`; `model_version == "heuristic-v1"`; đúng 5 phần tử, `muscle_group_id` theo đúng thứ tự gửi `[13, 1, 7, 20, 22]`. Cặp (`fatigue_score`, `recovered_at`) lần lượt: (50.0, `"2026-11-29T13:00:00Z"`); (30.0, `"2026-11-29T01:00:00Z"`, `avg_rpe` null nên dùng RPE 7); (100.0, `"2026-12-01T13:00:00Z"`, chặn trần 100); (25.0, `"2026-11-28T13:00:00Z"`, điểm volume chặn ở 20); (0.0, `"2026-11-27T19:00:00Z"`). Thỏa OK-BODY |
| AIRP-03 | `POST /recovery/predict` (ảnh hưởng RPE, field không dùng) | Mỗi ca gửi `BODY` với 1 phần tử: (a) `L(13, 4.0, 0.0, 6.0, 60)`; (b) `L(13, 4.0, 0.0, 10.0, 60)`; (c) `L(13, 4.0, 0.0, null, 60)`; (d) `L(13, 4.0, 2000.0, 8.0, 60)` nhưng `direct_sets = 1`, `total_reps = 0`; (e) như (d) nhưng `direct_sets = 30`, `total_reps = 500` | (a) `fatigue_score == 30.0`, `recovered_at == "2026-11-29T01:00:00Z"`. (b) `50.0`, `"2026-11-29T13:00:00Z"`. (c) `35.0`, `"2026-11-29T04:00:00Z"`. (d) và (e) đều `50.0`, `"2026-11-29T13:00:00Z"`, vì `heuristic-v1` không dùng `direct_sets`, `total_reps` |
| AIRP-04 | `POST /recovery/predict` (múi giờ, không phụ thuộc đồng hồ) | Tải `[L(13, 4.0, 2000.0, 8.0, 60)]`, lần lượt `trained_at` = (a) `"2026-11-27T08:00:00+07:00"`; (b) `"2026-11-27T01:00:00-05:00"`; (c) `"2020-01-01T00:00:00Z"` | Cả 3 ca `200`, `fatigue_score == 50.0`. `recovered_at`: (a) `"2026-11-29T13:00:00Z"`; (b) `"2026-11-29T18:00:00Z"`; (c) `"2020-01-03T12:00:00Z"`, tức tính từ `trained_at` chứ không từ giờ hiện tại. Mọi `recovered_at` là UTC và kết thúc bằng `Z` |
| AIRP-05 | `POST /recovery/predict` và `predict_recovery` (tất định) | (a) Gửi `MULTI` 2 lần. (b) Gọi `app.recovery.heuristic.predict_recovery(RecoveryPredictRequest.model_validate(MULTI))` 2 lần | (a) Cả hai `200`, `res.content` giống hệt nhau từng byte. (b) Hai kết quả là `RecoveryPredictionOutput` và bằng nhau (`==`); `model_dump(mode="json")` bằng body của (a) |
| AIRP-06 | `POST /recovery/predict` (rỗng, field thừa) | (a) `BODY([])`. (b) `DOC` thêm `"note": "x"` ở gốc và `"source": "manual"` trong phần tử tải | (a) `200`, body `== {"model_version": "heuristic-v1", "predictions": []}`. (b) `200`, body bằng đúng body của AIRP-01 (field thừa bị bỏ qua) |
| AIRP-07 | `POST /recovery/predict` (lỗi cấu trúc) | Header `X-Request-ID: req_airp0007`. Lần lượt: (1) `DOC` bỏ `trained_at`; (2) `trained_at = "2026-11-27T01:00:00"` (không múi giờ); (3) `session_id = "abc"`; (4) bỏ `user_id`; (5) bỏ `muscle_loads`; (6) phần tử tải bỏ `base_recovery_hours`; (7) phần tử tải bỏ key `avg_rpe` (key bắt buộc, giá trị được phép `null`); (8) không gửi body. Sau cùng: (9) `GET /recovery/predict` | Ca (1)–(8): `422`, `error.code = "validation_error"`, thỏa ERR với `error.request_id == "req_airp0007"`, `details` không rỗng. `details[].field` của ca (1)–(7) chứa lần lượt `trained_at`, `trained_at`, `session_id`, `user_id`, `muscle_loads`, `muscle_loads.0.base_recovery_hours`, `muscle_loads.0.avg_rpe`; ca (8) chỉ kiểm status và mã lỗi. Ca (9): `405`, `error.code = "http_405"` |
| AIRP-08 | `POST /recovery/predict` (giới hạn giá trị theo DB) | (a) Mỗi ca đổi đúng 1 field của phần tử tải trong `DOC`: (1) `base_recovery_hours = 11`; (2) `base_recovery_hours = 169`; (3) `avg_rpe = 0.5`; (4) `avg_rpe = 10.5`; (5) `effective_sets = -0.1`; (6) `weighted_volume_kg = -1`; (7) `direct_sets = -1`; (8) `total_reps = -1`; (9) `muscle_group_id = 0`. (b) Giá trị biên hợp lệ: `BODY([L(2, 0.0, 0.0, 1.0, 12), L(3, 0.0, 0.0, 10.0, 168)])`, cả hai phần tử có `direct_sets = 0` và `total_reps = 0` | (a) Mọi ca: `422`, `error.code = "validation_error"`, thỏa ERR; `details[].field` chứa `muscle_loads.0.<field vừa đổi>`. (b) `200`; `predictions == [{"muscle_group_id": 2, "fatigue_score": 0.0, "recovered_at": "2026-11-27T07:00:00Z"}, {"muscle_group_id": 3, "fatigue_score": 0.0, "recovered_at": "2026-11-30T13:00:00Z"}]` |
| AIRP-09 | `POST /recovery/predict` (số không hữu hạn, trùng nhóm cơ, tràn thời gian) | Gửi JSON thô (`content=`, header `Content-Type: application/json`): (1) `DOC` với `"effective_sets": NaN`; (2) `DOC` với `"weighted_volume_kg": Infinity`. Gửi JSON thường: (3) `BODY([L(1, 4.0, 2000.0, 8.0, 60), L(1, 2.0, 0.0, 8.0, 60)])`; (4) `DOC` với `trained_at = "9999-12-31T23:00:00Z"` | Mọi ca: `422`, `error.code = "validation_error"`, thỏa ERR, không ca nào `500`. `details[].field` chứa lần lượt `muscle_loads.0.effective_sets`, `muscle_loads.0.weighted_volume_kg`, `muscle_loads`, `trained_at` |
| AIRP-10 | `app.recovery.heuristic.predict_recovery` (unit, tính chất) | Lưới tổ hợp: `effective_sets` ∈ {0, 0.5, 3, 8, 12, 40}, `weighted_volume_kg` ∈ {0, 500, 4000, 100000}, `avg_rpe` ∈ {null, 1.0, 6.5, 10.0}, `base_recovery_hours` ∈ {12, 60, 168}, `trained_at = T0`. Mỗi tổ hợp gọi `predict_recovery` với 1 phần tử tải | Với mọi tổ hợp: (1) `0 <= fatigue_score <= 100` và `round(fatigue_score, 1) == fatigue_score`; (2) `T0 + 0,5 × base giờ <= recovered_at <= T0 + 1,5 × base giờ`; (3) `recovered_at.utcoffset() == timedelta(0)`. Giữ nguyên các field khác: (4) tăng `effective_sets` hoặc `weighted_volume_kg` thì `fatigue_score` không giảm; (5) tăng `avg_rpe` theo thứ tự 1.0 < 6.5 < 10.0 thì `fatigue_score` không giảm. (6) Cùng `base_recovery_hours`, `fatigue_score` lớn hơn thì `recovered_at` không sớm hơn |
| AIRP-11 | Sổ đăng ký model và `GET /health` | Registry trống. (a) Gọi `register_recovery_model()` 2 lần. (b) Sau đó gọi `GET /health` | (a) `registry.versions() == {"recovery": "heuristic-v1"}` và `registry.models["recovery"].required is True`; lần gọi thứ 2 không đổi gì. (b) `200`, `status == "ok"`, `models == {"recovery": "heuristic-v1"}` |
| AIRP-12 | Đăng ký khi khởi động; endpoint không phụ thuộc registry | (a) Chạy tiến trình Python mới: `subprocess.run([sys.executable, "-c", "import json, app.main; from app.core.models import registry; print(json.dumps(registry.versions()))"], cwd=<thư mục ai-services>, capture_output=True, text=True, timeout=60, check=True)`. (b) Trong test thường, registry trống và không gọi `register_recovery_model()`: gửi `POST /recovery/predict` với `DOC` | (a) Dòng cuối của stdout parse ra JSON có `"recovery": "heuristic-v1"`. (b) `200`, `model_version == "heuristic-v1"` (heuristic không cần nạp nên không bao giờ trả `503`) |
| AIRP-13 | Khớp hợp đồng 06 §2.3 | (a) So tập field của model module với model trong `app/contracts.py`. (b) Gọi `GET /openapi.json`. (c) Kiểm lại body thành công của AIRP-01, 02, 03, 04, 06(a), 08(b) (test tham số hoá) | (a) `set(MuscleLoadRequest.model_fields) == set(MuscleLoad.model_fields)` và `set(RecoveryPredictRequest.model_fields) == set(RecoveryPredictionInput.model_fields)`; `DOC` và `MULTI` hợp lệ với cả `RecoveryPredictRequest` lẫn `RecoveryPredictionInput`. (b) `200`; `paths` có `"/recovery/predict"` với method `post`; không path nào bắt đầu bằng `/api/v1`. (c) Mọi body thỏa OK-BODY; tập `muscle_group_id` trả về bằng đúng tập đã gửi, không trùng |
| AIRP-14 | Log không lộ dữ liệu | `caplog.set_level(logging.DEBUG)`; gửi `MULTI` (thành công), rồi gửi `DOC` với `avg_rpe = 10.5` (lỗi 422) | Cả `getMessage()` lẫn `args` của mọi bản ghi trong `caplog.records` đều không chứa chuỗi `"00000000-0000-0000-0000-000000000003"` (`user_id`) |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Xác thực, tiền tố.**
   - Route là `/recovery/predict`, không có `/api/v1`, không xác thực (06 §2: "API nội bộ… Không có xác thực").
   - Vì vậy không có TC "không đăng nhập → 401" và "thiếu permission → 403". Quy tắc ở doc 05 §10 chỉ áp dụng cho endpoint cần đăng nhập.
2. **Status và body.**
   - Đây là POST hành động: trả `200` và `RecoveryPredictionOutput` trả thẳng (Claude_api_respone §4; 06 §2.1).
   - Route khai báo `response_model=RecoveryPredictionOutput`, `status_code=200`. Handler mỏng, chỉ gọi `predict_recovery`.
3. **Mã lỗi.**
   - Module chỉ tự sinh `422 validation_error`.
   - `http_405`, `internal_error` do handler core sinh.
   - Không dùng `service_unavailable`: heuristic không phải nạp model nên luôn sẵn sàng (06 §2.1 chỉ dùng `503` khi model chưa nạp xong).
   - Không có mã mới nào cần đăng ký.
4. **Validate đầu vào.**
   - Tên field và tính bắt buộc giống hệt `app/contracts.py`: `avg_rpe` là key bắt buộc, được phép `null`; `trained_at` phải có múi giờ.
   - Giới hạn giá trị lấy theo CHECK của DB, nên mọi tải backend có thể gửi đều hợp lệ. Không đổi tên hay kiểu field nên không đổi hợp đồng; 06 §2.1 cho phép trả `422`.
   - Bảng giới hạn:

     | Field | Giới hạn | Căn cứ |
     |---|---|---|
     | `muscle_group_id` | số nguyên 1–32767 | smallint của `catalog.muscle_groups.id` |
     | `direct_sets`, `total_reps` | số nguyên ≥ 0 | — |
     | `effective_sets`, `weighted_volume_kg` | số thực hữu hạn ≥ 0 | — |
     | `avg_rpe` | `null`, hoặc số thực hữu hạn 1–10 | `ck_exercise_sets_rpe` |
     | `base_recovery_hours` | số nguyên 12–168 | `ck_muscle_groups_recovery_hours` |

   - `muscle_loads` được phép rỗng, nhưng `muscle_group_id` không được trùng. Lý do: 06 §2.3 yêu cầu "một phần tử cho mỗi `muscle_group_id`", và backend `_ensure_known_muscles` từ chối id trùng.
   - `trained_at` phải đổi được sang UTC, và `trained_at + 252 giờ` (1,5 × 168) phải biểu diễn được bằng `datetime`. Nếu không, trả lỗi gắn field `trained_at` thay vì để `OverflowError` thành `500`.
   - Cách làm gợi ý (`app/recovery/schemas.py`):
     - `MuscleLoadRequest`, `RecoveryPredictRequest` là model **độc lập**, không kế thừa model trong contracts. Ghi đè `list[MuscleLoad]` bằng list kiểu con sẽ bị mypy báo lỗi.
     - Dùng `Field(..., ge=…, le=…, allow_inf_nan=False)`.
     - Kiểm tra trùng nhóm cơ bằng `field_validator("muscle_loads")`, để `details[].field == "muscle_loads"`. `model_validator` sẽ cho `field = null`.
     - Kiểm tra tràn thời gian bằng `field_validator("trained_at")`.
     - Field thừa bị bỏ qua (mặc định của Pydantic).
   - `session_id`, `user_id` chỉ nhận vào để khớp hợp đồng, không dùng khi tính.
5. **Thuật toán `heuristic-v1`** (giả định tự chốt, xem Q1). Mỗi phần tử tải tính độc lập. Hằng số đặt tên trong `heuristic.py`:
   1. `rpe = avg_rpe` nếu khác `null`, ngược lại dùng `DEFAULT_RPE = 7.0`.
   2. `set_points = POINTS_PER_EFFECTIVE_SET * effective_sets * rpe / REFERENCE_RPE`, với `POINTS_PER_EFFECTIVE_SET = 10.0`, `REFERENCE_RPE = 8.0`.
   3. `volume_points = min(weighted_volume_kg / VOLUME_KG_PER_POINT, MAX_VOLUME_POINTS)`, với `VOLUME_KG_PER_POINT = 200.0`, `MAX_VOLUME_POINTS = 20.0`.
   4. `fatigue_score = round(min(set_points + volume_points, 100.0), 1)`.
   5. `recovery_hours = base_recovery_hours * (0.5 + fatigue_score / 100)`. Bước này dùng `fatigue_score` **đã làm tròn**.
   6. `recovered_at = trained_at.astimezone(timezone.utc) + timedelta(seconds=round(recovery_hours * 3600))`.

   Căn cứ:
   - RPE 8 tương ứng còn khoảng 2 rep (RIR ≈ 10 − RPE, COMMENT `training.exercise_sets.rpe`), được chọn làm mốc "hiệp hiệu quả". Mệt tăng tỷ lệ thuận với RPE. Không ghi RPE thì giả định mức vừa là 7.
   - `effective_sets` đã nhân `activation_ratio` (view `v_session_muscle_load`). 10 điểm cho mỗi hiệp hiệu quả nghĩa là khoảng 10 hiệp cho một nhóm cơ trong một buổi thì đạt mệt tối đa. AGENT_RESOURCES §2 ghi phì đại cần khoảng 10 set/nhóm cơ/**tuần**, nên dồn cả tuần vào một buổi là mức tối đa.
   - Volume chỉ cộng thêm và bị chặn ở 20 điểm, vì volume tuyệt đối phụ thuộc sức mạnh từng người. Dù vậy "Mô tả dự án" bước 2–3 yêu cầu đưa volume vào AI.
   - `fatigue_score = 50` cho đúng `base_recovery_hours`, tức "thời gian phục hồi tham chiếu" (COMMENT `catalog.muscle_groups.base_recovery_hours`). Khoảng phục hồi là 0,5–1,5 × base, tức 6–252 giờ. Với ngực (base 60), mức mệt 30–70 cho 48–72 giờ, khớp ví dụ "48-72h" của "Mô tả dự án".
   - Làm tròn tới giây: vì `fatigue_score` có 1 chữ số thập phân và base là số nguyên, phần lẻ của `recovery_hours * 3600` luôn là bội của 0,2 giây. Không bao giờ có ca .5, nên kết quả không phụ thuộc thứ tự phép tính. Đầu vào trong các TC đã chọn để `fatigue_score` không rơi vào ca làm tròn .x5.
   - `predictions` giữ đúng thứ tự `muscle_loads`. Thời gian luôn trả theo UTC, hậu tố `Z` (06 §1).
   - Ví dụ: `DOC` cho 67.0 và `+84,24 giờ`; số trong ví dụ 06 §2.3 chỉ là minh hoạ (Q2).
6. **`direct_sets`, `total_reps`** được nhận và validate nhưng `heuristic-v1` không dùng. Lý do: `effective_sets` đã phản ánh số hiệp theo mức kích hoạt, còn số rep đã nằm trong `weighted_volume_kg`. Hai field này để dành cho model PyTorch. AIRP-03 khoá hành vi này.
7. **Sổ đăng ký model.**
   - Key `recovery`, version `heuristic-v1`, `required=True`.
   - `register_recovery_model()` gọi `registry.register(MODEL_KEY)` rồi `registry.mark_ready(MODEL_KEY, MODEL_VERSION)`. Hàm idempotent.
   - Hàm được gọi **lúc import** `app/recovery/router.py`. Lý do:
     - `main.py` là file core nên không thêm startup hook ở đó được;
     - không dùng `on_startup`/`lifespan` của router: fixture `client` chạy startup **sau** `clean_registry`, nên `test_health_without_models_returns_ok` (đang kỳ vọng `models == {}`) sẽ trượt;
     - đăng ký lúc import thì tiến trình thật có `recovery` ngay khi chạy `uvicorn app.main:app` (kiểm ở AIRP-12a), còn test vẫn bắt đầu với registry trống.
   - Heuristic không nạp gì, nên đăng ký xong là sẵn sàng ngay. Endpoint không đọc registry (AIRP-12b).
8. **Tất định:** không dùng giờ hiện tại, số ngẫu nhiên hay trạng thái giữa các request (06 §2.3).
9. **Log:**
   - KHÔNG log `user_id` hay toàn bộ payload (06 §5; coding-standards §4).
   - Nếu cần thì chỉ log ở mức DEBUG: số phần tử `muscle_loads` và `model_version`.
10. **Tương thích backend:** response thỏa các điều kiện mà backend kiểm tra:
    - `PredictedRecoverySchema`: `fatigue_score` trong [0, 100], `recovered_at` có múi giờ;
    - `_ensure_known_muscles`: mỗi nhóm cơ một lần, đúng tập đã gửi;
    - CHECK `ck_recovery_predictions_fatigue` và kiểu `numeric(5,2)` (1 chữ số thập phân là vừa);
    - `recovered_at >= trained_at` (luôn đúng, vì tối thiểu là +6 giờ).
11. **Không thêm thư viện:** `fastapi`, `pydantic` đã có trong `requirements.txt`. **Không sửa core:** chỉ thêm 2 dòng vào `app/api/router.py`. Nếu thấy bắt buộc phải sửa core thì dừng lại và báo.
12. **Test:**
    - Đặt tên test theo doc 05 §10: `test_<hành_động>_<điều_kiện>_<kết_quả>`.
    - Helper đặt trong file test; không sửa `tests/conftest.py` hay test sẵn có.
    - AIRP-12a cần `cwd` là thư mục gốc `ai-services` (`Path(__file__).resolve().parents[1]`), để `import app.main` chạy được trong tiến trình con.

**Câu hỏi mở (gửi nhóm; không chặn flow, flow làm theo quyết định ở trên):**

- **Q1.** Nhóm xác nhận công thức và hằng số của `heuristic-v1` (mục 6 ý 5). Đây là heuristic tạm, căn cứ là các mốc ở AGENT_RESOURCES §2 và `base_recovery_hours`, chưa có số liệu đo thực tế. Sau khi merge, nếu đổi công thức thì PHẢI đổi `model_version` (vd `heuristic-v2`), vì `model_version` nằm trong khoá chính của `training.recovery_predictions`.
- **Q2.** Ví dụ số ở 06 §2.3 (`fatigue_score` 80.0, `+60 giờ`) không khớp `heuristic-v1`: cùng input đó, thuật toán cho 67.0 và `"2026-11-30T13:14:24Z"`. Đề xuất sửa ví dụ trong `06-ai-contracts.md` cho khớp (theo CLAUDE.md §5), hoặc ghi rõ đó chỉ là minh hoạ. `docs/` là file bảo vệ nên module không tự sửa.
- **Q3.** Đề xuất ghi các giới hạn đầu vào ở mục 6 ý 4 vào 06 §2.3, để backend và AI service cùng một nguồn.
- **Q4.** JSON hỏng hiện trả `422 validation_error`, vì handler core của ai-services nhận lỗi parse JSON như lỗi validation. Claude_api_respone §4 lại gợi ý `400 bad_request` cho "JSON hỏng". Nhóm có muốn sửa handler core (thuộc `ai-core`) không? Module này không viết TC cho trường hợp đó.
- **Q5.** "Mô tả dự án" bước 3 nói "cá nhân hoá", và design-overview ghi đầu vào là "`v_session_muscle_load` (+ lịch sử, `muscle_soreness_reports`)". Hợp đồng hiện tại không gửi lịch sử, nên `heuristic-v1` không cá nhân hoá. Khi làm model PyTorch, cần mở rộng hợp đồng 06 §2.3 (thêm field là thay đổi không phá vỡ tương thích, doc 05 §1.2).

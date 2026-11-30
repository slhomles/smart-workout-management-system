---
module: ai-equipment-classify
branch: feat/add-equipment-classify-endpoint
commit_scope: ai-equipment
owner: member2
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: AI nhận diện thiết bị (YOLOv8-cls): `POST /equipment-recognition/classify` của ai-services

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần AI service cho **chức năng số 7, Nhận diện thiết bị phòng tập và gợi ý bài tập** trong "Mô tả dự án". Cụ thể là bước 2 "Phân tích ảnh: gửi ảnh chụp về server để model Computer Vision tiến hành phân loại thiết bị" và bước 3 "AI bóc tách đặc điểm ảnh, trả về nhãn nhận diện (ví dụ: "Cable Crossover Machine")". Công nghệ theo mô tả là "Object Classification: dùng YOLOv8, fine-tune bằng dataset Gym Equipment".

Luồng xử lý:
- Backend (`equipment_recognition_client.classify_image`) gửi ảnh dạng `multipart/form-data`, part `image`.
- AI service giải mã ảnh và chạy model phân loại. Model nạp **lười**:
  - có file `models/equipment/best.pt` thì dùng model fine-tune;
  - không có thì dùng model dự phòng, `model_version` có hậu tố `-fallback`.
- AI service trả `AiClassifyResult`. Mọi nhãn thuộc đúng 27 `ai_label` (06 §2.5).
- Backend ánh xạ nhãn sang `catalog.equipment` và gợi ý bài tập. Phần này module `equipment-recognition` đã làm.

Hiện trạng code (đã kiểm tra):
- **Đã có** (module `ai-core`, PR #27, `status: done`):
  - `app/main.py`: `create_app()`, middleware `X-Request-ID`, đăng ký handler lỗi.
  - `app/core/errors.py`:
    - các lớp `AppError`, `BadRequestError(message, details)` (400 `bad_request`), `ServiceUnavailableError(message)` (503 `service_unavailable`, `details=[]`);
    - lỗi validation của FastAPI trả `422 validation_error`, `details[].field` đã bỏ tiền tố `body`;
    - lỗi framework trả `http_<status>`, lỗi bất ngờ trả `500 internal_error` với message chung.
    - `tests/test_errors.py` đã có mẫu `BadRequestError("Ảnh không đọc được", [{"field": "image", ...}])`.
  - `app/core/models.py`: `registry`, gồm:
    - `register(key, required=True)` (dùng `setdefault`);
    - `mark_ready(key, version)`. Nếu key chưa đăng ký, hàm tạo `ModelStatus()` với **`required=True`**;
    - `is_ready()`, `versions()`.
  - `app/core/config.py`: `get_settings()` (có `lru_cache`), `MODELS_DIR` (mặc định `ai-services/models`).
  - `app/contracts.py`: `EQUIPMENT_LABELS` (27 nhãn), `AiPrediction` (`label` 1–100 ký tự, `confidence` trong [0, 1]), `AiClassifyResult` (`model_name`/`model_version` 1–50 ký tự, `latency_ms: int | None ≥ 0`, `predictions` tối đa 20).
  - `app/api/router.py`: hiện chỉ include `health`. `app/api/health.py`: `GET /health`.
  - `tests/conftest.py`:
    - fixture `client` (`TestClient(create_app())` trong `with`);
    - fixture autouse `clean_registry`: registry trống ở đầu mỗi test, khôi phục sau test.
  - `pytest.ini` đã đăng ký marker `tc`. `mypy.ini` đã bỏ qua stub `ultralytics.*`. Pillow 10.4 có `py.typed`.
  - `requirements.txt` đã có `fastapi`, `python-multipart`, `Pillow`, `numpy`.
  - `requirements-ml.txt` có `ultralytics==8.2.0`, `torch`. **`ultralytics` và `torch` KHÔNG có trong `ai-services/.venv`**, nên test không được cần đến chúng.
  - `models/` đã nằm trong `.gitignore`.
- **Bên gọi phía backend đã có** (module `equipment-recognition`, PR #24):
  - `backend/app/services/equipment_recognition_client.py`:
    - gửi `files={"image": (filename, data, content_type)}`, timeout 10 giây;
    - mọi status khác `200`, JSON hỏng hoặc sai schema đều bị coi là `503`.
  - `backend/app/schemas/equipment_scan.py` có `AiClassifyResult` với field trùng `app/contracts.py`.
  - `equipment_scan_service.py`:
    - chỉ gửi JPEG/PNG, tối đa 10 MiB;
    - chuẩn hoá nhãn bằng `strip().lower()`;
    - lưu top-5 sau khi ánh xạ.
- **Chưa có:** package `app/equipment/`, route `/equipment-recognition/classify`, đăng ký model `equipment` vào registry. Module `ai-recovery-predict` chưa merge (chưa có `app/recovery/`), và không liên quan tới module này.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/equipment-recognition/classify` | `multipart/form-data`, part file `image` (JPEG/PNG/WebP, 1 byte – 10 MiB). Giải mã ảnh, nạp model lười (fine-tune hoặc dự phòng), suy luận, trả `200` + `AiClassifyResult` (06 §2.4) với tối đa 5 nhãn thuộc 27 `ai_label` | Không xác thực (API nội bộ, 06 §2) |

- Đường dẫn **không** có tiền tố `/api/v1` (06 §2). Doc 05 §6.3 chỉ áp dụng cho API công khai của backend.
- DB: không dùng. AI service không truy cập PostgreSQL (06 §1), nên `db_schemas` rỗng. File seed `02_reference.sql` chỉ được **đọc** trong test để đối chiếu nhãn (AIEC-10).

**Layout** (theo `ai-services/README.md`, mục "Cấu trúc"). Tên dưới đây là bắt buộc vì test case dùng đến:
- Tạo mới:
  - `ai-services/app/equipment/__init__.py`;
  - `ai-services/app/equipment/labels.py`:
    - `normalize_class_name(name: str) -> str`;
    - `FINETUNED_LABEL_MAP`, `IMAGENET_FALLBACK_LABEL_MAP` (mục 6 ý 6, 7);
  - `ai-services/app/equipment/predictions.py`: `TOP_K = 5`, `build_predictions(probabilities, label_map, top_k=TOP_K) -> list[AiPrediction]` (mục 6 ý 7);
  - `ai-services/app/equipment/image_io.py`: `MAX_IMAGE_BYTES`, `ACCEPTED_FORMATS`, `decode_image(data: bytes) -> PIL.Image.Image` (mục 6 ý 4);
  - `ai-services/app/equipment/loader.py`:
    - hằng số ở mục 6 ý 5;
    - `RawClassifier` (Protocol), `EquipmentModel` (dataclass);
    - `load_yolo_classifier(weights: str) -> RawClassifier`;
    - `get_equipment_model() -> EquipmentModel`;
    - `reset_equipment_model() -> None`;
    - `register_equipment_model() -> None`;
  - `ai-services/app/equipment/service.py`: `classify_image(data: bytes) -> AiClassifyResult` (mục 6 ý 8);
  - `ai-services/app/equipment/router.py`:
    - `router = APIRouter(prefix="/equipment-recognition", tags=["Equipment"])`;
    - route `POST /classify`;
    - gọi `register_equipment_model()` lúc import;
  - test:
    - `ai-services/tests/test_equipment_api.py` (qua HTTP);
    - `ai-services/tests/test_equipment_predictions.py` (unit: `build_predictions`, nhãn);
    - `ai-services/tests/test_equipment_loader.py` (nạp lười, dự phòng, adapter, registry).
- Sửa `ai-services/app/api/router.py`. File này không phải core (`targets.py`). Chỉ thêm đúng 1 dòng import (`from app.equipment import router as equipment`) và 1 dòng `api_router.include_router(equipment.router)`, đặt **trước** `health` theo thứ tự chữ cái.

**Dùng lại, không viết lại:**
- `app.contracts`: `AiClassifyResult` (làm `response_model` và kiểu trả về), `AiPrediction`, `EQUIPMENT_LABELS`. KHÔNG khai báo lại danh sách nhãn.
- `app.core.errors`: `BadRequestError`, `ServiceUnavailableError`.
- `app.core.models.registry`, `app.core.config.get_settings`.
- Fixture `client`, `clean_registry` trong `tests/conftest.py`.

## 3. Ngoài phạm vi

- Huấn luyện/fine-tune YOLOv8, chuẩn bị dataset "Gym Equipment", notebook. Các việc này tạo ra `best.pt` ngoài flow.
- Tải sẵn trọng số dự phòng vào image Docker, sửa `Dockerfile` (Q1).
- Warm-up model lúc khởi động. Việc này phải sửa `app/main.py`, là file core (Q3).
- Chọn thiết bị GPU/CPU và cấu hình `device`. Dùng mặc định của ultralytics.
- Code backend: `equipment_recognition_client.py`, `equipment_scan_service.py` đã có, không sửa.
- `/recovery/predict` (module `ai-recovery-predict`), worker video (module `ai-video-worker`).
- Xác thực API nội bộ (06 §2: "Không có xác thực").
- Lưu ảnh đã nhận. AI service không lưu gì.
- **Không sửa:**
  - file core: `app/core/*`, `app/main.py`, `app/contracts.py`, `tests/conftest.py`;
  - test có sẵn: `test_health.py`, `test_errors.py`, `test_contracts.py`. Các test này PHẢI pass nguyên trạng;
  - `requirements*.txt`, `Dockerfile`;
  - `docs/`, `database/`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 7 (bước 2, 3; "Object Classification: Dùng YOLOv8 (được Fine-tuning bằng dataset Gym Equipment)").
- `docs/architecture/06-ai-contracts.md`: §1, §2, §2.1, §2.2, §2.4, §2.5, §4, §5 (checklist).
- `ai-services/README.md`, toàn bộ. Đặc biệt quy tắc "import `torch`/`ultralytics` **bên trong** hàm nạp model" và "test dùng model giả".
- `docs/architecture/Claude_api_respone.md`:
  - §3 (format lỗi, không lộ thông tin nội bộ);
  - §4 (POST hành động → 200; bảng status, không có 413);
  - §6 (`X-Request-ID`);
  - §10 (mã đã đăng ký).
- `docs/guides/coding-standards.md` (toàn bộ):
  - hàm ≤ 40 dòng, ≤ 4 tham số, complexity ≤ 10;
  - không log dữ liệu cá nhân.
- `AGENT_RESOURCES.md` §4: chỉ để biết. Mục này nói về AI tư thế, không áp dụng cho module này.
- Code:
  - toàn bộ `ai-services/app/` và `ai-services/tests/`;
  - phía backend: `backend/app/services/equipment_recognition_client.py`, `backend/app/schemas/equipment_scan.py` (`AiClassifyResult`), `backend/app/services/equipment_scan_service.py` (`MAX_IMAGE_BYTES`, top-5, chuẩn hoá nhãn).
- Spec liên quan:
  - `docs/features/equipment-recognition.md` mục 6 ý 4, 6 và Q2, Q10;
  - `docs/features/ai-recovery-predict.md` mục 6 ý 7, về mẫu đăng ký registry lúc import và lý do không dùng `lifespan`.
- Seed: `database/postgresql/seeds/02_reference.sql` dòng `catalog.equipment_aliases` (`alias_type = 'ai_label'`).

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Cách test:**
  - Test HTTP dùng fixture `client`. Test unit gọi thẳng hàm.
  - Không DB, không gọi mạng, không GPU, không trọng số. Không import `ultralytics`/`torch` thật.
  - Registry luôn trống ở đầu mỗi test (`clean_registry`).
- **Fixture và helper riêng trong file test** (không sửa `conftest.py`):
  - `reset_model`: autouse trong mỗi file test của module, gọi `reset_equipment_model()` trước và sau mỗi test.
  - `FakeClassifier(class_names, probs, delay=0.0, error=None)`:
    - thuộc tính `class_names` (tuple) và `probs` (dict, sửa được giữa các request);
    - `predict_proba(image)` thêm `(image.mode, image.size)` vào list `seen`, ngủ `delay` giây, ném `error` nếu khác `None`, rồi trả `dict(probs)`.
  - `install(monkeypatch, tmp_path, *outcomes, finetuned=True, load_delay=0.0)`:
    - `monkeypatch.setattr(get_settings(), "MODELS_DIR", tmp_path)`;
    - nếu `finetuned` thì tạo file `tmp_path/"equipment"/"best.pt"`, nội dung `b"fake-weights"`;
    - thay `app.equipment.loader.load_yolo_classifier` bằng hàm làm lần lượt: ghi `str(weights)` vào list `calls`, ngủ `load_delay`, lấy outcome kế tiếp (hết thì dùng lại outcome cuối). Outcome là exception thì `raise`, ngược lại trả về outcome đó;
    - trả về `calls`.
  - `GYM27` = `EQUIPMENT_LABELS`. `P(**kw)` = dict gán mọi nhãn trong `GYM27` = `0.0`, rồi ghi đè bằng `kw`.
  - `FT` = `FakeClassifier(GYM27, P(cable_crossover_machine=0.92341, lat_pulldown_machine=0.05123, seated_cable_row_machine=0.0154, dumbbell=0.006, barbell=0.003, treadmill=0.0012))`.
  - `FT_PREDS` = `[{"label": "cable_crossover_machine", "confidence": 0.9234}, {"label": "lat_pulldown_machine", "confidence": 0.0512}, {"label": "seated_cable_row_machine", "confidence": 0.0154}, {"label": "dumbbell", "confidence": 0.006}, {"label": "barbell", "confidence": 0.003}]`.
  - `IMG(fmt="PNG", size=(32, 24), mode="RGB")` = bytes của `Image.new(mode, size)`, lưu bằng Pillow theo `fmt`.
  - `UP(data, name="scan.png", ctype="image/png")` = `files={"image": (name, data, ctype)}`. `UP(IMG())` là mặc định.
  - `URL` = `"/equipment-recognition/classify"`. `WEIGHTS` = `tmp_path / "equipment" / "best.pt"`.
- **OK-BODY** (response thành công):
  - body có đúng 4 key `model_name`, `model_version`, `latency_ms`, `predictions`;
  - `AiClassifyResult.model_validate(body)` không lỗi;
  - `latency_ms` là `int` (không phải `bool`) và ≥ 0;
  - mỗi phần tử `predictions` có đúng 2 key `label`, `confidence`; `label` thuộc `GYM27` và không trùng;
  - `confidence` giảm dần, `0 < confidence <= 1`, `round(confidence, 4) == confidence`;
  - `len(predictions) <= 5`.
- **ERR** (response lỗi):
  - body có đúng 1 key `error`, gồm đúng 4 key `code`, `message`, `details` (list), `request_id`;
  - gửi header `X-Request-ID` thì `error.request_id` và header phản hồi bằng đúng giá trị đã gửi;
  - body không chứa `Traceback`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AIEC-01 | `POST /equipment-recognition/classify` (happy path, model fine-tune) | `calls = install(monkeypatch, tmp_path, FT)`. Gửi `UP(IMG())` kèm `data={"note": "x"}` và header `X-Request-ID: req_aiec0001` | `200`; header `X-Request-ID == "req_aiec0001"`. Body: `model_name == "yolov8_cls_gym"`, `model_version == "1.0.0"`, `predictions == FT_PREDS`. `treadmill` (0.0012) bị cắt vì đứng thứ 6; field thừa `note` bị bỏ qua. Thỏa OK-BODY. `FT.seen == [("RGB", (32, 24))]`. `len(calls) == 1` và `Path(calls[0]) == WEIGHTS` |
| AIEC-02 | `POST /equipment-recognition/classify` (định dạng, tiền xử lý ảnh) | `install(..., FT)`. Lần lượt gửi:<br>(a) `UP(IMG("JPEG"), "a.jpg", "image/jpeg")`;<br>(b) `UP(IMG("WEBP"), "a.webp", "image/webp")`;<br>(c) `UP(IMG(mode="RGBA"))`;<br>(d) `UP(IMG(mode="L"))`;<br>(e) `UP(IMG(mode="P"))`;<br>(f) JPEG RGB 40×20 lưu kèm EXIF Orientation = 6 (`exif = Image.Exif(); exif[0x0112] = 6`);<br>(g) `UP(IMG(), "a.jpg", "image/jpeg")`, tức PNG nhưng khai là JPEG;<br>(h) `UP(IMG("JPEG"), "blob", "application/octet-stream")` | Cả 8 ca: `200`, `predictions == FT_PREDS`, thỏa OK-BODY. `FT.seen` có 8 phần tử, mọi `mode == "RGB"`. `size == (32, 24)` ở mọi ca, trừ (f) là `(20, 40)` (đã xoay theo EXIF). `len(calls) == 1` sau cả 8 ca: model nạp một lần rồi dùng lại |
| AIEC-03 | `POST /equipment-recognition/classify` (nội dung ảnh sai → 400) | `calls = install(..., FT)`; header `X-Request-ID: req_aiec0003`. Lần lượt:<br>(1) `UP(b"", "a.jpg", "image/jpeg")`;<br>(2) `UP(b"khong-phai-anh")`;<br>(3) `UP(IMG("GIF", (8, 8)), "a.gif", "image/gif")`;<br>(4) `UP(IMG("BMP", (8, 8)))`, tức BMP khai là PNG;<br>(5) nửa đầu bytes của một JPEG 64×64 (`Image.effect_noise((64, 64), 40).convert("RGB")`, quality 95);<br>(6) `UP(b"\xff" * (10 * 1024 * 1024 + 1), "big.jpg", "image/jpeg")`;<br>(7) trong `monkeypatch.context()`, đặt `PIL.Image.MAX_IMAGE_PIXELS = 100` rồi gửi `UP(IMG())`.<br>Sau cùng, ca đối chứng (8): `IMG()` nối thêm byte `0x00` cho đủ đúng 10 485 760 byte | Ca (1)–(7):<br>- `400`, `error.code = "bad_request"`;<br>- thỏa ERR với `request_id == "req_aiec0003"`;<br>- `details` có phần tử `field == "image"`;<br>- không ca nào `500`.<br>Sau 7 ca: `calls == []` và `FT.seen == []`, tức ảnh được kiểm trước khi nạp model.<br>Ca (8): `200`, `predictions == FT_PREDS` |
| AIEC-04 | `POST /equipment-recognition/classify` (sai cấu trúc request, sai route) | `calls = install(..., FT)`; header `X-Request-ID: req_aiec0004`. Lần lượt:<br>(1) POST `data={"foo": "bar"}`, không có file;<br>(2) POST `json={"image": "abc"}`;<br>(3) POST `data={"image": "abc"}`, part văn bản chứ không phải file;<br>(4) POST không body;<br>(5) `GET URL`;<br>(6) POST `UP(IMG())` tới `/api/v1/equipment-recognition/classify` | Ca (1)–(4): `422`, `error.code = "validation_error"`, thỏa ERR, `details[].field` chứa `image`.<br>Ca (5): `405`, `error.code = "http_405"`.<br>Ca (6): `404`, `error.code = "http_404"`, vì route không có tiền tố `/api/v1`.<br>`calls == []` sau tất cả các ca |
| AIEC-05 | Nạp lười, cache, an toàn luồng (`get_equipment_model`) | `calls = install(..., FT, load_delay=0.05)`.<br>(a) Dùng fixture `client` (startup đã chạy) gọi `GET /health`.<br>(b) Gửi 3 lần `POST UP(IMG())`.<br>(c) Gọi `reset_equipment_model()`, rồi 4 thread (`ThreadPoolExecutor`) cùng lúc gọi `get_equipment_model()`.<br>(d) Gọi `reset_equipment_model()`, rồi `POST UP(IMG())` | (a) `calls == []`: khởi động và `/health` không nạp model.<br>(b) Cả 3 lần `200`, `model_version == "1.0.0"`; `len(calls) == 1`, `Path(calls[0]) == WEIGHTS`.<br>(c) `len(calls) == 2`, tức chỉ nạp thêm 1 lần; 4 kết quả là cùng một đối tượng (`is`); `.model_name == "yolov8_cls_gym"`, `.model_version == "1.0.0"`.<br>(d) `200`; `len(calls) == 3` |
| AIEC-06 | `app.equipment.service.classify_image` (tuần tự hoá suy luận, đo `latency_ms`) | (a) `install(..., probe)`. `probe` là `FakeClassifier(GYM27, FT.probs, delay=0.02)` có thêm bộ đếm `active`/`max_active`: tăng khi vào `predict_proba`, giảm khi ra. 4 thread cùng gọi `classify_image(IMG())`.<br>(b) Test mới: `install(..., FakeClassifier(GYM27, FT.probs, delay=0.02), load_delay=0.3)`, gửi `POST UP(IMG())` một lần | (a) Cả 4 kết quả là `AiClassifyResult`, `model_dump(mode="json")["predictions"] == FT_PREDS`; `probe.max_active == 1`.<br>(b) `200`; `15 <= latency_ms < 300`: chỉ tính thời gian suy luận, không tính thời gian nạp model |
| AIEC-07 | `POST /equipment-recognition/classify` (thiếu `best.pt` → model dự phòng) | (a) `calls = install(monkeypatch, tmp_path, FB, finetuned=False)`, với `FB = FakeClassifier(("tench", "barbell", "dumbbell", "horizontal bar", "parallel_bars"), {"tench": 0.6, "horizontal bar": 0.3, "dumbbell": 0.06, "parallel_bars": 0.04, "barbell": 0.0})`. Gửi `POST UP(IMG())`, rồi `GET /health`.<br>(b) Test mới, `caplog.set_level(logging.WARNING)`: `install(..., FakeClassifier(("tench", "barbell", "dumbbell"), {"tench": 0.9, "dumbbell": 0.1}), finetuned=False)`, gửi `POST UP(IMG())` | (a) `200`, không phải `503`. `model_name == "yolov8n_cls_imagenet"`, `model_version == "1.0.0-fallback"` (kết thúc bằng `-fallback`). `predictions == [{"label": "pull_up_bar", "confidence": 0.3}, {"label": "dumbbell", "confidence": 0.06}, {"label": "dip_station", "confidence": 0.04}]`. Thỏa OK-BODY. `calls == ["yolov8n-cls.pt"]`, không có lời gọi nào tới `WEIGHTS`. `/health`: `200`, `models["equipment"] == "yolov8n_cls_imagenet@1.0.0-fallback"`.<br>(b) `200`, `predictions == [{"label": "dumbbell", "confidence": 0.1}]`. Có ít nhất 1 bản ghi mức `WARNING` mà `getMessage()` chứa cả `horizontal_bar` lẫn `parallel_bars` (khoá ánh xạ không có trong `class_names`) |
| AIEC-08 | `POST /equipment-recognition/classify` (model không nạp được → 503) | Mỗi ca là một test riêng. Trước khi gửi, gọi `register_equipment_model()`. Header `X-Request-ID: req_aiec0008`. Gửi `POST UP(IMG())`:<br>(1) `install(..., RuntimeError("khong mo duoc C:/secret/best.pt"), FT)` (có `best.pt`);<br>(2) `install(..., FakeClassifier(GYM27[:-1], {}))`: 26 lớp, thiếu `ab_wheel`;<br>(3) `install(..., FakeClassifier(<GYM27 với "cable_crossover_machine" đổi thành "cable_machine">, {}))`;<br>(4) `install(..., ImportError("No module named 'ultralytics'"), finetuned=False)`.<br>Riêng ca (1): sau `503`, gửi `POST UP(IMG())` lần nữa | Ca (1)–(4):<br>- `503`, `error.code = "service_unavailable"`, `details == []`, thỏa ERR;<br>- `message` giống nhau ở cả 4 ca và không chứa `best.pt`, `secret`, `ultralytics`, `RuntimeError`, `cable_machine`;<br>- ca (1)–(3): mọi phần tử của `calls` có `Path(...) == WEIGHTS`, tức không chuyển sang model dự phòng; ca (4): `calls == ["yolov8n-cls.pt"]`;<br>- `registry.versions()["equipment"] is None`; `GET /health` trả `200` với `models["equipment"] is None`.<br>Ca (1), lần gửi thứ 2: `200`, `predictions == FT_PREDS`, `len(calls) == 2`: lỗi nạp không bị cache |
| AIEC-09 | `app.equipment.predictions.build_predictions` (unit) | (A) `build_predictions(A, FINETUNED_LABEL_MAP)` với `A = {"cable_crossover_machine": 1.0000003, "khong_co_nhan": 0.99, "Dumbbell ": 0.3, "DUMBBELL": 0.25, "flat_bench": 0.2, "barbell": 0.2, "kettlebell": float("nan"), "treadmill": float("inf"), "power_rack": 0.04996, "jump_rope": 0.00004, "ab_wheel": -0.1, "plyo_box": 0.01}`.<br>(B) `build_predictions({"tench": 0.5, "Horizontal Bar": 0.3, "parallel_bars": 0.1, "dumbbell": 0.02, "barbell": 0.01}, IMAGENET_FALLBACK_LABEL_MAP)`.<br>(C) Đầu vào `{}`.<br>(D) Đầu vào `P()`, tức toàn 0.<br>(E) Như (A) nhưng `top_k=2` | `TOP_K == 5`. Mọi phần tử là `AiPrediction`, không ca nào ném lỗi. Theo dạng `(label, confidence)`:<br>(A) `[("cable_crossover_machine", 1.0), ("dumbbell", 0.3), ("barbell", 0.2), ("flat_bench", 0.2), ("power_rack", 0.05)]`. Giải thích: chặn trần 1; gộp nhãn trùng sau chuẩn hoá, lấy giá trị lớn nhất; hoà thì xếp theo `label` tăng dần; bỏ nhãn lạ, NaN, vô cực, giá trị âm, giá trị làm tròn bằng 0; `plyo_box` bị cắt vì đứng thứ 6.<br>(B) `[("pull_up_bar", 0.3), ("dip_station", 0.1), ("dumbbell", 0.02), ("barbell", 0.01)]`.<br>(C), (D): `[]`.<br>(E) 2 phần tử đầu của (A) |
| AIEC-10 | Danh sách nhãn (`app.equipment.labels`) khớp 06 §2.5 và seed | (a) Đọc `Path(__file__).resolve().parents[2] / "database/postgresql/seeds/02_reference.sql"`, bắt nhãn bằng regex `\(\s*'[^']+'\s*,\s*'([^']+)'\s*,\s*'ai_label'\s*\)`.<br>(b) Kiểm `FINETUNED_LABEL_MAP`.<br>(c) Kiểm `IMAGENET_FALLBACK_LABEL_MAP`.<br>(d) Gọi `normalize_class_name(" Horizontal Bar ")` | (a) Đúng 27 kết quả, tập kết quả `== set(EQUIPMENT_LABELS)`.<br>(b) `== {label: label for label in EQUIPMENT_LABELS}`.<br>(c) `== {"barbell": "barbell", "dumbbell": "dumbbell", "horizontal_bar": "pull_up_bar", "parallel_bars": "dip_station"}`, và `set(values) <= set(EQUIPMENT_LABELS)`.<br>(d) `== "horizontal_bar"` |
| AIEC-11 | `POST /equipment-recognition/classify` (tính chất đầu ra, nhiều phân phối) | `install(..., fake)` với `fake = FakeClassifier(GYM27, ...)`; giữa các request sửa `fake.probs`:<br>(1) mọi nhãn = `1/27`;<br>(2) `P(treadmill=1.0)`;<br>(3) `P()`;<br>(4) 20 phân phối ngẫu nhiên: `rng = random.Random(2026)`, mỗi lần `w = [rng.random() for _ in GYM27]` rồi chia cho `sum(w)` | Mọi ca: `200`, thỏa OK-BODY, `model_version == "1.0.0"`.<br>(1) `predictions` gồm 5 nhãn `ab_wheel`, `adjustable_bench`, `barbell`, `cable_crossover_machine`, `chest_press_machine`, theo đúng thứ tự đó, cùng `confidence == 0.037`.<br>(2) `[{"label": "treadmill", "confidence": 1.0}]`.<br>(3) `[]`.<br>(4) Mỗi lần, `predictions == [p.model_dump() for p in build_predictions(fake.probs, FINETUNED_LABEL_MAP)]`, và có đúng 5 phần tử |
| AIEC-12 | Sổ đăng ký model và `GET /health` | Registry trống.<br>(a) Gọi `register_equipment_model()` 2 lần, rồi `GET /health`.<br>(b) Test mới: `install(..., FT)`, gọi `register_equipment_model()`, gửi `POST UP(IMG())`, rồi `GET /health`.<br>(c) Test mới: `install(..., FT)`, **không** gọi `register_equipment_model()`, gửi `POST UP(IMG())` | (a) `registry.models["equipment"].version is None` và `.required is False`; lần gọi thứ 2 không đổi gì. `/health`: `200`, `models == {"equipment": None}`.<br>(b) `/health`: `200`, `status == "ok"`, `models == {"equipment": "yolov8_cls_gym@1.0.0"}`; `registry.models["equipment"].required is False`.<br>(c) `registry.models["equipment"].required is False` và `.version == "yolov8_cls_gym@1.0.0"` |
| AIEC-13 | Đăng ký lúc import, không import thư viện nặng, OpenAPI | (a) Chạy tiến trình con `subprocess.run([sys.executable, "-c", "import json, sys, app.main; from app.core.models import registry; s = registry.models['equipment']; print(json.dumps({'version': s.version, 'required': s.required, 'heavy': sorted(m for m in ('ultralytics', 'torch', 'torchvision', 'cv2') if m in sys.modules)}))"], cwd=<thư mục ai-services>, capture_output=True, text=True, timeout=60, check=True)`.<br>(b) Duyệt `ast` mọi file `.py` trong `app/equipment/`.<br>(c) Gọi `GET /openapi.json` | (a) Dòng cuối stdout parse ra `{"version": null, "required": false, "heavy": []}`.<br>(b) Mọi nút `Import`/`ImportFrom` có gói gốc thuộc {`ultralytics`, `torch`, `torchvision`, `cv2`} đều có tổ tiên là `FunctionDef`/`AsyncFunctionDef`; không có import cấp module.<br>(c) `200`; `paths["/equipment-recognition/classify"]` chỉ có method `post`. Schema response `200` có `$ref` kết thúc bằng `/AiClassifyResult`. `requestBody.content` có `multipart/form-data`; schema của nó (sau khi giải `$ref`) có `required` chứa `image` và `properties.image.format == "binary"`. Không path nào bắt đầu bằng `/api/v1` |
| AIEC-14 | `app.equipment.loader.load_yolo_classifier` (adapter ultralytics, dùng module giả) | `monkeypatch.setitem(sys.modules, "ultralytics", fake_mod)`, với `fake_mod = types.ModuleType("ultralytics")` có `YOLO = FakeYOLO`. `FakeYOLO(weights)`:<br>- ghi `weights` vào list `instances`;<br>- `names` là dict index → tên;<br>- `predict(*args, **kwargs)` ghi `(args, kwargs)` và trả `[SimpleNamespace(probs=SimpleNamespace(data=FakeData(values)))]`, với `FakeData.tolist()` trả `values`.<br>(a) `names = {0: "barbell", 2: "horizontal bar", 1: "dumbbell"}`, `values = [0.1, 0.7, 0.2]`. Gọi `clf = load_yolo_classifier("w/best.pt")`, rồi `clf.predict_proba(img)` với `img = Image.new("RGB", (8, 8))`.<br>(b) Không dùng `install`; đặt `MODELS_DIR = tmp_path`, tạo `WEIGHTS`. `names = dict(enumerate(GYM27))`, `values` one-hot tại vị trí `"dumbbell"`. Gửi `POST UP(IMG())` | (a) `FakeYOLO.instances == ["w/best.pt"]`. `clf.class_names == ("barbell", "dumbbell", "horizontal bar")`, tức theo thứ tự index. `clf.predict_proba(img) == {"barbell": 0.1, "dumbbell": 0.7, "horizontal bar": 0.2}`. `predict` được gọi đúng 1 lần: ảnh truyền vào là `img` (đối số vị trí đầu tiên hoặc `source=`), và `kwargs["verbose"] is False`.<br>(b) `200`, `model_version == "1.0.0"`, `predictions == [{"label": "dumbbell", "confidence": 1.0}]`; `Path(FakeYOLO.instances[0]) == WEIGHTS` |
| AIEC-15 | Lỗi suy luận; log không lộ dữ liệu | (a) Dùng `TestClient(create_app(), raise_server_exceptions=False)`. `install(..., FakeClassifier(GYM27, P(), error=RuntimeError("chi tiet noi bo model")))`, gửi `POST UP(IMG())`.<br>(b) Test mới, `caplog.set_level(logging.DEBUG)`, `install(..., FT)`. Gửi `POST UP(IMG("JPEG"), "nguyen-van-a.jpg", "image/jpeg")` (thành công), rồi `POST UP(b"khong-phai-anh", "tran-thi-b.png")` (lỗi 400) | (a) `500`, `error.code = "internal_error"`, thỏa ERR; `res.text` không chứa `chi tiet noi bo model`.<br>(b) Lần lượt `200` và `400`. Với mọi bản ghi trong `caplog.records`, cả `getMessage()` lẫn `str(args)` đều không chứa `nguyen-van-a`, `tran-thi-b` hay `khong-phai-anh` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Xác thực, tiền tố.**
   - Route là `/equipment-recognition/classify`, không có `/api/v1`, không xác thực (06 §2: "API nội bộ… Không có xác thực").
   - Vì vậy không có TC "không đăng nhập → 401" và "thiếu permission → 403". Quy tắc ở doc 05 §10 chỉ áp dụng cho endpoint cần đăng nhập.
2. **Status và body.**
   - Đây là POST hành động: trả `200` và `AiClassifyResult` trả thẳng (Claude_api_respone §4; 06 §2.1, §2.4).
   - Route khai báo `response_model=AiClassifyResult` (lấy từ `app.contracts`, không định nghĩa lại) và `status_code=200`.
   - Không bắt buộc `responses=ERROR_RESPONSES`: ai-core không có model `ErrorResponse`, và `health.py` cũng không khai báo. Không tạo model này trong core. Liệt kê các mã lỗi trong `description` của route.
3. **Mã lỗi.** Mọi mã dưới đây đã đăng ký ở §10. Không có mã mới.
   - `400 bad_request`: nội dung ảnh sai (ý 4). Căn cứ:
     - 06 §2.1 liệt kê `bad_request` 400;
     - `tests/test_errors.py` của ai-core có mẫu `BadRequestError("Ảnh không đọc được", field image)`.
   - `422 validation_error`: thiếu part `image` hoặc part không phải file. Lỗi này do FastAPI và handler core sinh.
   - `503 service_unavailable`: model không nạp được (ý 5). 06 §2.1: "`service_unavailable` 503 (model chưa nạp xong)".
   - `500 internal_error`: lỗi bất ngờ khi suy luận, do handler core sinh. Không bắt exception để đổi mã (coding-standards §4: không nuốt exception).
   - `http_404`, `http_405`: do handler core sinh.
   - Backend coi mọi status khác `200` là `503` (06 §2.1), nên cách chia mã ở đây chỉ phục vụ chẩn đoán.
4. **Kiểm tra ảnh** (`image_io.decode_image`). Endpoint nhận `image: UploadFile = File(...)` rồi `data = await image.read(MAX_IMAGE_BYTES + 1)`. Thứ tự kiểm tra:
   1. `data` rỗng → 400.
   2. `len(data) > MAX_IMAGE_BYTES` (`10 * 1024 * 1024`) → 400. Giới hạn bằng `MAX_IMAGE_BYTES` của backend. Không dùng `413` vì `413` không có trong Claude_api_respone §4.
   3. `Image.open(io.BytesIO(data))`; `format` phải thuộc `ACCEPTED_FORMATS = {"JPEG", "PNG", "WEBP"}` (06 §2.4: "JPEG/PNG/WebP"), nếu không → 400.
   4. `ImageOps.exif_transpose(...)` để xoay ảnh chụp từ điện thoại, rồi `.convert("RGB")`. Bước này buộc Pillow giải mã toàn bộ, nên bắt được ảnh bị cắt cụt.
   - Mọi exception của Pillow ở bước 3–4 (gồm `UnidentifiedImageError`, `OSError`, `DecompressionBombError`, `SyntaxError`…) → 400.
   - Body lỗi có đúng một phần tử `details`: `{"field": "image", "message": <tiếng Việt>, "code": "value_error"}`.
   - Bỏ qua `content_type` và `filename` của part: chỉ tin định dạng thật mà Pillow nhận ra (AIEC-02 g, h). Field form thừa bị bỏ qua (06 §2.4: "Không có field khác").
   - Ảnh được kiểm **trước** khi nạp model (AIEC-03).
5. **Nạp model** (`loader.py`). Hằng số:
   - `MODEL_KEY = "equipment"`;
   - `MODEL_NAME = "yolov8_cls_gym"`, `MODEL_VERSION = "1.0.0"` (ví dụ 06 §2.2, §2.4);
   - `FINETUNED_WEIGHTS = Path("equipment") / "best.pt"`;
   - `FALLBACK_MODEL_NAME = "yolov8n_cls_imagenet"`, `FALLBACK_MODEL_VERSION = "1.0.0-fallback"`, `FALLBACK_WEIGHTS = "yolov8n-cls.pt"`.

   Kiểu dữ liệu:
   - `RawClassifier` (Protocol) có `class_names: tuple[str, ...]` và `predict_proba(image: Image.Image) -> Mapping[str, float]`.
   - `EquipmentModel` (dataclass frozen) có `model_name`, `model_version`, `classifier`, `label_map`.

   `load_yolo_classifier(weights: str)`:
   - import `from ultralytics import YOLO` **bên trong hàm** (README ai-services; mypy đã bỏ qua stub);
   - tạo `YOLO(weights)`;
   - `class_names` lấy từ `model.names` (dict index → tên), sắp theo index;
   - `predict_proba`: `result = model.predict(image, verbose=False)[0]`, rồi `values = result.probs.data.tolist()`, trả `dict(zip(class_names, values))`;
   - lớp adapter đặt trong `loader.py`.

   `get_equipment_model()`:
   - Nạp lười. Dùng `threading.Lock` theo kiểu double-checked, nên nạp đúng một lần kể cả khi nhiều thread gọi cùng lúc (AIEC-05c).
   - Đường dẫn tính **lúc nạp**: `get_settings().MODELS_DIR / FINETUNED_WEIGHTS`, không tính lúc import.
   - Hàm gọi `load_yolo_classifier` qua tên toàn cục của module, để `monkeypatch` thay được.
   - Nếu file `best.pt` tồn tại (`is_file()`):
     - nạp bằng `load_yolo_classifier(str(path))`;
     - yêu cầu `len(class_names) == 27` và `sorted(class_names) == sorted(EQUIPMENT_LABELS)`, so khớp chính xác, không chuẩn hoá (06 §2.5: "PHẢI trùng đúng"). Sai thì coi là lỗi nạp;
     - `label_map = FINETUNED_LABEL_MAP`.
   - Nếu thiếu file:
     - dùng dự phòng, `load_yolo_classifier(FALLBACK_WEIGHTS)`, `label_map = IMAGENET_FALLBACK_LABEL_MAP`;
     - khoá nào của bảng ánh xạ không có trong `{normalize_class_name(n) for n in class_names}` thì log một bản ghi WARNING liệt kê các khoá đó, rồi vẫn chạy tiếp (AIEC-07b).
   - **Lỗi nạp** (exception từ loader, hoặc sai danh sách lớp):
     - log WARNING, chỉ gồm tên lớp exception hoặc số lớp/nhãn thiếu;
     - ném `ServiceUnavailableError("Model nhận diện thiết bị chưa sẵn sàng")` với một message chung;
     - **không cache** lỗi: request sau thử nạp lại (AIEC-08);
     - `best.pt` hỏng thì **không** tự chuyển sang dự phòng, vì đây là lỗi triển khai cần lộ ra. 06 §2.4 chỉ cho dùng dự phòng khi *không có* trọng số (Q7).
   - Nạp thành công:
     - log INFO `name@version`;
     - `registry.register(MODEL_KEY, required=False)` rồi `registry.mark_ready(MODEL_KEY, f"{model_name}@{model_version}")`. Phải `register` trước, vì `mark_ready` mặc định tạo `required=True` (AIEC-12c).

   `reset_equipment_model()` chỉ xoá model đã cache (dùng trong test), không đụng registry.
6. **Chọn model dự phòng** (giả định tự chốt, xem Q1).
   - Dùng YOLOv8n-cls pretrained ImageNet (`yolov8n-cls.pt`; ultralytics tự tải lần đầu), ánh xạ các lớp ImageNet có thiết bị tương ứng:

     | Lớp ImageNet | `ai_label` |
     |---|---|
     | `barbell` | `barbell` |
     | `dumbbell` | `dumbbell` |
     | `horizontal_bar` | `pull_up_bar` |
     | `parallel_bars` | `dip_station` |

   - Lớp không có trong bảng thì bỏ.
   - Căn cứ:
     - tên module và README đều là "YOLOv8-cls";
     - 06 §2.4 nói "model dự phòng" và giao module này chọn;
     - đây là cách duy nhất cho nhãn có thật mà không bịa kết quả.
   - Phương án thay thế: model rỗng, luôn trả `predictions: []`. Phương án này không cần thư viện, nhưng chức năng không dùng được (Q1).
   - Tên lớp ImageNet đối chiếu sau khi qua `normalize_class_name` (`strip().lower()`, khoảng trắng → `_`), nên `"horizontal bar"` hay `"horizontal_bar"` đều khớp.
7. **Hậu xử lý** (`build_predictions`), theo thứ tự:
   1. Chuẩn hoá tên lớp bằng `normalize_class_name`, tra `label_map`. Không có trong map thì bỏ.
   2. Bỏ giá trị không hữu hạn (`math.isfinite`); kẹp giá trị vào [0, 1].
   3. Nhiều tên ra cùng một nhãn thì giữ giá trị lớn nhất.
   4. `round(x, 4)`, vì backend lưu `numeric(5,4)`. Bỏ phần tử có giá trị làm tròn bằng 0.
   5. Sắp theo `(-confidence, label)`, lấy `top_k` phần tử đầu, với `TOP_K = 5` (06 §2.4 cho tối đa 20).
   - Chọn 5 vì backend chỉ lưu top-5 (`MAX_STORED_PREDICTIONS`), và nhãn fine-tune ánh xạ 1-1 nên không mất thông tin (Q5).
   - Kết quả luôn thuộc 27 nhãn, không trùng, giảm dần.
   - Nên tách thành hàm nhỏ để complexity ≤ 10.
8. **Suy luận** (`service.classify_image(data)`): `decode_image` → `get_equipment_model()` → khoá suy luận → đo thời gian → `build_predictions` → `AiClassifyResult`.
   - Khoá suy luận là một `threading.Lock` riêng bao quanh `predict_proba`. Ultralytics khuyến cáo không dùng chung một instance model giữa nhiều thread (AIEC-06a).
   - `latency_ms = round((perf_counter() sau − trước) * 1000)` chỉ đo lời gọi `predict_proba`: không tính giải mã ảnh, thời gian nạp hay thời gian chờ khoá (AIEC-06b). Luôn là `int`.
   - Endpoint là `async def`: đọc bytes, rồi `await run_in_threadpool(classify_image, data)` để không chặn event loop.
9. **Sổ đăng ký.**
   - `register_equipment_model()` gọi `registry.register("equipment", required=False)` và idempotent. Hàm được gọi **lúc import** `app/equipment/router.py`, theo cùng lý do ở `ai-recovery-predict` mục 6 ý 7:
     - `main.py` là file core;
     - `lifespan`/`on_startup` sẽ làm hỏng `test_health_without_models_returns_ok`.
   - `required=False` vì model nạp lười. Nếu `required=True` thì `/health` sẽ trả `503` cho tới request phân loại đầu tiên. `test_health.py` của ai-core cũng đã dùng `register("equipment", required=False)`.
   - `/health` hiện `"equipment": null` trước khi nạp, và `name@version` sau khi nạp (06 §2.2).
10. **Log.**
    - KHÔNG log bytes ảnh, tên file hay nội dung form (06 §5; coding-standards §4).
    - Chỉ log: nạp model thành công (INFO), lỗi nạp (WARNING, kèm tên lớp exception), ảnh không giải mã được (INFO, kèm tên lớp exception), khoá ánh xạ dự phòng bị thiếu (WARNING).
11. **Tương thích backend:**
    - response thỏa `AiClassifyResult` của backend (field, giới hạn, tối đa 20);
    - nhãn khớp `catalog.equipment_aliases` sau `strip().lower()`;
    - `model_name`/`model_version` ≤ 50 ký tự, vì backend lưu vào `ai.equipment_scans`.
12. **Không thêm thư viện, không sửa core.**
    - `Pillow`, `python-multipart`, `fastapi` đã có trong `requirements.txt`. `ultralytics` đã có trong `requirements-ml.txt` và chỉ import trong hàm.
    - Chỉ thêm 2 dòng vào `app/api/router.py`. Nếu thấy bắt buộc phải sửa core hay `mypy.ini` thì dừng lại và báo.
13. **Test.**
    - Đặt tên theo doc 05 §10: `test_<hành_động>_<điều_kiện>_<kết_quả>`.
    - Helper và fixture đặt trong file test. Không sửa `conftest.py` hay test sẵn có.
    - AIEC-13a cần `cwd` là thư mục gốc `ai-services` (`Path(__file__).resolve().parents[1]`).
    - AIEC-15a bắt buộc dùng `raise_server_exceptions=False`, giống `test_errors.py`.
    - Phần adapter ultralytics chỉ được kiểm bằng module giả (AIEC-14). Model thật **chưa được kiểm thử** trong CI: cần người chạy thử với `requirements-ml.txt`.
14. **Công nghệ.** "Mô tả dự án" nhắc backend Golang/Java và MongoDB. Dự án đã chốt FastAPI và PostgreSQL (CLAUDE.md §3). Với module này, điều đó chỉ ảnh hưởng nguồn nhãn: lấy từ seed PostgreSQL (06 §2.5).

**Câu hỏi mở (gửi nhóm; không chặn flow, flow làm theo quyết định ở trên):**

- **Q1.** Nhóm xác nhận model dự phòng ở mục 6 ý 6 (YOLOv8n-cls ImageNet, 4 nhãn ánh xạ), hay muốn dùng "model rỗng" luôn trả `predictions: []`?
  - Rủi ro của phương án đã chọn: máy không có mạng ở lần nạp đầu thì ultralytics không tải được `yolov8n-cls.pt`, và service trả `503`.
  - Đề xuất: tải sẵn file trong `Dockerfile` hoặc đặt sẵn vào `models/`.
  - Cần xác nhận tên lớp trong `model.names` (dự kiến `barbell`, `dumbbell`, `horizontal_bar`, `parallel_bars`) khi chạy thật. Nếu thiếu, service sẽ log WARNING.
- **Q2.** Phiên bản model fine-tune đang là hằng số `"1.0.0"`. Mỗi lần huấn luyện lại phải sửa code. Có muốn đọc phiên bản từ file `models/equipment/VERSION` hoặc từ biến môi trường mới không? Biến môi trường mới phải sửa `app/core/config.py` (file core, ai-core owner) và `.env.example`.
- **Q3.** Nạp lười làm request đầu tiên chậm (import torch, nạp hoặc tải trọng số), có thể vượt timeout 10 giây của backend. Khi đó người dùng đầu tiên nhận `503`. Có muốn warm-up nền lúc khởi động không? Việc này phải sửa `app/main.py` (core). Đề xuất đồng thời ghi vào 06 §2.2 rằng `equipment` là model không bắt buộc, và `/health` hiện `null` trước khi nạp.
- **Q4.** Tài liệu lệch với code:
  - 06 §4 ghi `ai-services/src/common/contracts.py`, thực tế là `ai-services/app/contracts.py`;
  - `docs/features/equipment-recognition.md` ghi `ai-services/src/equipment-recognition/`, thực tế là `app/equipment/`.
  - Đề xuất sửa tài liệu theo CLAUDE.md §5. `docs/` là file bảo vệ nên module không tự sửa.
- **Q5.** Đề xuất ghi vào 06 §2.4 các quy tắc module đã chốt, để hai phía cùng một nguồn:
  - top-5, làm tròn 4 chữ số, hoà thì sắp theo `label`, bỏ giá trị bằng 0;
  - `400 bad_request` cho ảnh rỗng, lớn hơn 10 MiB, không giải mã được hoặc sai định dạng.
- **Q6.** Hợp đồng AI nhận cả WebP, nhưng backend chỉ gửi JPEG/PNG (Q10 của `equipment-recognition`). Có mở WebP/HEIC ở backend không?
- **Q7.** Xác nhận: khi `best.pt` có nhưng hỏng hoặc không đúng 27 lớp thì trả `503` (lộ lỗi triển khai), thay vì lặng lẽ chuyển sang model dự phòng.

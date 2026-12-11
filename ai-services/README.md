# Smart Workout AI - AI Services

> FastAPI nội bộ phục vụ backend: dự đoán phục hồi cơ, nhận diện thiết bị, và worker phân tích video.
> Hợp đồng với backend: **`docs/architecture/06-ai-contracts.md`** (đọc trước khi sửa bất kỳ code nào ở đây).
> Chuẩn code Python: `docs/guides/coding-standards.md`. Nguồn dữ liệu và luật tư thế: `AGENT_RESOURCES.md`.

## Cấu trúc

```
ai-services/
├── app/
│   ├── main.py            # create_app(): middleware X-Request-ID, handler lỗi, router — file core
│   ├── contracts.py       # model Pydantic của hợp đồng (06-ai-contracts §2) — file core
│   ├── core/              # config, errors (format lỗi chung), logging, models (sổ đăng ký model cho /health) — file core
│   ├── api/
│   │   ├── router.py      # mỗi module thêm 1 dòng import + 1 dòng include_router, theo chữ cái
│   │   └── health.py      # GET /health
│   └── <module>/          # code của từng module (vd recovery/, equipment/, video_worker/)
├── tests/                 # pytest; conftest.py (client, sổ đăng ký model sạch mỗi test) — file core
├── models/                # trọng số model, KHÔNG commit (.gitignore)
├── notebooks/             # R&D, huấn luyện
├── requirements.txt       # API + test + lint (nhẹ, không cần GPU) — CI và agent flow dùng file này
└── requirements-ml.txt    # torch, ultralytics, mediapipe, opencv — cài thêm khi chạy model thật / Docker
```

Quy tắc:
- Đường dẫn và field đúng `06-ai-contracts.md`. Lỗi luôn `raise AppError` hoặc lớp con (`app/core/errors.py`), body `{"error": {code, message, details, request_id}}`, chỉ mã đã đăng ký.
- Model nạp lười (lazy) và đăng ký vào `app.core.models.registry` để `/health` báo đúng. Import `torch`/`ultralytics`/`mediapipe` **bên trong** hàm nạp model, để test và CI chạy được mà không cần các gói này.
- Test dùng model giả cùng giao diện; không tải model, không gọi mạng.

## Cài đặt và chạy

```powershell
py -3.12 -m venv ai-services\.venv
ai-services\.venv\Scripts\python -m pip install -r ai-services\requirements.txt
# Khi cần model thật:
ai-services\.venv\Scripts\python -m pip install -r ai-services\requirements-ml.txt

cd ai-services
copy .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --port 8001 --reload
```

Kiểm tra: `GET http://localhost:8001/health`. Backend trỏ `AI_SERVICE_URL=http://localhost:8001` (docker-compose: `http://ai-services:8001`).

## Chạy worker video

Worker là tiến trình riêng (không có route trong API), nhận job từ backend theo `06-ai-contracts.md` §3. Cần:
- đã cài `requirements-ml.txt` (YOLOv8-Pose, OpenCV);
- `AI_WORKER_TOKEN` trong `.env` trùng với backend (≥ 32 ký tự ngoài `development`), `BACKEND_URL` trỏ tới backend;
- luật tư thế đọc từ `shared/constants/pose-rules.json` ở gốc repo.

```powershell
cd ai-services
.venv\Scripts\python -m app.video_worker [--worker-id <id>]
```

`--worker-id` mặc định là `<hostname>-<pid>`. Mã thoát: `0` dừng bình thường (kể cả Ctrl+C); `1` không nạp được model; `2` lỗi cấu hình (thiếu/ngắn token, luật không đọc được) hoặc backend từ chối token.

## Test, lint

```powershell
cd ai-services
.venv\Scripts\python -m pytest --cov=app
.venv\Scripts\python -m ruff check .
.venv\Scripts\python -m mypy app/
```

### Test thật với YOLOv8 / OpenCV / video nhiều nhiễu

Cần cài thêm `requirements-ml.txt` và `ffmpeg` (hoặc chạy trong container `ai-services`):

```bash
cd ai-services
# Tải bộ video/ảnh gym thật (Creative Commons) vào datasets/
python -m app.eval.fetch_samples --out-dir ../datasets
# Chạy bộ test tích hợp ML thật (CI nhẹ sẽ tự skip nhóm real_ml)
pytest -m real_ml -v
# Chạy benchmark so sánh Raw vs Stabilized (SubjectTracker + PoseStabilizer + H.264) qua 7 mức nhiễu
python -m app.eval.benchmark --datasets-dir ../datasets
```

Xem thêm `datasets/README.md` để thêm video quay trực tiếp bằng điện thoại.

Agent flow: spec có `target: ai-services` (xem `scripts/agent-flow/README.md`).

## Dữ liệu đánh giá công khai

Chuẩn hoá bộ dữ liệu công khai (Penn Action, COCO val2017) về định dạng ground truth chung để đánh giá độ chính xác khớp 2D (chi tiết trong `docs/features/ai-pose-eval-data.md`). Danh mục nguồn tải, mã băm SHA-256 và giấy phép của từng bộ nằm tại `datasets/public/manifest.json`.

- Đặt biến môi trường `AI_EVAL_PUBLIC_DATA_DIR` (hoặc truyền `--data-dir <đường dẫn>`) trỏ tới một thư mục **nằm ngoài repo**; biến này tách biệt với `AI_EVAL_DATASETS_DIR` của `tests/test_real_ml.py`. Không commit dữ liệu thật hay file JSONL/thống kê sinh ra.
- Bố cục bên trong thư mục dữ liệu: `raw/<dataset>/`, `extracted/<dataset>/`, `gt/<dataset>/<split>.jsonl`, `gt/stats.json`, `sequences/`, `runs/`.
- Tự tải thủ công từng archive theo URL trong `datasets/public/manifest.json` vào đúng `raw/<dataset>/`, sau đó chạy CLI từ `ai-services/` (truyền thư mục dữ liệu qua biến môi trường hoặc `--data-dir`, không `cd` vào thư mục dữ liệu):

```powershell
cd ai-services
.venv\Scripts\python -m app.eval.pose_data verify --data-dir <duong-dan-ngoai-repo>
.venv\Scripts\python -m app.eval.pose_data extract --dataset penn_action --data-dir <duong-dan-ngoai-repo>
.venv\Scripts\python -m app.eval.pose_data extract --dataset coco_val2017 --data-dir <duong-dan-ngoai-repo>
.venv\Scripts\python -m app.eval.pose_data convert-penn [--fitness-only] --data-dir <duong-dan-ngoai-repo>
.venv\Scripts\python -m app.eval.pose_data convert-coco --data-dir <duong-dan-ngoai-repo>
.venv\Scripts\python -m app.eval.pose_data stats --data-dir <duong-dan-ngoai-repo>
```

Lệnh `convert-penn` cần `scipy` (đã có trong `requirements-ml.txt`). Mã thoát: `0` thành công; `1` kiểm tra thất bại (`verify` có `mismatch`/`missing`) hoặc dữ liệu/archive sai contract/không an toàn; `2` lỗi cấu hình hoặc thiếu thư viện.

Các file ví dụ hợp lệ cho contract chuỗi landmark (C4) và kết quả replay (C5) nằm tại `shared/eval-contracts/`.

## Đánh giá độ chính xác khớp

Bộ công cụ đánh giá độ chính xác khớp (PCK, PDJ, NME), sai số góc (MAE, RMSE, Bland–Altman), độ bền dưới nhiễu (E4) và độ trễ suy luận trên dữ liệu GT công khai (chi tiết trong `docs/features/ai-pose-keypoint-eval.md`). Chạy từ `ai-services/`, truyền thư mục dữ liệu ngoài repo qua `--data-dir <đường dẫn>` hoặc biến môi trường `AI_EVAL_PUBLIC_DATA_DIR`:

```powershell
cd ai-services
# 1) Chạy dự đoán (ghi C3 vào <data_dir>/runs/<run_id>/pred-*.jsonl)
.venv\Scripts\python -m app.eval.pose_accuracy predict --data-dir <duong-dan-ngoai-repo> --dataset penn_action --split test --fitness-only --stride 4 --runner blazepose --variant full --mode video --task <duong-dan>/pose_landmarker_full.task --condition clean --protocol full_frame --run-id 20261213-e1-base
.venv\Scripts\python -m app.eval.pose_accuracy predict --data-dir <duong-dan-ngoai-repo> --dataset penn_action --split test --fitness-only --stride 4 --runner yolo --weights <duong-dan>/yolov8n-pose.pt --condition clean --protocol full_frame --run-id 20261213-e1-base
# 2) Chấm chỉ số và xuất báo cáo (metrics-*.json, pck_per_joint.csv, angles.csv, summary.md, run-manifest.json, PNG khi có matplotlib)
.venv\Scripts\python -m app.eval.pose_accuracy score --data-dir <duong-dan-ngoai-repo> --run-id 20261213-e1-base --out ../docs/research/pose-accuracy/results/20261213-e1-base --n-boot 1000 --seed 0
# 3) So sánh cặp hai file dự đoán C3 theo cụm video/ảnh (pck_torso@0.2 | pck_bbox@0.2 | nme_torso)
.venv\Scripts\python -m app.eval.pose_accuracy compare --data-dir <duong-dan-ngoai-repo> --a <file-pred-a.jsonl> --b <file-pred-b.jsonl> --metric pck_torso@0.2 --out compare.json --seed 0
```

Chạy `predict` với model thật cần `requirements-ml.txt`; khi thiếu `matplotlib`, lệnh `score` tự bỏ bước vẽ PNG và ghi chú trong `summary.md`. Mã thoát: `0` thành công; `1` dữ liệu sai contract (`EvalContractError`); `2` lỗi cấu hình hoặc thiếu thư viện (`EvalConfigError`, `EvalDependencyError`).

## Fine-tune YOLOv8-Pose

Bộ công cụ fine-tune YOLOv8-Pose trên tập `train` của Penn Action (các lớp động tác thể hình) cho worker phân tích video (chi tiết trong `docs/features/ai-pose-finetune.md`).

- **Quy ước trọng số cục bộ:** đặt trọng số fine-tune tại `MODELS_DIR/pose/best.pt`. Worker nạp theo thứ tự ưu tiên: `MODELS_DIR/pose/best.pt` → `MODELS_DIR/pose/yolov8n-pose.pt` → tên `"yolov8n-pose.pt"` (Ultralytics tự tải). **Không commit `*.pt`** (đã có trong `.gitignore`).
- **Không đặt mặc định phần cứng/vùng:** CLI `vertex-job` không có giá trị mặc định cho `--region`, `--machine-type`, `--accelerator-type` hay `--image-uri`; tra trang chính thức của Vertex AI lúc chạy. Cấu hình gợi ý: `g2-standard-8` + 1 × `NVIDIA_L4` (dự phòng `n1-standard-8` + 1 × `NVIDIA_TESLA_T4`), **trần chi phí 30 USD**. Dự phòng Colab/Kaggle dùng `notebooks/finetune_yolov8_pose_colab.ipynb` với cùng `app/eval/finetune/train.py`.
- **Xác thực Google Cloud:** chạy thủ công `gcloud auth login`; **không commit khoá service account**.

Các lệnh CLI (`python -m app.eval.finetune`, chạy từ `ai-services/`, mã thoát `0` thành công, `1` lỗi contract, `2` lỗi cấu hình) và trình tự thủ công:

```bash
cd ai-services

# 1) Chạy YOLOv8n-pose gốc trên tập train Penn Action để tạo file dự đoán C3 căn trái/phải
python -m app.eval.pose_accuracy predict \
  --dataset penn_action --split train --fitness-only --stride 4 \
  --runner yolo --weights yolov8n-pose.pt --condition clean --protocol full_frame \
  --run-id <run-id-align>

# 2) Xuất dữ liệu YOLO-pose (chia theo video, căn trái/phải, nén penn_fitness.zip)
python -m app.eval.finetune export-yolo \
  --fitness-only --stride 4 --val-frac 0.1 --seed 20261210 \
  --align-lr <file-C3-vua-tao> --zip

# 3) Tải penn_fitness.zip, app/eval/finetune/train.py và yolov8n-pose.pt lên bucket GCS
# 4) Sinh cấu hình job Vertex AI (smoke test 1 giờ; sau đó YOLOv8n ~5 giờ, YOLOv8s ~7 giờ) và chạy đúng lệnh gcloud in ra
python -m app.eval.finetune vertex-job \
  --region <region> --machine-type g2-standard-8 \
  --accelerator-type NVIDIA_L4 --accelerator-count 1 \
  --image-uri <vertex-pytorch-gpu-image-uri> \
  --bucket <ten-bucket> --run-name smoke --timeout-hours 1 \
  --out vertex-smoke.json

# 5) Sau khi tải kết quả từ bucket về thư mục cục bộ, ghi hồ sơ job C8 (run-manifest.json)
python -m app.eval.finetune manifest \
  --run-dir <thu-muc-ket-qua> --provider vertex \
  --gcloud-output <file-log-gcloud> --region <region> \
  --machine-type g2-standard-8 --accelerator-type NVIDIA_L4 --accelerator-count 1 \
  --image-uri <vertex-pytorch-gpu-image-uri> --price-per-hour <gia-usd-gio> --duration-s <giay>

# 6) Chép best.pt vào MODELS_DIR/pose/best.pt, đánh giá trước/sau bằng `python -m app.eval.pose_accuracy` (predict/score/compare)
# 7) Sinh model card Markdown
python -m app.eval.finetune model-card \
  --summary <thu-muc-ket-qua>/train-summary.json \
  --before <metrics-penn-truoc.json> --before <metrics-coco-truoc.json> \
  --after <metrics-penn-sau.json> --after <metrics-coco-sau.json> \
  --manifest <thu-muc-ket-qua>/run-manifest.json \
  --out <thu-muc-ket-qua>/model-card.md
```

## Bộ tiêu chuẩn bài tập v3

Bộ công cụ quản lý nguồn gốc ngưỡng (`shared/constants/pose-rules-provenance.json`, C6), nạp EC3D an toàn, mô phỏng góc đặt camera (E3), hiệu chỉnh ngưỡng ROM/ROC (E6) và sinh thẻ luật Markdown cho `05-exercise-standards.md` (chi tiết trong `docs/features/ai-pose-standards-v3.md`).

- **Không sửa `shared/constants/pose-rules.json`:** mọi lệnh chỉ sinh bảng đề xuất (`proposals.json`, `proposals.md`), cập nhật provenance khi có `--update-provenance`, hoặc xuất thẻ luật; việc đổi ngưỡng do nhóm duyệt rồi áp ở module `fe-pose-rules-v3`.
- **Dữ liệu ngoài repo:** `convert-ec3d` ghi `gt/ec3d/sequences.jsonl` vào thư mục ngoài repo qua `--data-dir <đường dẫn>` hoặc `AI_EVAL_PUBLIC_DATA_DIR`. Không commit dữ liệu EC3D hay kết quả sinh từ dữ liệu thật (chỉ commit `shared/constants/pose-rules-provenance.json` sinh từ luật và `literature.json`).

Chạy từ `ai-services/`:

```bash
cd ai-services

# 1) Kiểm global pickle EC3D (không nạp trước khi kiểm); nếu chỉ gồm 3 global numpy hợp lệ sẽ in thêm thống kê chuỗi
python -m app.eval.standards inspect-ec3d --raw <duong-dan>/data_3D.pickle

# 2) Đổi EC3D sang JSONL ngoài repo (<data_dir>/gt/ec3d/sequences.jsonl)
python -m app.eval.standards convert-ec3d --raw <duong-dan>/data_3D.pickle --data-dir <duong-dan-ngoai-repo>

# 3) Sinh hoặc cập nhật shared/constants/pose-rules-provenance.json từ pose-rules.json và literature.json
python -m app.eval.standards init-provenance [--literature <file>] [--accessed YYYY-MM-DD]

# 4) Kiểm schema C6 và độ phủ 15 bài tập (SHA-256 bytes thô, đủ item, không item thừa)
python -m app.eval.standards check

# 5) Mô phỏng góc đặt camera E3 (dùng chuỗi correct của EC3D hoặc khung xương tổng hợp --synthetic)
python -m app.eval.standards yaw-sim (--sequences <jsonl> | --synthetic) --yaw 0:90:5 --pitch 0,15,30 --max-err 5,10 --out <thu-muc-ra>

# 6) Hiệu chỉnh ngưỡng E6 (ROM Penn train + ROC EC3D train + ánh xạ C7 clean), xuất proposals.json và proposals.md
python -m app.eval.standards calibrate --penn-train <penn-train.jsonl> --ec3d <ec3d-sequences.jsonl> --metrics <metrics-clean.json> --out <thu-muc-ra> [--update-provenance]

# 7) Sinh tài liệu thẻ luật Markdown
python -m app.eval.standards cards [--proposals <proposals.json>] --out <file.md>
```

Mã thoát CLI: `0` thành công; `1` kiểm tra thất bại (`check` thiếu/thừa item hoặc lệch `rules_sha256`, hoặc dữ liệu sai contract `EvalContractError`); `2` lỗi cấu hình, thiếu tệp/thư viện hoặc dữ liệu không an toàn (`EvalConfigError`, `EvalDependencyError`, `UnsafePickleError`, `PoseRulesError`).

## Đánh giá đếm rep và bắt lỗi

Bộ công cụ đánh giá đếm rep (E7), bắt lỗi form (E8) kèm số lần báo nhầm mỗi phút trên chuỗi làm đúng (E11), độ khớp giữa engine app (TypeScript) và worker (Python) trên cùng chuỗi landmark C4, cùng tốc độ xử lý video của worker (E10) (chi tiết trong `docs/features/ai-pose-rep-form-eval.md`).

- **Dữ liệu và đầu ra ngoài repo:** dữ liệu đầu vào và mọi tệp C4, C5 hay báo cáo sinh từ dữ liệu thật đều đặt ngoài repo, không commit.
- **RepCount-A là tuỳ chọn:** kết quả chính đánh giá trên EC3D (mỗi chuỗi là 1 rep); RepCount-A chỉ chạy thêm khi có bộ dữ liệu nhiều rep liên tiếp. Bố cục thư mục `--raw`/`--videos` của RepCount-A gồm `annotation/<split>.csv` và `video/<split>/<name>`; lệnh `convert-repcount` ghi `<data_dir>/gt/repcount_a/<split>.jsonl` qua `--data-dir <đường dẫn>` hoặc biến môi trường `AI_EVAL_PUBLIC_DATA_DIR`.
- **Chạy đối chiếu luật v2 và v3:** truyền tệp luật tuỳ chọn qua `run-py --rules <file>` (bản v2 lấy bằng `git show <commit>:shared/constants/pose-rules.json > <duong-dan-ngoai-repo>/pose-rules-v2.json`). Mã băm `rules_sha256` được ghi trong từng tệp C5 và lệnh `parity` đánh dấu cờ `is_same_rules`.
- **Khác biệt đã biết của worker:** báo cáo `parity` liệt kê sẵn các khác biệt đã biết của worker Python so với app TypeScript (debounce theo khung thay vì thời gian, reset bộ lọc theo `>` thay vì `>=`, không ghi mã partial vào số đếm lỗi, `evaluated_frames` và `count_unit`) như một hạn chế.

Chạy từ `ai-services/`:

```bash
cd ai-services

# 1) Sinh chuỗi landmark C4 2D có nhiễu từ tập test EC3D và C7 BlazePose Full
python -m app.eval.rep_form synth-ec3d \
  --ec3d <duong-dan-ngoai-repo>/gt/ec3d/sequences.jsonl \
  --metrics <duong-dan-ngoai-repo>/metrics-blazepose-full-clean.json \
  --seed 0 --split test \
  --out <duong-dan-ngoai-repo>/sequences/ec3d-test

# 2) Replay TypeScript bằng lệnh của module `fe-pose-engine-v3` cho thư mục C5 `ts` (<duong-dan-ngoai-repo>/runs/ec3d-c5/ts)

# 3) Chạy engine Python của worker trên chuỗi C4 để sinh thư mục C5 `py` (thêm `--rules <file>` khi chạy luật v2)
python -m app.eval.rep_form run-py \
  --sequences <duong-dan-ngoai-repo>/sequences/ec3d-test \
  --out <duong-dan-ngoai-repo>/runs/ec3d-c5/py

# 4) Chấm bắt lỗi form (E8) và số lần báo nhầm mỗi phút (E11)
python -m app.eval.rep_form score-form \
  --pred <duong-dan-ngoai-repo>/runs/ec3d-c5/py \
  --sequences <duong-dan-ngoai-repo>/sequences/ec3d-test \
  --out <duong-dan-ngoai-repo>/reports/form

# 5) So khớp kết quả app (`ts`) và worker (`py`)
python -m app.eval.rep_form parity \
  --a <duong-dan-ngoai-repo>/runs/ec3d-c5/ts \
  --b <duong-dan-ngoai-repo>/runs/ec3d-c5/py \
  --out <duong-dan-ngoai-repo>/reports/parity

# 6) Chạy worker trên video thật để đo tốc độ xử lý E10 (tốc độ ghi vào `_speed.json`)
python -m app.eval.rep_form run-py \
  --videos <duong-dan-ngoai-repo>/videos/squat \
  --weights models/pose/best.pt --exercise <slug> \
  --out <duong-dan-ngoai-repo>/runs/video-speed

# 7) Tuỳ chọn RepCount-A: chuyển nhãn -> xuất C4 -> chạy engine Python -> chấm đếm rep E7 (`--gt` là JSONL RepCount hoặc thư mục C4 EC3D)
python -m app.eval.rep_form convert-repcount \
  --raw <duong-dan-ngoai-repo>/raw/repcount_a --split test \
  --classes squat,push_up,pull_up,bench_pressing \
  --data-dir <duong-dan-ngoai-repo>
python -m app.eval.rep_form export-landmarks \
  --task <duong-dan-ngoai-repo>/pose_landmarker_full.task \
  --videos <duong-dan-ngoai-repo>/raw/repcount_a \
  --labels <duong-dan-ngoai-repo>/gt/repcount_a/test.jsonl \
  --out <duong-dan-ngoai-repo>/sequences/repcount-test
python -m app.eval.rep_form run-py \
  --sequences <duong-dan-ngoai-repo>/sequences/repcount-test \
  --out <duong-dan-ngoai-repo>/runs/repcount-c5/py
python -m app.eval.rep_form score-reps \
  --pred <duong-dan-ngoai-repo>/runs/repcount-c5/py \
  --gt <duong-dan-ngoai-repo>/gt/repcount_a/test.jsonl \
  --out <duong-dan-ngoai-repo>/reports/reps
```

Tệp đầu ra của từng lệnh chấm có tên cố định và tất định (hai lần chạy giống từng byte): `score-reps` ghi `rep_metrics.json`, `rep_metrics.csv`, `rep_metrics.md`; `parity` ghi `parity.json`, `parity.csv`, `parity.md`; `score-form` ghi `form_metrics.json`, `form_per_code.csv`, `form_metrics.md`.

Lệnh `export-landmarks` cần `mediapipe`, còn `run-py --videos` cần `ultralytics` và OpenCV (`requirements-ml.txt`).

Mã thoát CLI: `0` thành công; `1` dữ liệu sai contract (`EvalContractError`, ví dụ `parity` nhầm phía `--a`/`--b`); `2` lỗi cấu hình, thiếu tệp/thư viện (`EvalConfigError`, `EvalDependencyError`, `PoseRulesError`).

## Model dự kiến

| Module | Model | Ghi chú |
|---|---|---|
| `ai-recovery-predict`, `ai-recovery-base-v2` | Heuristic `heuristic-v2` (tham số có nguồn: `shared/constants/recovery-provenance.json`) | PyTorch là hướng phát triển |
| `ai-equipment-classify` | YOLOv8-cls (fine-tune `datasets/gym-equipment`) | Thiếu trọng số thì dùng model dự phòng, `model_version` có hậu tố `-fallback` |
| `ai-video-worker` | YOLOv8-Pose + OpenCV | Luật tư thế và FSM đếm rep dùng chung `shared/constants/pose-rules.json` với app |

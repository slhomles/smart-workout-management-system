---
module: ai-pose-finetune
branch: feat/add-pose-finetune
commit_scope: ai-pose-finetune
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Fine-tune YOLOv8-Pose trên dữ liệu công khai (công cụ, job Vertex AI, nạp trọng số)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Cải tiến mô hình cho luồng phân tích video (worker, chức năng 5 phương án 1B và chức năng 6) bằng cách fine-tune YOLOv8-Pose trên
tập train của Penn Action (các lớp động tác tập luyện), rồi đo trước/sau bằng công cụ của module `ai-pose-keypoint-eval` (thí
nghiệm E9). Module này cung cấp:
- bộ chuyển GT (C2) sang định dạng YOLO-pose, chia theo video, không bao giờ lấy dữ liệu test;
- `train.py` chạy được trên máy cục bộ, Vertex AI custom training và Colab/Kaggle;
- bộ dựng cấu hình job Vertex AI (chỉ sinh file và in lệnh, không gọi mạng), có giới hạn thời gian chạy;
- hồ sơ job (C8 mở rộng) và model card;
- worker nạp trọng số fine-tune theo quy ước file, ghim tham số suy luận, và ghi `model_version` theo mã băm trọng số.

Việc huấn luyện thật do người chạy trên Vertex AI (trần chi phí 30 USD), không phải agent. Không thêm route API.

## 2. Phạm vi

Package mới `ai-services/app/eval/finetune/` cộng sửa nhỏ trong `app/video_worker/pose_model.py`, `worker.py` và
`app/eval/benchmark.py`. Dùng lại `app/eval/pose_data/` (C1, C2, `sampling`, `registry.sha256_file`) và
`app/eval/pose_accuracy/` (C7 `metrics_schema`, C8 `manifest`). Không thêm thư viện; không thêm SDK Google Cloud.

### 2.1. File thêm / sửa

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/eval/finetune/__init__.py`, `__main__.py` | Tạo | Package, điểm vào CLI |
| `ai-services/app/eval/finetune/yolo_export.py` | Tạo | C2 Penn train → YOLO-pose (§2.2) |
| `ai-services/app/eval/finetune/train.py` | Tạo | Script huấn luyện độc lập (§2.3) |
| `ai-services/app/eval/finetune/vertex_job.py` | Tạo | Cấu hình job Vertex AI và lệnh `gcloud` (§2.4) |
| `ai-services/app/eval/finetune/job_manifest.py` | Tạo | Gộp thông tin job vào C8 (§2.5) |
| `ai-services/app/eval/finetune/model_card.py` | Tạo | Model card Markdown (§2.6) |
| `ai-services/app/eval/finetune/cli.py` | Tạo | `export-yolo`, `vertex-job`, `manifest`, `model-card` (§2.7) |
| `ai-services/app/video_worker/pose_model.py` | Sửa | `resolve_pose_weights`, `PREDICT_PARAMS`, `model_version` (§2.8) |
| `ai-services/app/video_worker/worker.py` | Sửa | `_build_result` lấy `model_version` từ estimator (§2.8) |
| `ai-services/app/eval/benchmark.py` | Sửa | Dùng `resolve_pose_weights` thay đoạn tự tính đường dẫn trọng số |
| `ai-services/notebooks/finetune_yolov8_pose_colab.ipynb` | Tạo | Notebook dự phòng Colab/Kaggle (§2.9) |
| `ai-services/tests/test_finetune_*.py` | Tạo | Test `PFTN-01`..`PFTN-12` |
| `ai-services/README.md` | Sửa | Mục "Fine-tune YOLOv8-Pose": quy ước `MODELS_DIR/pose/best.pt`, lệnh §2.7 |

### 2.2. Chuyển sang YOLO-pose (`yolo_export.py`)

`export_yolo(cfg: ExportConfig) -> ExportResult`, `ExportConfig` gồm thư mục dữ liệu, `fitness_only`, `stride`, `val_frac`, `seed`,
`make_zip`, `align_lr_predictions` (đường dẫn file C3 hoặc `None`):
- chỉ đọc `gt/penn_action/train.jsonl`. Bản ghi có `split != "train"` gặp ở bất kỳ đâu → `EvalContractError` (không bao giờ xuất
  dữ liệu test);
- lọc `FITNESS_ACTIONS` khi `fitness_only`, lấy mẫu bằng `pose_data.sampling.sample_frames(stride)`, chia train/val **theo video**
  bằng `split_videos(val_frac, seed)`;
- mỗi bản ghi → ảnh `images/<train|val>/<video_id>_<frame_idx 6 chữ số>.jpg` (chép từ `image_path`) và nhãn cùng tên
  `labels/<train|val>/….txt` gồm một dòng: `0 cx cy w h` rồi 17 bộ `x y v`, chuẩn hoá theo kích thước ảnh, 6 chữ số thập phân, kẹp
  trong [0, 1]. 5 điểm mặt ghi `0 0 0`; khớp SW12 theo `COCO17_IDX`, `v` giữ nguyên, `v = 0` ghi `0 0 0`. Bbox từ `bbox_xyxy`, thiếu
  thì dựng từ khớp có `v > 0` nới 10%; không có khớp nào → bỏ khung, tăng bộ đếm `skipped`;
- **Căn trái/phải trước khi huấn luyện:** nhãn trái/phải của Penn Action không nhất quán ở khoảng 15% video (spec
  `ai-pose-eval-data` §6 ý 2), mà huấn luyện trên nhãn lẫn lộn sẽ dạy model nhầm trái/phải. Khi có `align_lr_predictions` (C3 của
  YOLOv8n-pose gốc chạy trên chính các khung train), với mỗi khung có dự đoán: tính lỗi trung bình của GT và của `flip_lr(GT)` so với dự
  đoán trên các khớp chấm được ở cả hai; nếu lỗi của `flip_lr(GT)` nhỏ hơn 0,8 lần lỗi của GT thì dùng `flip_lr(GT)`. Khung không có dự
  đoán giữ nguyên. Đếm `lr_flipped` vào manifest. Không có file dự đoán thì không lật, và manifest ghi `lr_aligned: false`.
- `data.yaml` viết tay (không cần PyYAML): `train: images/train`, `val: images/val`, `kpt_shape: [17, 3]`,
  `flip_idx: [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]`, `names: {0: person}`, **không** có `path:`;
- `dataset-manifest.json`: `{schema: "sw-yolo-export/v1", source_gt_sha256, n_videos{train, val}, n_images{train, val}, skipped,
  stride, val_frac, seed, fitness_only, lr_aligned, lr_flipped, align_predictions_sha256 | null}`;
- `make_zip` → `penn_fitness.zip` chứa thư mục trên (đường dẫn tương đối).

### 2.3. Script huấn luyện (`train.py`)

File chạy độc lập để chép lên bucket: cấp module **chỉ** import thư viện chuẩn, **không** import `app.*`; `ultralytics` import trong hàm.
- Tham số: `--data` (thư mục có `data.yaml` hoặc file `.zip`, cục bộ hoặc `/gcs/<bucket>/…`), `--output-dir`, `--model`
  (mặc định `yolov8n-pose.pt`), `--epochs 50`, `--patience 10`, `--imgsz 640`, `--batch 32`, `--lr0 0.002`, `--freeze 10`,
  `--seed 0`, `--work-dir` (mặc định thư mục tạm cục bộ), `--print-cli`.
- `--data` là zip: chép về `--work-dir`, giải nén bằng hàm an toàn tối giản viết trong chính file này (từ chối phần tử tuyệt đối,
  chứa `..`, symlink), rồi viết lại `data.yaml` thêm `path: <thư mục tuyệt đối>` (ultralytics hiểu `path` tương đối là tương đối với
  thư mục datasets của nó, không phải với file yaml).
- Đặt `os.environ.setdefault("YOLO_AUTOINSTALL", "false")` trước khi import ultralytics để không tự cài gói trong job.
- Gọi `YOLO(model).train(data=…, epochs, patience, imgsz, batch, lr0, freeze, seed, deterministic=True, project=<work-dir>/runs,
  name="train", exist_ok=True, plots=True)`. Checkpoint chỉ ghi ra đĩa cục bộ.
- Xong mới chép **đúng** các file sau sang `--output-dir`: `best.pt`, `last.pt`, `results.csv`, `args.yaml`, các `*.png` của lần
  train, và `train-summary.json` = `{created_at (UTC, "Z"), ultralytics, torch, cuda_available, gpu_name | null, epochs_run,
  best_epoch | null, best_fitness | null, weights_sha256 (của best.pt), args}`.
- `--print-cli` chỉ in lệnh `yolo pose train …` tương đương rồi thoát `0` (để chạy tay khi cần).

### 2.4. Cấu hình job Vertex AI (`vertex_job.py`)

`build_job_spec(cfg: VertexJobConfig) -> dict` và `gcloud_command(cfg, config_path) -> list[str]`. **Không** gọi `subprocess`, mạng
hay SDK Google. `VertexJobConfig` có các trường **bắt buộc**: `region`, `machine_type`, `accelerator_type`, `accelerator_count`,
`image_uri`, `bucket`, `run_name`, `timeout_hours`; tuỳ chọn: `dataset_zip` (mặc định `penn_fitness.zip`), `model`
(mặc định `yolov8n-pose.pt`), `train_args` (list chuỗi nối vào lệnh train). Thiếu trường bắt buộc → `EvalConfigError` nêu tên trường;
`timeout_hours` ngoài (0, 24] → `EvalConfigError`. Không có giá trị mặc định nào cho vùng, máy, GPU hay URI image.
- Spec trả về (là một CustomJobSpec):
  `{"workerPoolSpecs": [{"machineSpec": {"machineType", "acceleratorType", "acceleratorCount"}, "replicaCount": 1,
  "containerSpec": {"imageUri", "command": ["bash", "-c"], "args": [<script>]}}], "scheduling": {"timeout": "<giây>s"}}`.
- `<script>` là một chuỗi: `pip install --no-cache-dir ultralytics==8.2.0 numpy==1.26.4 && pip uninstall -y opencv-python &&
  pip install --no-cache-dir opencv-python-headless==4.10.0.84 && python /gcs/<bucket>/code/train.py --data
  /gcs/<bucket>/datasets/<dataset_zip> --model /gcs/<bucket>/weights/<model> --output-dir /gcs/<bucket>/runs/<run_name> <train_args>`.
  (Gỡ `opencv-python` vì bản này cần `libGL`, image dựng sẵn không có; không cài `requirements-ml.txt` vì nó kéo `torch` và `mediapipe`
  không cần.)
- File cấu hình ghi bằng `json.dumps(indent=2)` (JSON là YAML hợp lệ, `gcloud` đọc được, không cần PyYAML).
- `gcloud_command` trả `["gcloud", "ai", "custom-jobs", "create", "--region=<region>", "--display-name=<run_name>",
  "--config=<config_path>"]`.
- `parse_job_id(text: str) -> str | None`: tìm `projects/<p>/locations/<r>/customJobs/<số>` trong đầu ra của `gcloud`, trả phần số.

### 2.5. Hồ sơ job (`job_manifest.py`)

`build_job_manifest(run_dir: Path, job: JobInfo) -> dict`: dựng C8 (`pose_accuracy.manifest`) với `job = {provider: local | vertex |
colab | kaggle, job_id, region, machine_type, accelerator_type, accelerator_count, image_uri, started_at, finished_at, duration_s,
price_per_hour_usd, est_cost_usd}`. `price_per_hour_usd` do người nhập; `est_cost_usd = round(price_per_hour_usd · duration_s / 3600, 2)`.
Đọc `train-summary.json` trong `run_dir`, thêm vào `models[]` mục `{model_id, file_name: "best.pt", sha256}`.

### 2.6. Model card (`model_card.py`)

`render_model_card(summary, metrics_before, metrics_after, job) -> str` sinh Markdown gồm các mục: Mô tả, Mục đích sử dụng, Dữ liệu
huấn luyện (Penn Action train, lớp, số ảnh, chia theo video), Cấu hình huấn luyện, Chỉ số trước/sau (PCK@0.2 theo thân và theo bbox,
NME, kiểm tra quên trên COCO), Chi phí và phần cứng, Giấy phép (YOLOv8: AGPL-3.0; Penn Action: chỉ nghiên cứu; trọng số chỉ dùng
cho học thuật), Hạn chế. Thiếu số liệu nào thì ghi "chưa có số liệu", không bịa. Có SHA-256 của `best.pt`.

### 2.7. CLI (`python -m app.eval.finetune`)

Chạy từ `ai-services/`, in bằng `sys.stdout.write`, mã thoát `0` thành công, `2` lỗi cấu hình.

| Lệnh | Việc |
|---|---|
| `export-yolo` | `--data-dir`, `--fitness-only`, `--stride`, `--val-frac`, `--seed`, `--zip`, `--align-lr <file C3>`: ghi vào `<data_dir>/yolo/penn_fitness/` |
| `vertex-job` | Các trường §2.4 thành tham số `--region`, `--machine-type`, `--accelerator-type`, `--accelerator-count`, `--image-uri`, `--bucket`, `--run-name`, `--timeout-hours`, `--out <file>`: ghi cấu hình và in lệnh `gcloud` |
| `manifest` | `--run-dir`, `--provider`, `--job-id` hoặc `--gcloud-output <file>`, `--region`, `--machine-type`, `--accelerator-type`, `--image-uri`, `--price-per-hour`: ghi `run-manifest.json` vào `--run-dir` |
| `model-card` | `--summary`, `--before <metrics.json>`, `--after <metrics.json>`, `--manifest`, `--out <file .md>` |

### 2.8. Worker nạp trọng số fine-tune (`pose_model.py`, `worker.py`, `benchmark.py`)

- `resolve_pose_weights() -> str`: `MODELS_DIR/pose/best.pt` nếu có file → `MODELS_DIR/pose/yolov8n-pose.pt` nếu có file → chuỗi
  `"yolov8n-pose.pt"` (ultralytics tự tải như hiện nay). Đọc cấu hình lúc gọi. `load_pose_estimator()` dùng hàm này.
- `PREDICT_PARAMS = {"imgsz": 640, "conf": 0.25, "iou": 0.7, "max_det": 300, "half": False, "verbose": False}` (đúng mặc định của
  ultralytics 8.2.0, nay ghi rõ để tái lập); estimator gọi `model.predict(frame, **PREDICT_PARAMS)`.
- Estimator có thuộc tính `model_version`: nạp từ file cục bộ → `f"{MODEL_VERSION}+{sha256[:12]}"` (≤ 50 ký tự, giới hạn của
  backend); nạp bằng tên → `MODEL_VERSION`.
- `worker.py:_build_result` lấy `getattr(estimator, "model_version", MODEL_VERSION)`, nên estimator giả trong test cũ vẫn cho `"8.2.0"`.
- Đường gọi, hợp đồng với backend (06-ai-contracts §3) và hành vi khi không có file trọng số giữ nguyên.

### 2.9. Notebook dự phòng

`finetune_yolov8_pose_colab.ipynb` (nbformat 4, không có output, không có token hay đường dẫn cá nhân) gồm các ô: kiểm tra GPU; cài
đúng phiên bản như §2.4; tải zip dữ liệu và `train.py` (người tự đặt đường dẫn Drive); chạy `train.py`; tải kết quả về.

## 3. Ngoài phạm vi

- Không chạy huấn luyện thật, không gọi `gcloud`, không tạo bucket, không tải trọng số.
- Không đổi model realtime trên điện thoại (vẫn BlazePose).
- Không commit trọng số (`*.pt` đã bị gitignore) hay dữ liệu.
- Không sửa file core, `requirements*.txt`, `shared/`, hợp đồng backend.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/ai-pose-eval-data.md` §2, `docs/features/ai-pose-keypoint-eval.md` §2.9–§2.10.
- `docs/architecture/06-ai-contracts.md` §2.4 (quy ước trọng số fine-tune, `model_version` 1–50 ký tự), §3.
- `docs/guides/coding-standards.md` (toàn bộ), `ai-services/README.md`.
- `ai-services/app/video_worker/pose_model.py`, `worker.py`; `ai-services/app/eval/benchmark.py`;
  `ai-services/tests/test_video_worker_*.py` (AVW-12, AVW-17 phải tiếp tục pass).

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`. `ultralytics` là module giả; không mạng, không GPU, không dữ liệu thật.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PFTN-01 | `export_yolo` (dòng nhãn) | Bản ghi đủ khớp; bản ghi thiếu bbox; bản ghi không có khớp nào; toạ độ vượt ảnh | Dòng nhãn đúng: class 0, bbox chuẩn hoá, mặt `0 0 0`, `v` giữ nguyên, toạ độ kẹp [0, 1], 6 chữ số; thiếu bbox → dựng từ khớp nới 10%; không có khớp → bỏ khung, `skipped = 1` |
| PFTN-02 | `data.yaml` | Xuất từ fixture | Đúng `kpt_shape`, `flip_idx`, `names`, không có `path:`; đọc lại bằng phân tích chuỗi đơn giản không cần PyYAML |
| PFTN-03 | `export_yolo` (chia dữ liệu) | 10 video train; rồi một file có bản ghi `split = "test"` | Train và val rời nhau theo video, cùng seed cho cùng kết quả; `dataset-manifest.json` khớp số đếm; gặp bản ghi test → `EvalContractError`, không ghi file nào |
| PFTN-04 | `train.py` (dữ liệu zip) | `--data x.zip` với ultralytics giả; rồi zip có phần tử `../evil` | Giải nén vào `--work-dir`, `data.yaml` có `path:` tuyệt đối trỏ đúng chỗ; zip độc bị từ chối, không ghi file ngoài `--work-dir` |
| PFTN-05 | `train.py` (huấn luyện) | Ultralytics giả ghi lại tham số `train()` và tạo `best.pt`, `last.pt`, `results.csv`, `args.yaml`, `a.png`, `weights/other.bin` | `train()` nhận đúng tham số §2.3 (seed 0, `deterministic=True`, `project` cục bộ); `--output-dir` chỉ có đúng danh sách file §2.3 cộng `train-summary.json` hợp lệ; `--print-cli` in lệnh và thoát `0` mà không gọi `train()`; `YOLO_AUTOINSTALL` được đặt `false` |
| PFTN-06 | `train.py` (độc lập) | Quét AST | Cấp module chỉ import thư viện chuẩn; không import `app` ở bất kỳ đâu trong file |
| PFTN-07 | `build_job_spec` | Thiếu lần lượt từng trường bắt buộc; `timeout_hours = 0` và `25`; cấu hình đủ | Mỗi ca thiếu → `EvalConfigError` nêu đúng tên trường; timeout ngoài khoảng → `EvalConfigError`; cấu hình đủ → đúng cấu trúc §2.4, `replicaCount = 1`, `scheduling.timeout = "<giờ × 3600>s"` |
| PFTN-08 | `gcloud_command`, script trong spec, `cli vertex-job` | Cấu hình đủ; `subprocess.run` và `urllib.request.urlopen` bị patch ném lỗi | Lệnh `gcloud` đúng thứ tự cờ §2.4; script chứa `ultralytics==8.2.0`, gỡ `opencv-python`, và các đường dẫn `/gcs/<bucket>/…`; file cấu hình là JSON đọc lại được; không gọi tiến trình con hay mạng |
| PFTN-09 | `parse_job_id`, `build_job_manifest` | Đầu ra mẫu của `gcloud` có `customJobs/123456`; giá 0,98 USD/giờ, thời lượng 7.200 giây | `parse_job_id` trả `"123456"`; chuỗi không có job → `None`; `est_cost_usd = 1.96`; manifest hợp lệ theo C8, có `job` và `models[]` chứa sha256 của `best.pt` |
| PFTN-10 | `resolve_pose_weights` | Thư mục `MODELS_DIR` tạm: có `pose/best.pt`; chỉ có `pose/yolov8n-pose.pt`; không có gì | Trả lần lượt đường dẫn `best.pt`, đường dẫn `yolov8n-pose.pt`, chuỗi `"yolov8n-pose.pt"`; AVW-17 (d) vẫn pass |
| PFTN-11 | `model_version`, `PREDICT_PARAMS` | Nạp từ file giả trong `MODELS_DIR` tạm; nạp bằng tên; estimator giả không có thuộc tính trong `worker` | Từ file → `"8.2.0+" + sha256[:12]`, độ dài ≤ 50; bằng tên → `"8.2.0"`; worker với estimator giả → `"8.2.0"` (AVW-12 vẫn pass); `predict` của model giả nhận đúng `PREDICT_PARAMS` |
| PFTN-12 | `render_model_card`, notebook | Đủ số liệu; thiếu `metrics_after`; đọc notebook bằng `json` | Đủ các mục §2.6, có SHA-256 và "AGPL-3.0"; thiếu số liệu → "chưa có số liệu"; notebook là JSON nbformat 4 hợp lệ, mọi ô không có output, không chứa chuỗi giống token (`ghp_`, `AIza`, `-----BEGIN`) |
| PFTN-13 | `export_yolo` (căn trái/phải) | 3 khung train: khung 1 GT bị lật so với dự đoán, khung 2 khớp dự đoán, khung 3 không có dự đoán; rồi chạy không có file dự đoán | Khung 1 được ghi bằng `flip_lr(GT)`, khung 2 và 3 giữ nguyên, `lr_flipped = 1`, `lr_aligned = true`, có `align_predictions_sha256`; không có file dự đoán → không khung nào bị lật, `lr_aligned = false` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. **Nền tảng huấn luyện:** Vertex AI custom training do nhóm chạy và chi trả (trần 30 USD, plan §5d); Colab/Kaggle là dự phòng dùng
   cùng `train.py`. Cấu hình đề xuất `g2-standard-8` + 1 × `NVIDIA_L4`, dự phòng `n1-standard-8` + 1 × `NVIDIA_TESLA_T4`; nhưng code
   **không** đặt mặc định cho vùng, máy, GPU hay URI image: người tra trang chính thức lúc chạy. `timeout_hours` gợi ý: smoke test 1,
   YOLOv8n 5, YOLOv8s 7.
2. Dữ liệu trên Vertex đọc qua mount `/gcs/<bucket>` (Cloud Storage FUSE) dưới dạng **một file zip**, vì đọc nhiều ảnh nhỏ qua FUSE chậm.
   Checkpoint ghi đĩa cục bộ, chỉ chép kết quả cuối lên bucket.
3. Không thêm `AI_POSE_WEIGHTS` hay sửa `app/core/config.py`: dùng quy ước file `MODELS_DIR/pose/best.pt`, giống
   `models/equipment/best.pt` ở 06-ai-contracts §2.4.
4. Lệnh thủ công sau khi module merge (người chạy, có `gcloud auth login`, **không** commit khoá service account):
   trước hết chạy YOLOv8n-pose gốc trên khung train (`python -m app.eval.pose_accuracy predict --dataset penn_action --split train
   --fitness-only --stride 4 --runner yolo --weights yolov8n-pose.pt --condition clean --protocol full_frame --run-id <id>`), rồi
   `python -m app.eval.finetune export-yolo --fitness-only --stride 4 --val-frac 0.1 --seed 20261210 --align-lr <file C3 vừa tạo>
   --zip`; chép zip, `train.py` và
   `yolov8n-pose.pt` lên bucket; `vertex-job … --timeout-hours 1 --run-name smoke` rồi chạy đúng lệnh `gcloud` in ra; đo thời gian mỗi
   epoch, tính lại chi phí; chạy job YOLOv8n rồi YOLOv8s; chép kết quả về; `manifest --provider vertex …`; chép `best.pt` vào
   `MODELS_DIR/pose/`; chạy `python -m app.eval.pose_accuracy compare` (E9) rồi `model-card`.
5. Khi đánh giá chỉ dùng 12 khớp SW12; 5 điểm mặt được ghi `0 0 0` nên độ tin cậy điểm mặt của model sau fine-tune không có ý nghĩa.
6. Mọi hàm theo `coding-standards.md` §1. Không làm gãy test có sẵn, đặc biệt AVW-12 và AVW-17.

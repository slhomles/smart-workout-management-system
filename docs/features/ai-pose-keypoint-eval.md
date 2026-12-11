---
module: ai-pose-keypoint-eval
branch: feat/add-pose-keypoint-eval
commit_scope: ai-pose-keypoint-eval
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Đánh giá độ chính xác khớp và sai số góc (harness E1, E2, E4)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Trả lời bằng số liệu câu hỏi "đã đánh giá độ chính xác của mô hình xác định khớp chưa, và góc đo được có tin được không".
Module dựng bộ công cụ chạy trên máy tính (CPU):
- chạy **đúng** model app dùng (MediaPipe Pose Landmarker, file `.task` đã ghim) và **đúng** estimator của worker video
  (YOLOv8-Pose qua `app/video_worker/pose_model.py`) trên ground truth (GT) công khai của module `ai-pose-eval-data`;
- tính độ chính xác khớp (PCK, NME, tỉ lệ phát hiện), sai số góc theo đúng các góc mà luật tư thế dùng (MAE, RMSE, Bland–Altman),
  độ bền dưới nhiễu, độ trễ suy luận, kèm khoảng tin cậy 95% bootstrap theo video;
- ghi kết quả máy đọc được (C7 `metrics.json`), hồ sơ tái lập (C8 `run-manifest.json`) và báo cáo Markdown/CSV/PNG.

Thuộc chức năng 5 và 6. Là thí nghiệm E1 (độ chính xác khớp), E2 (sai số góc), E4 (độ bền) và phần desktop của E10 (độ trễ)
trong `docs/research/pose-accuracy/`. Không thêm route API.

## 2. Phạm vi

Package mới `ai-services/app/eval/pose_accuracy/`. Dùng lại package `app/eval/pose_data/` (C1, C2, lỗi, `paths`) của module
`ai-pose-eval-data`. `mediapipe`, `ultralytics`, `torch`, `cv2`, `matplotlib` chỉ import bên trong hàm. Agent không có mạng,
không có dữ liệu hay trọng số thật: test dùng runner giả, ảnh giả tạo bằng Pillow và fixture tổng hợp.

### 2.1. File thêm / sửa

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/eval/pose_accuracy/__init__.py`, `__main__.py` | Tạo | Package, điểm vào CLI |
| `ai-services/app/eval/pose_accuracy/predictions.py` | Tạo | C3 (§2.2): dataclass, parse, đọc/ghi JSONL |
| `ai-services/app/eval/pose_accuracy/metrics_keypoint.py` | Tạo | PCK, NME, tỉ lệ phát hiện (§2.3) |
| `ai-services/app/eval/pose_accuracy/stats.py` | Tạo | Bootstrap theo cụm, so sánh cặp (§2.4) |
| `ai-services/app/eval/pose_accuracy/angles.py` | Tạo | Danh mục phép đo lấy từ luật, đo cùng bên (§2.5) |
| `ai-services/app/eval/pose_accuracy/agreement.py` | Tạo | MAE, RMSE, bias, LoA, coverage, hồi quy (§2.6) |
| `ai-services/app/eval/pose_accuracy/runners.py` | Tạo | `BlazePoseRunner`, `YoloRunner` (§2.7) |
| `ai-services/app/eval/pose_accuracy/conditions.py` | Tạo | Điều kiện nhiễu E4 (§2.8) |
| `ai-services/app/eval/pose_accuracy/predict.py` | Tạo | Chạy runner trên GT, ghi C3 (§2.8) |
| `ai-services/app/eval/pose_accuracy/metrics_schema.py` | Tạo | C7 `sw-metrics/v1`, `sw-compare/v1` (§2.9) |
| `ai-services/app/eval/pose_accuracy/manifest.py` | Tạo | C8 `sw-run/v1` (§2.10) |
| `ai-services/app/eval/pose_accuracy/report.py` | Tạo | `metrics.json`, CSV, `summary.md`, PNG (§2.11) |
| `ai-services/app/eval/pose_accuracy/cli.py` | Tạo | `predict`, `score`, `compare` (§2.12) |
| `ai-services/tests/test_pose_accuracy_*.py` | Tạo | Test `PKEV-01`..`PKEV-14` |
| `ai-services/mypy.ini` | Sửa | Thêm `[mypy-matplotlib.*]` và `[mypy-PIL.*]` nếu chưa có, `ignore_missing_imports = True` |
| `ai-services/README.md` | Sửa | Mục "Đánh giá độ chính xác khớp": các lệnh §2.12 |

### 2.2. C3: dự đoán `sw-pred/v1` (`predictions.py`)

Một dòng JSONL mỗi bản ghi GT đã chạy. File `<data_dir>/runs/<run_id>/pred-<model_key>-<condition>-<protocol>.jsonl`
(không commit). `model_key` là phần trước `@` của `model_id`.

| Field | Quy tắc |
|---|---|
| `schema` | đúng `"sw-pred/v1"` |
| `run_id` | str khớp `^[a-z0-9][a-z0-9._-]{2,63}$` |
| `sample_id`, `video_id`, `frame_idx` | chép từ bản ghi GT (C2) |
| `model_id` | str dạng `<tên>@<phiên bản thư viện>+<sha256[:12] của file trọng số>`, vd `blazepose-full@0.10.14+5134a3aad27a` |
| `condition` | tên điều kiện §2.8 |
| `protocol` | `"full_frame"` \| `"gt_crop"` |
| `detected` | bool |
| `joints` | null khi `detected = false`; nếu không, đúng 12 phần tử `[x, y, score]` theo SW12, pixel ảnh gốc, `score ∈ [0, 1]` (visibility của MediaPipe, confidence của YOLO) |
| `latency_ms` | số ≥ 0 \| null: chỉ thời gian gọi model, không gồm đọc ảnh hay áp nhiễu |
| `is_warmup` | bool: 10 lời gọi đầu tiên của mỗi lần chạy `predict` |

### 2.3. Độ chính xác khớp (`metrics_keypoint.py`)

- Chỉ khớp GT có `v = 2` được chấm (tuỳ chọn `include_occluded=True` thì cả `v = 1`).
- Hai cách chuẩn hoá, tính riêng:
  - **theo thân**: `torso = max(‖left_shoulder − right_hip‖, ‖right_shoulder − left_hip‖)` trên GT, cần đủ 4 khớp có `v ≥ 1`;
    thiếu thì khung bị loại khỏi chỉ số theo thân và đếm vào `n_excluded_torso`;
  - **theo bbox**: `max(w, h)` của `bbox_xyxy` GT (quy ước thường dùng với Penn Action); không có bbox thì loại khỏi chỉ số này.
- Một khớp là đúng ở ngưỡng α khi `‖pred − gt‖ ≤ α · chuẩn`, với α ∈ {0.05, 0.1, 0.2}.
- Khung `detected = false`: mọi khớp được chấm tính là sai. Báo thêm "PCK khi đã phát hiện" (chỉ trên khung `detected = true`).
- Kết quả: PCK chung và từng khớp SW12 ở 3 ngưỡng × 2 cách chuẩn hoá; NME (trung bình `‖pred − gt‖ / chuẩn`, chỉ khung đã phát
  hiện) chung và từng khớp; tỉ lệ phát hiện = số khung `detected` / số khung.
- **Chịu lật trái/phải theo khung:** nhãn trái/phải của Penn Action không nhất quán (khoảng 15% video, xem spec
  `ai-pose-eval-data` §6 ý 2). Mỗi khung tính lỗi trung bình của GT và của `pose_data.joints.flip_lr(GT)` (lật cả toạ độ lẫn `v`) trên
  các khớp chấm được ở cả hai hướng, chọn hướng lỗi nhỏ hơn rồi chấm. Hai hướng bằng nhau thì giữ GT gốc. Lật cả khung một lần, không
  lật từng khớp, nên model nhầm riêng một chi vẫn bị tính sai. Báo **song song** PCK chặt (theo nhãn đã ánh xạ) và PCK chịu lật, kèm
  `n_flipped_frames`. Với COCO (nhãn nhất quán) hai số gần bằng nhau, dùng làm đối chứng.
- **PDJ theo đúng định nghĩa model card BlazePose GHUM 3D** (Google, 16/04/2021), để so được với số Google công bố: chấm mọi khớp
  GT có `v ≥ 1`; khớp đúng khi trạng thái thấy dự đoán (`score ≥ 0.5`) khớp với nhãn (`v == 2` là thấy) **và** sai số ≤ 0.2 × thân.
  Khung không phát hiện tính mọi khớp là sai.
- Phân tầng theo `(action, view)` của GT; tầng có dưới 2 video ghi `insufficient: true`.

### 2.4. Thống kê (`stats.py`)

- `bootstrap_ci(values_by_cluster, statistic, n_boot=1000, seed=0) -> CI`: lấy mẫu lại **theo cụm** (cụm = `video_id`; bản ghi
  `video_id` null thì mỗi `sample_id` là một cụm), trả `{value, lo, hi}` theo phân vị 2,5% và 97,5%; dưới 2 cụm → `insufficient`.
- `paired_compare(a_by_cluster, b_by_cluster, n_boot, seed) -> Comparison`: chỉ dùng cụm có ở cả hai bên; hiệu trung bình theo cụm,
  CI bootstrap, và p-value hai phía của kiểm định đổi dấu (sign-flip): đếm chính xác khi số cụm ≤ 16, Monte Carlo 10.000 lần với
  `seed` khi lớn hơn.

### 2.5. Phép đo góc lấy từ luật (`angles.py`)

- `measurement_id(item) -> str` cho mọi rep/hold/check trong `shared/constants/pose-rules.json`:
  `angle:<a>-<b>-<c>` (khớp 3 điểm, vd `angle:hip-knee-ankle`), `tilt:<p>-<q>:<axis>` (`segment_tilt`),
  `xalign:<p>-<q>` (`x_alignment`). `knee_valgus` (góc chính diện) bị bỏ qua, ghi vào danh sách `unsupported`.
- `catalog_from_rules(rules) -> dict[str, Measurement]`: tập phép đo duy nhất, mỗi phép đo biết các bài dùng nó.
- `measure(pose17, measurement, min_visibility) -> MeasureResult | None` gọi đúng `geometry.measure_joint`,
  `measure_segment_tilt`, `measure_x_alignment` (không viết lại công thức).
- **Đo cùng bên**: trước hết GT của khung được định hướng trái/phải theo dự đoán (đúng cách chọn hướng chịu lật ở §2.3), để hai bên
  nói về cùng một chi thật. Sau đó bên do `pick_side` chọn trên **dự đoán** (đúng như app) được dùng; góc GT đo trên cùng bên đó bằng
  cách đặt điểm tin cậy của các khớp bên kia về 0 trước khi gọi `geometry`. Điểm tin cậy của GT: `v = 2` → 1.0, còn lại 0.0. `min_visibility` lấy từ
  `pose-rules.json`.

### 2.6. Mức đồng thuận góc (`agreement.py`)

Từ các cặp `(pred, gt)` của một phép đo (lọc theo bài, góc nhìn nếu cần): `n`, `mae`, `rmse`, `bias` (trung bình `pred − gt`),
`sd` (độ lệch chuẩn mẫu, `ddof = 1`), `loa = [bias − 1.96·sd, bias + 1.96·sd]`, `mae_ci95` (bootstrap theo video),
`coverage` (số khung đo được cả hai / số khung đo được GT), và hồi quy OLS `pred = slope·gt + intercept` kèm `r2`, `resid_sd`.
Dưới 3 cặp thì các trường số là null và `insufficient: true`.

### 2.7. Runner (`runners.py`)

Giao diện chung: `predict(image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput(joints: np.ndarray | None, latency_ms: float)`,
`start_video(video_id: str) -> None`, thuộc tính `model_id`. `joints` là mảng `(12, 3)` SW12 pixel. Đo thời gian bằng
`time.perf_counter()` chỉ quanh lời gọi model.

- `BlazePoseRunner(task_path: Path, variant: str, mode: str)`:
  - import `mediapipe` trong hàm;
  - `PoseLandmarker` với `running_mode` IMAGE hoặc VIDEO, `num_poses = 1`, `min_pose_detection_confidence`,
    `min_pose_presence_confidence`, `min_tracking_confidence` đều 0.5 (mặc định của MediaPipe, vì app không đặt), không xuất mask;
  - đổi landmark chuẩn hoá sang pixel (`x·w`, `y·h`), `score = visibility`, lấy SW12 qua `BLAZEPOSE33_IDX`;
  - chế độ VIDEO: timestamp truyền vào tăng nghiêm ngặt (trùng thì +1 ms); `start_video` tạo landmarker mới để không mang trạng thái
    tracking sang video khác;
  - `model_id = blazepose-<variant>@<mediapipe.__version__>+<sha256[:12] của file .task>`.
- `YoloRunner(weights: str)`: dùng `app/video_worker/pose_model.py:load_yolo_pose` (đúng estimator và cách chọn người của worker);
  ảnh RGB đổi sang BGR trước khi gọi; `start_video` gọi `reset()`; kết quả 17 × 3 → SW12 qua `COCO17_IDX`;
  `model_id = <tên file không đuôi>@<MODEL_VERSION>+<sha256[:12]>` (không có file cục bộ thì phần hash là `nohash`).

### 2.8. Điều kiện nhiễu và chạy dự đoán (`conditions.py`, `predict.py`)

- Điều kiện: `clean`; `low_light`, `motion_blur`, `camera_shake`, `occlusion`, `combined_gym` qua `app/eval/noise.py:corrupt_frame`
  (ảnh BGR, `rng = np.random.default_rng(seed_for(sample_id))`, `FrameContext(progress=0.5)`); `jpeg_q10` (Pillow nén lại chất lượng
  10); `downscale_0.5`, `downscale_0.25` (Pillow thu nhỏ rồi phóng về kích thước gốc, bilinear). `seed_for` là 32 bit đầu của
  SHA-256 của `sample_id`, nên kết quả tất định. Điều kiện lạ → `EvalConfigError`.
- `predict`: đọc GT (C2) qua `pose_data.records.read_jsonl`, lọc theo dataset, split, `--fitness-only` (`FITNESS_ACTIONS`), lấy mẫu
  bằng `sample_frames`, đọc ảnh bằng Pillow, áp điều kiện, gọi runner, ghi C3.
  - `protocol = full_frame`: chạy trên cả ảnh (Penn Action).
  - `protocol = gt_crop`: cắt theo bbox GT nới 1,25 lần quanh tâm, kẹp trong ảnh, chạy model, đổi toạ độ về ảnh gốc (COCO).
  - Thứ tự xử lý theo `(video_id, frame_idx)`; gọi `start_video` khi sang video mới.

### 2.9. C7: chỉ số `sw-metrics/v1` (`metrics_schema.py`)

Một file `metrics.json` mỗi tổ hợp `model_id × dataset × split × condition × protocol`:
`{schema, model_id, dataset, split, condition, protocol, n_videos, n_frames, n_excluded_torso,
detection_rate{value, lo, hi}, pck{torso|bbox: {"0.05"|"0.1"|"0.2": {value, lo, hi}}}, pck_detected{...cùng dạng}, pck_fliptol{...cùng dạng pck}, n_flipped_frames, pdj{value, lo, hi},
pck_per_joint{torso|bbox: {"0.2": {<khớp SW12>: value}}}, nme{torso|bbox: {value, lo, hi}}, nme_per_joint{torso: {<khớp>: value}},
strata[{action, view, n_videos, pck_torso_02, insufficient}], angles[{measurement, exercises[], view, n, mae, rmse, bias, sd,
loa[2], mae_ci95[2], coverage, fit{slope, intercept, r2, resid_sd}, insufficient}],
latency_ms{p50, p95, mean, n, warmup_excluded}}`. Giá trị không tính được là null.
So sánh cặp `sw-compare/v1`: `{schema, metric, unit: "video", a, b, n_pairs, mean_diff, ci95[2], p_value, method, n_boot, seed}`.
Có `parse_metrics(obj)` và `parse_compare(obj)` kiểm cấu trúc (lỗi `EvalContractError` đúng `path`).

### 2.10. C8: hồ sơ tái lập `sw-run/v1` (`manifest.py`)

`build_run_manifest(...) -> dict` (gom tham số vào dataclass, ≤ 4 tham số):
`{schema: "sw-run/v1", run_id, created_at (UTC, đuôi "Z"), git_sha, git_dirty, command (argv không có đường dẫn tuyệt đối),
seed, datasets[{id, sha256_ok}], models[{model_id, file_name, sha256}], libs{python, numpy, Pillow, mediapipe?, ultralytics?, torch?},
hardware{platform, processor, cpu_count, gpu | null}, job | null}`. `job` dành cho module `ai-pose-finetune`.
Lấy `git_sha` qua hàm được tiêm (test dùng hàm giả). **Không** ghi hostname, username hay đường dẫn tuyệt đối.

### 2.11. Báo cáo (`report.py`)

`score` sinh vào thư mục `--out`: `metrics-<model_key>-<condition>-<protocol>.json` (C7), `pck_per_joint.csv`, `angles.csv`,
`summary.md` (bảng PCK theo model, bảng sai số góc theo phép đo, bảng độ bền theo điều kiện, độ trễ), `run-manifest.json` (C8) và PNG
(biểu đồ Bland–Altman mỗi phép đo, đường PCK theo α) khi có matplotlib. JSON ghi `sort_keys=True`, số thực làm tròn 4 chữ số, nên
chạy lại cùng dữ liệu cho file giống từng byte. Thiếu matplotlib thì bỏ PNG và ghi chú trong `summary.md`.

### 2.12. CLI (`python -m app.eval.pose_accuracy`)

Chạy từ `ai-services/`. Mọi lệnh nhận `--data-dir` (như `pose_data`). In bằng `sys.stdout.write`. Mã thoát `0` thành công,
`2` lỗi cấu hình hoặc thiếu thư viện.

| Lệnh | Tham số chính |
|---|---|
| `predict` | `--dataset penn_action\|coco_val2017`, `--split`, `--fitness-only`, `--stride N`, `--max-per-video N`, `--runner blazepose\|yolo`, `--task <file .task>`, `--variant lite\|full\|heavy`, `--mode image\|video`, `--weights <file .pt>`, `--condition`, `--protocol`, `--run-id`, `--limit N` |
| `score` | `--run-id`, `--out <thư mục>`, `--n-boot 1000`, `--seed 0`, `--include-occluded` |
| `compare` | `--a <file pred>`, `--b <file pred>`, `--metric pck_torso@0.2\|pck_bbox@0.2\|nme_torso`, `--out <file json>`, `--seed 0` |

## 3. Ngoài phạm vi

- Không tải model hay dữ liệu; không chạy model thật trong test.
- Không quét tham số bộ lọc (E5), không hiệu chỉnh ngưỡng (module `ai-pose-standards-v3`), không fine-tune (module `ai-pose-finetune`).
- Không sửa `app/video_worker/`, `app/eval/*.py` có sẵn, `app/eval/pose_data/`, file core, `requirements*.txt`, `shared/`.
- Không commit kết quả chạy thật (người chạy lệnh rồi commit vào `docs/research/pose-accuracy/results/`).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/ai-pose-eval-data.md` §2 (C1, C2, lỗi, `paths`).
- `docs/guides/coding-standards.md` (toàn bộ), `ai-services/README.md`.
- `ai-services/app/video_worker/geometry.py`, `pose_model.py`, `rules.py`; `ai-services/app/eval/noise.py`, `calibrate.py`;
  `shared/constants/pose-rules.json`.

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`. `mediapipe` và `ultralytics` được thay bằng module giả qua
`monkeypatch.setitem(sys.modules, …)` như mẫu AVW-17. Không mạng, không dữ liệu thật.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PKEV-01 | `metrics_keypoint` | 4 khớp `v = 2` lỗi 3/7/15/25 px, thân 100 px; thêm một khớp lỗi đúng 10 px, một khớp `v = 0`, và hai khớp `v = 1` lỗi 5 px với `score` 0.3 và 0.8 | PCK theo thân @0.05/0.1/0.2 của 4 khớp đầu = 0.25/0.5/0.75; khớp lỗi đúng bằng ngưỡng 0.1 tính là đúng; khớp `v = 0` không được chấm; PDJ: khớp `v = 1` với `score` 0.3 tính đúng, với `score` 0.8 tính sai |
| PKEV-02 | `metrics_keypoint` | Khung thiếu `right_hip` GT; khung khác có bbox 200 × 400 | Khung thứ nhất bị loại khỏi chỉ số theo thân, `n_excluded_torso = 1`; chuẩn bbox của khung thứ hai = 400 |
| PKEV-03 | `metrics_keypoint` | Fixture 3 video, một khung `detected = false` | NME, tỉ lệ phát hiện, PCK và "PCK khi đã phát hiện" bằng số tính tay |
| PKEV-04 | `bootstrap_ci` | Cùng dữ liệu, cùng seed hai lần; dữ liệu chỉ có 1 video | Hai lần cho CI giống hệt và `lo ≤ value ≤ hi`; 1 video → `insufficient: true` |
| PKEV-05 | `paired_compare` | 10 cụm đều có hiệu dương; hai bộ dự đoán giống hệt | p-value = 2/1024 (đếm chính xác); bộ giống hệt → `mean_diff = 0`, `p_value = 1` |
| PKEV-06 | `measurement_id`, `catalog_from_rules` | `shared/constants/pose-rules.json` thật; tư thế `KP` gối 90° | Mọi rep/hold/check trừ `knee_valgus` có phép đo; `angle:hip-knee-ankle` đo được 90 ± 0.01 |
| PKEV-07 | `agreement` | Hiệu `pred − gt` = [−2, 0, 2, 4]; rồi dữ liệu `pred = 0.9·gt + 5` | MAE 2, RMSE 2.449, bias 1, LoA [−4.06, 6.06] (2 chữ số); dữ liệu tuyến tính → slope 0.9, intercept 5, r2 = 1 |
| PKEV-08 | `BlazePoseRunner` | `mediapipe` giả ghi lại options và timestamp; ảnh 640 × 480; landmarker giả trả 0 người ở khung cuối | Options đúng §2.7; timestamp VIDEO tăng nghiêm ngặt kể cả khi `t_ms` trùng; toạ độ pixel = chuẩn hoá × kích thước; 33 → SW12 đúng chỉ số; không người → `joints = None`; `model_id` chứa sha12 của file `.task` giả |
| PKEV-09 | `YoloRunner` | `ultralytics` giả, file `.pt` giả trong thư mục tạm, 2 video | Đi qua `load_yolo_pose`; `reset()` được gọi mỗi lần sang video; ảnh truyền vào ở dạng BGR; `model_id` chứa sha12 |
| PKEV-10 | `predict`, `conditions` | Runner giả + 6 ảnh Pillow trong thư mục tạm + GT tổng hợp; chạy `clean`, `low_light`, `downscale_0.5`, `gt_crop` | Ghi C3 hợp lệ, 10 dòng đầu `is_warmup = true`; ảnh nhiễu khác ảnh sạch và chạy lại cho cùng ảnh nhiễu (seed theo `sample_id`); `gt_crop` đổi toạ độ về ảnh gốc đúng; điều kiện lạ → `EvalConfigError` |
| PKEV-11 | `score`, `report` | GT + 2 file C3 tổng hợp; chạy `score` hai lần; rồi chặn import `matplotlib` | `metrics-*.json` hợp lệ theo `parse_metrics`, có `pck_per_joint.csv`, `angles.csv`, `summary.md`; hai lần giống từng byte (trừ PNG); thiếu matplotlib → không có PNG, `summary.md` ghi chú |
| PKEV-12 | `build_run_manifest` | Hàm `git` giả trả SHA cố định; argv có đường dẫn tuyệt đối | Có `git_sha`, `libs`, `models[].sha256`; `created_at` kết thúc bằng `Z`; chuỗi JSON không chứa hostname, username hay đường dẫn tuyệt đối |
| PKEV-13 | `latency_ms` trong C7 | 15 dự đoán với độ trễ biết trước, 10 cái đầu là warm-up | p50, p95, mean, n chỉ tính 5 khung sau; `warmup_excluded = 10` |
| PKEV-14 | AST và mạng | Quét AST `app/eval/pose_accuracy/*.py`; `urllib.request.urlopen` bị patch ném lỗi khi chạy `predict` + `score` trên fixture | Không file nào import `mediapipe`, `ultralytics`, `torch`, `cv2`, `matplotlib`, `scipy` ở cấp module; không gọi mạng |
| PKEV-15 | Chịu lật và đo cùng chi | GT của một khung bị lật trái/phải toàn bộ so với dự đoán nằm đúng vị trí; khung thứ hai không lật; COCO mini không lật; tư thế nghiêng có gối gần 90° và gối xa 120° | PCK chặt của khung thứ nhất thấp, PCK chịu lật của cả hai khung = 1.0, `n_flipped_frames = 1`; COCO: PCK chặt = PCK chịu lật; góc GT đo trên cùng chi vật lý với dự đoán (90°, không phải 120°) |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. Đánh giá **đúng model đang chạy**: file `.task` là bản ghim trong CI (`float16/1`, SHA-256 `5134a3aa…11b1` cho Full, xem
   `frontend/assets/models/README.md`). Runner không tự tải file; đường dẫn truyền qua `--task`.
2. Chênh lệch runtime (app Android dùng `tasks-vision` 0.10.26; môi trường đánh giá Python 3.12 dùng `mediapipe` 0.10.30, vì bản
   0.10.14 ghim trong `requirements-ml.txt` không có cho Python 3.12) là một mối đe doạ tính hợp lệ, ghi trong tài liệu nghiên cứu;
   agent không xử lý. `model_id` và `run-manifest.json` ghi đúng phiên bản thực tế lúc chạy.
3. Chuẩn hoá theo thân theo quy ước FLIC/LSP (đường chéo vai–hông), lấy max hai đường chéo để ổn định khi quay ngang; chuẩn hoá theo
   bbox theo quy ước thường dùng với Penn Action. Báo cả hai. PDJ (§2.3) chép đúng định nghĩa của model card BlazePose GHUM 3D
   ("predicted visibility for it matches ground truth and the absolute 2D Euclidean error … normalized by the 2D torso diameter
   projection is smaller than 20%"), vì Google công bố PDJ trung bình Lite 87,0%, Full 91,8%, Heavy 94,2% trên 1.400 ảnh nội bộ.
4. Khung không phát hiện người bị tính sai toàn bộ (phạt), để không "đẹp số" bằng cách bỏ khung khó.
5. Chạy thật là việc của người, ví dụ (từ `ai-services/`, đã cài `requirements-ml.txt`):
   `python -m app.eval.pose_accuracy predict --dataset penn_action --split test --fitness-only --stride 4 --runner blazepose --variant full --mode video --task <…>/pose_landmarker_full.task --condition clean --protocol full_frame --run-id 20261213-e1-base`
   rồi `score --run-id 20261213-e1-base --out ../docs/research/pose-accuracy/results/20261213-e1-base`.
6. Mọi hàm theo `coding-standards.md` §1. Không làm gãy test có sẵn.

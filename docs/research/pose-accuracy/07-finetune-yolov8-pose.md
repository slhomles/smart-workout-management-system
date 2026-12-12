# 07. Fine-tune mô hình YOLOv8n-Pose trên Vertex AI (E9)

> Trả lời câu hỏi nghiên cứu **RQ6**: *Fine-tune YOLOv8-Pose trên dữ liệu tập luyện (Penn Action train) có cải thiện độ chính xác khớp cho worker không, có giữ được khả năng tổng quát hoá trên COCO và dưới điều kiện nhiễu phòng tập không?*
> Quyết định chính thức tại Cổng 2: **KHÔNG triển khai `best.pt` lên Staging (NO-GO)** — xem phân tích chi tiết ở mục 5.
> Hồ sơ kết quả gốc: [`results/20261211-e9-finetune-r2/`](results/20261211-e9-finetune-r2/) (44 tệp, gồm biểu đồ huấn luyện, đánh giá Stage 6, `model-card.md`, `compare-*.json`), [`results/20261211-e9-noise/`](results/20261211-e9-noise/) (19 tệp Stage 7), và [`results/20261211-e9-finetune/`](results/20261211-e9-finetune/) (lần chạy thử 1). Trọng số `best.pt` (`6,82 MB`, SHA-256 `14a52ba08c6d...`) và các tệp `.jsonl` được lưu trữ riêng trên GCS `gs://smart-workout-ml-asia-southeast1-831135/` (không commit vào Git).

---

## 1. Chuẩn bị dữ liệu huấn luyện và thiết lập thí nghiệm

### 1.1. Xuất dữ liệu YOLO-Pose từ Penn Action `train` (`dataset-manifest.json`)

- **Phạm vi:** Chỉ dùng 7 lớp động tác thể hình trong tập `train` chính thức của Penn Action (`squat`, `pushup`, `pullup`, `bench_press`, `clean_and_jerk`, `jumping_jacks`, `situp`); **tuyệt đối không chạm tập `test`**.
- **Chia `train / val` theo video** (`val_frac = 0,1`, `seed = 0`, `stride = 2`) để tránh rò rỉ khung liền kề giữa train và val:
  - Tập `train`: **`481` video / `20.914` ảnh**.
  - Tập `val`: **`53` video / `2.302` ảnh**.
  - Bỏ qua (`skipped`): `0`.
  - Gói dữ liệu xuất: `penn_fitness.zip` (`469,94 MiB`, `source_gt_sha256 = 7fc0f044...`).
- **Căn trái/phải tự động (`--align-lr`):** dùng dự đoán của `yolov8n-pose.pt` gốc trên tập train (`20,81 MiB`, SHA-256 `2ec4335e...`) để phát hiện và lật lại các khung bị đảo nhãn trái/phải của Penn Action → đã hiệu chỉnh **`810` khung** (`lr_aligned = true`).
- **Quy ước 5 điểm mặt:** vì Penn Action không có 5 điểm mặt kiểu COCO (mũi, 2 mắt, 2 tai), bộ xuất ghi `0 0 0` (không gán nhãn) cho 5 điểm này và giữ nguyên 12 khớp SW12.

### 1.2. Cấu hình huấn luyện (`train.py` trên Vertex AI Custom Job)

- **Mô hình khởi tạo:** `yolov8n-pose.pt` (`ultralytics 8.2.0`, `torch 2.4.0+cu124`).
- **Siêu tham số truyền vào:** `epochs = 50`, `patience = 10` (dừng sớm), `imgsz = 640`, `batch = 32`, `lr0 = 0,002`, `freeze = 10` (đóng băng 10 tầng backbone đầu), `seed = 0`.
- **Sự cố lần chạy 1 và bản vá mã nguồn:** Ở lần chạy thử 1 (`job_id = 8893630423830102016`), image prebuilt `pytorch-gpu.2-4.py310:latest` của Vertex AI cài sẵn thư viện `ray` bản mới xung đột với callback `raytune` của `ultralytics 8.2.0` (`AttributeError: module 'ray.train._internal.session' has no attribute '_get_session'`), làm dừng ở cuối epoch 1. Nhóm đã bổ sung hàm `_disable_external_callbacks` trong `ai-services/app/eval/finetune/train.py` (tắt 9 tích hợp ngoài gồm `raytune`, `wandb`, `mlflow`, `clearml`, `comet`, `dvc`, `hub`, `neptune`, `tensorboard`) kèm unit test hồi quy `test_train_disables_supported_ultralytics_integration_callbacks` (11/11 test pass), sau đó chạy lại thành công ở Job 2 (`1713344505429622784`).

---

## 2. Diễn biến hội tụ huấn luyện (Job 2 — `n1-standard-8 + 1× Tesla T4`)

Trích từ [`results/20261211-e9-finetune-r2/results.csv`](results/20261211-e9-finetune-r2/results.csv):

| Mốc Epoch | `train/pose_loss` | `val/pose_loss` | `Box mAP50` | `Box mAP50-95` | `Pose Precision` | `Pose Recall` | `Pose mAP50` | `Pose mAP50-95` | `lr` thực tế |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Epoch 1 | 3,6798 | 3,1793 | 0,9669 | 0,6911 | 0,7873 | 0,7397 | 0,7244 | 0,4138 | `0,00333` |
| Epoch 3 *(đỉnh warmup)* | 3,5594 | 3,4325 | 0,9549 | 0,6563 | 0,7990 | 0,7081 | 0,7151 | 0,3803 | **`0,00960`** |
| Epoch 10 | 2,8322 | 2,8578 | 0,9676 | 0,7139 | 0,8530 | 0,8050 | 0,8038 | 0,4852 | `0,00822` |
| **Epoch 25 *(đỉnh `best.pt`)*** | **2,4311** | **2,6363** | **0,9750** | **0,7339** | **0,8776** | **0,8419** | **0,8393** | **0,5343** | `0,00525` |
| Epoch 35 *(early stop)* | 2,2561 | 2,6336 | 0,9755 | 0,7396 | 0,8697 | 0,8381 | 0,8280 | 0,5211 | `0,00327` |

- Mô hình chạy **`35/50` epoch** trong **`6.250` giây (`1 giờ 44 phút 10 giây`, trung bình ~2 phút 54 giây/epoch)** trên `n1-standard-8 + T4` (nhanh gấp 1,63× so với `n1-standard-4 + T4` ở lần chạy 1) rồi dừng sớm theo `patience = 10` sau đỉnh tại **Epoch 25** (`best_fitness = 1,32285`, `Pose mAP50` tăng **+11,49 điểm %**, `Pose mAP50-95` tăng **+12,05 điểm %**).
- *Ghi chú kỹ thuật minh bạch:* tệp `train-summary.json` ghi `"best_epoch": 34` vì phiên bản `ultralytics 8.2.0` không gán thuộc tính `trainer.best_epoch`, khiến bộ tổng hợp rơi về `trainer.epoch = 34` (0-indexed); đối chiếu trực tiếp với `results.csv` xác nhận trọng số `best.pt` (`14a52ba08c6d`) chính là checkpoint đỉnh **Epoch 25**.

| Đường cong huấn luyện (`results.png`) | Đường cong Precision–Recall tư thế (`PosePR_curve.png`) |
|---|---|
| ![Đường cong huấn luyện E9](results/20261211-e9-finetune-r2/results.png) | ![Đường cong Pose PR E9](results/20261211-e9-finetune-r2/PosePR_curve.png) |

---

## 3. Kết quả Stage 6: So sánh trước/sau trên Penn Action `test` và kiểm tra quên COCO `val2017`

Toàn bộ đánh giá Stage 6 & Stage 7 chạy trong Job 3 (`2032677866507862016`, `JOB_STATE_SUCCEEDED`, `n1-standard-4 + T4`). Kiểm định thống kê ghép cặp theo video/ảnh (`sign_flip_monte_carlo`, `n_boot = 1.000`, `seed = 0`; trong `compare-*.json`, `mean_diff = base − ft` nên dấu được đổi về `ft − base` trong bảng dưới cho dễ đọc).

### 3.1. Độ chính xác khớp (Penn Action test `11.987` khung và COCO val2017 `2.390` người)

| Tập dữ liệu & giao thức | Chỉ số | `yolov8n-pose` gốc (`c6fa93dd`) | `yolov8n-pose-ft` (`14a52ba08c6d`) | Hiệu (`ft − base`) | Kiểm định ghép cặp (`ft − base` `[CI95]`, `p-value`) |
|---|---|---:|---:|---:|---|
| **Penn Action test** (`full_frame`, `n=547` video) | `detection_rate` | 0,9836 `[0,9763; 0,9897]` | **0,9875** `[0,9822; 0,9918]` | `+0,39 pp` | — |
| *(nt)* | **`PCK_torso@0,2`** | 0,7915 `[0,7556; 0,8217]` | **0,9309** `[0,9203; 0,9403]` | **`+13,94 pp`** | `+0,1264 [+0,1077; +0,1461]`, **`p = 0,0001`** (`n=547`) |
| *(nt)* | **`PCK_bbox@0,2`** | 0,8539 `[0,8184; 0,8850]` | **0,9680** `[0,9599; 0,9753]` | **`+11,41 pp`** | `+0,1131 [+0,0924; +0,1324]`, **`p = 0,0001`** (`n=547`) |
| *(nt)* | `PCK_torso@0,1` / `@0,05` | `0,5835` / `0,3250` | **`0,7715` / `0,4856`** | `+18,80` / `+16,06 pp` | — |
| *(nt)* | `PDJ` | 0,6350 `[0,6045; 0,6623]` | **0,7387** `[0,7186; 0,7575]` | `+10,37 pp` | — |
| *(nt)* | **`NME_torso`** | 0,3356 `[0,2002; 0,5291]` | **0,0928** `[0,0827; 0,1053]` | **−3,62×** | `−0,1378 [−0,1862; −0,0986]`, **`p = 0,0001`** (`n=545`) |
| **COCO val2017** (`gt_crop`, `n=2.390` người — chống quên) | **`detection_rate`** | 0,9937 `[0,9900; 0,9962]` | **0,4590** `[0,4381; 0,4782]` | **`−53,47 pp`** | Mất hơn nửa số người trên ảnh cắt COCO |
| *(nt)* | **`PCK_torso@0,2`** | 0,8419 `[0,8319; 0,8506]` | **0,2217** `[0,2079; 0,2343]` | **`−62,02 pp`** | `−0,6316 [−0,6461; −0,6171]`, **`p = 0,0001`** (`n=2.287`) |
| *(nt)* | `PCK_bbox@0,2` | 0,9299 `[0,9236; 0,9364]` | **0,3509** `[0,3331; 0,3682]` | **`−57,90 pp`** | `−0,5989 [−0,6165; −0,5825]`, **`p = 0,0001`** (`n=2.381`) |
| *(nt)* | `NME_torso` | 0,1769 `[0,1682; 0,1860]` | **0,4691** `[0,4454; 0,4959]` | **2,65× xấu hơn** | `+0,2996 [+0,2750; +0,3267]`, **`p = 0,0001`** (`n=1.042`) |

### 3.2. Cải thiện đột phá trên tư thế nằm ngang và sai số góc (Penn Action test)

- **Theo bài tập (`strata`, góc `side`):** fine-tune đóng kín khoảng trống lớn nhất của YOLOv8n gốc trên các bài nằm ngang/nghiêng mà COCO thiếu dữ liệu:
  - `bench_press (side, n=48)`: `0,5447 → 0,9322` (**`+38,75 pp`**, vượt xa cả `YOLOv8s-pose` `0,6743` và `BlazePose Full` `0,6715`).
  - `bench_press (front, n=23)`: `0,6168 → 0,9356` (**`+31,88 pp`**).
  - `pushup (side, n=87)`: `0,7309 → 0,9236` (**`+19,27 pp`**).
  - `situp (side, n=48)`: `0,7895 → 0,9267` (**`+13,72 pp`**).
  - `clean_and_jerk (side, n=26)`: `0,8272 → 0,9454` (`+11,82 pp`); `pullup (side, n=27)`: `0,8512 → 0,9111` (`+5,99 pp`); `squat (side, n=91)`: `0,9114 → 0,9405` (`+2,91 pp`).
- **Theo sai số góc quay nghiêng (`side`) trên Penn Action test:**

| Phép đo góc (`side`) | `YOLOv8n-pose` gốc (`MAE` / `R²` / `coverage`) | `YOLOv8n-pose-ft` (`MAE` / `R²` / `coverage`) | Cải thiện |
|---|---:|---:|---|
| `angle:hip-knee-ankle` | `11,42°` / `0,828` / `88,7%` | **`8,15°`** / **`0,912`** / **`92,9%`** | MAE giảm `−28,6%`, LoA thu hẹp `[-22,5°; +20,7°]` |
| **`angle:shoulder-elbow-wrist`** | `28,91°` / `0,278` / `70,9%` | **`13,48°`** / **`0,828`** / **`94,5%`** | **MAE giảm `−53,4%`**, độ phủ tăng `+23,6 pp` |
| `angle:shoulder-hip-ankle` | `11,27°` / `0,002` / `67,7%` | **`7,99°`** / `0,030` / **`95,1%`** | MAE giảm `−29,1%`, độ phủ tăng `+27,4 pp` |
| `angle:shoulder-hip-knee` | `9,52°` / `0,895` / `88,3%` | **`7,84°`** / **`0,932`** / **`90,8%`** | MAE giảm `−17,7%`, LoA thu hẹp `[-18,5°; +21,0°]` |

| Đường cong PCK trước/sau (Stage 6) | Bland–Altman góc khuỷu trước/sau (Stage 6) |
|---|---|
| ![PCK trước/sau E9](results/20261211-e9-finetune-r2/pck-curve.png) | ![Bland-Altman khuỷu E9](results/20261211-e9-finetune-r2/bland-altman-angle_shoulder-elbow-wrist.png) |

---

## 4. Kết quả Stage 7: Độ bền của mô hình fine-tune dưới 5 điều kiện nhiễu phòng tập

Chạy trên `6.129` khung Penn Action test (`stride = 8`, [`results/20261211-e9-noise/summary.md`](results/20261211-e9-noise/summary.md)):

| Điều kiện nhiễu | `Base` `det` → `FT` `det` | `Base` `PCK_torso@0,2` → `FT` `PCK_torso@0,2` | `Base` `NME_torso` → `FT` `NME_torso` | Nhận xét |
|---|---:|---:|---:|---|
| `clean` | `98,37% → 98,71%` | `0,7954 → 0,9290` (**`+13,36 pp`**) | `0,3304 → 0,0947` (3,49× tốt hơn) | FT vượt trội toàn diện |
| **`occlusion`** | `96,75% → 91,32%` | `0,6389 → 0,8382` (**`+19,93 pp`**) | `0,6096 → 0,1338` (**4,56× tốt hơn**) | FT học rất tốt cấu trúc khung xương tập gym khi bị che khuất |
| `motion_blur` | `89,12% → 63,22%` (`−25,9 pp`) | `0,5041 → 0,4874` (`−1,67 pp`) | `0,6225 → 0,3147` (1,98× tốt hơn) | Khi phát hiện được thì góc khuỷu chính xác gấp đôi (`41,84° → 19,39°`), nhưng tụt detection |
| **`low_light`** | `71,40% → 31,24%` (**`−40,2 pp`**) | `0,3161 → 0,1823` (`−13,38 pp`) | `0,7483 → 0,4943` (1,51× tốt hơn) | Bộ phát hiện của FT mất người nặng trong tối |
| **`combined_gym`** | `62,16% → 23,20%` (**`−39,0 pp`**) | `0,1827 → 0,0799` (`−10,28 pp`) | `1,1770 → 0,8951` (1,31× tốt hơn) | Tụt phát hiện nặng khi chồng nhiễu |

![So sánh độ bền nhiễu Base vs FT — Stage 7](results/20261211-e9-noise/pck-curve.png)

---

## 5. Quyết định Cổng 2 (NO-GO), phân tích 3 nguyên nhân gốc và lộ trình fine-tune v2

### Quyết định chính thức
**KHÔNG triển khai `best.pt` (`14a52ba08c6d`) lên Staging.** Worker phân tích video (`smart-workout-video-worker-1`) tiếp tục sử dụng `yolov8n-pose.pt` mặc định.

**Cơ sở quyết định:**
- Dù `best.pt` tăng vượt bậc trên ảnh sạch Penn Action (`+13,94 pp`) và che khuất (`+19,93 pp`), mô hình **không vượt qua cổng chống quên COCO (`−62,02 pp`)** và **tụt nghiêm trọng tỉ lệ phát hiện người trong điều kiện thiếu sáng (`71,40% → 31,24%`) và phòng tập tổ hợp (`62,16% → 23,20%`)**.
- Với video người dùng quay thực tế bằng điện thoại trong phòng gym (ánh sáng thường kém hơn Penn Action, khung hình bị cắt một phần người hoặc rung mờ), rủi ro mất phát hiện người trên 60–75% số khung là không thể chấp nhận cho dịch vụ Staging.

### Ba nguyên nhân gốc kỹ thuật (chẩn đoán trực tiếp từ dữ liệu)
Một phát hiện chẩn đoán cực kỳ quan trọng từ Stage 7: **chỉ số `NME_torso` (tính trên các khung ĐÃ phát hiện được người) của `best.pt` đều TỐT HƠN bản gốc ở CẢ 5 điều kiện nhiễu**, kể cả `low_light` (`0,7483 → 0,4943`) và `combined_gym` (`1,1770 → 0,8951`). Điều đó chứng minh **nhánh hồi quy khớp (pose head) thực sự học tốt hơn**, còn thất bại nằm tập trung ở **sự quá khớp / quên của nhánh phát hiện người (person detector head)** do 3 nguyên nhân:

1. **Huấn luyện 100% đơn miền (0% dữ liệu replay COCO-pose) trên ảnh sạch đủ sáng:** Penn Action chỉ gồm cảnh 1 người toàn thân đủ sáng; thiếu dữ liệu nền COCO và thiếu ảnh cắt bán thân khiến bộ phát hiện quên cách nhận diện khung `gt_crop` chặt của COCO và ảnh tối/mờ.
2. **Mặc định `optimizer=auto` trong `ultralytics 8.2.0` ghi đè tốc độ học `lr0`:** dù đã truyền `--lr0 0.002`, `results.csv` cho thấy ở Epoch 3 `lr` thực tế đã bị `optimizer=auto` (SGD) đẩy lên **`0,00960`** (gấp ~5 lần `0,002` dự kiến), làm trôi mạnh trọng số phần chưa đóng băng khỏi điểm khởi tạo COCO.
3. **5 điểm mặt bị ghi `0 0 0` trong nhãn YOLO-Pose:** triệt tiêu tín hiệu khuôn mặt khi phát hiện người trong các ảnh cắt gần (`gt_crop` COCO).

### Lộ trình khắc phục cho vòng fine-tune v2
1. **Trộn 20–30% ảnh COCO-pose (có đủ 17 khớp) vào tập train Penn Action** (replay buffer chống quên thảm hoạ).
2. **Ép tường minh `--optimizer AdamW --lr0 0.002`** (hoặc `0.001`) kèm tăng cường dữ liệu mô phỏng gym (giảm sáng `hsv_v`, mờ chuyển động, cắt ngẫu nhiên bán thân) trong quá trình train.
3. Mở cổng tự động: chỉ triển khai Staging khi đồng thời đạt `Penn PCK_torso@0,2` tăng ≥ +5 pp, `COCO PCK_torso@0,2` giảm không quá 5 pp, và `low_light detection_rate` không thấp hơn bản gốc.

---

## 6. Thống kê phần cứng, thời lượng và chi phí thực tế trên GCP Vertex AI

| Lần chạy | Mã Job Vertex AI (`asia-southeast1`) | Phần cứng | Thời gian chạy (UTC) | Thời lượng | Trạng thái & kết quả giữ lại | Chi phí ước tính (USD) |
|---|---|---|---|---:|---|---:|
| Job 1 *(thử nghiệm 1)* | `8893630423830102016` | `n1-standard-4` + `1× T4` | `14:06:40 → 14:26:16` (11/12) | 19 phút 36 giây | Lỗi `raytune` sau Ep 1; **đã xuất và lưu tái sử dụng `penn_fitness.zip` (`469,94 MiB`) + `align-train` JSONL** | ~0,22–0,23 |
| Job 2 *(huấn luyện chính)* | `1713344505429622784` | `n1-standard-8` + `1× T4` | `15:20:43 → 17:20:47` (11/12) | 2 giờ 00 phút 04 giây | **Xong 100% train 35/50 epoch** (`6.250 s`), lưu `best.pt`/`last.pt`/11 biểu đồ lên GCS; dừng ở Stage 6C do lỗi tham số `--provider vertex_ai` trong script vỏ | ~1,88–1,98 |
| Job 3 *(đánh giá Stage 6 + 7)* | `2032677866507862016` | `n1-standard-4` + `1× T4` | `21:31:15 → 22:22:59` (11/12) | 51 phút 44 giây | **`JOB_STATE_SUCCEEDED`**: xong toàn bộ Stage 6 (Penn/COCO + `compare-*.json` + `model-card.md`) và Stage 7 (5 điều kiện nhiễu) | ~0,59–0,60 |
| Lưu trữ GCS (~1 GB) | `gs://smart-workout-ml-asia-southeast1-831135` | Standard `ASIA-SOUTHEAST1` | 11–12/12/2026 | — | Lưu dữ liệu, trọng số `.pt`, dự đoán `.jsonl` và bản sao mọi kết quả | ~0,02 |
| **Tổng cộng toàn đợt E9** | **3 Custom Jobs** | **Tesla T4** | — | **3 giờ 11 phút 24 giây** | **100% kết quả & trọng số được bảo toàn** | **~2,71–2,83 USD** (~69.000–72.000 VND) |

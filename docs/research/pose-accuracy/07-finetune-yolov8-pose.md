# 07. Fine-tune mô hình YOLOv8n-Pose trên Vertex AI (E9)

> Trả lời câu hỏi nghiên cứu **RQ6**: *Fine-tune YOLOv8-Pose trên dữ liệu tập luyện (Penn Action train) có cải thiện độ chính xác khớp cho worker không, có giữ được khả năng tổng quát hoá trên COCO và dưới điều kiện nhiễu phòng tập không?*
> Quyết định chính thức tại Cổng 2:
> - **Vòng 1 (v1 — `20261211-e9-finetune-r2`):** **NO-GO** (tụt mạnh trên COCO `−62,02 pp` và `low_light det 31,24%`).
> - **Vòng 2 (v2 — `20261212-e9-v2-r1`):** **GO — ĐÃ TRIỂN KHAI `best.pt` (`876786ff3539`) LÊN STAGING** (`smart-workout-video-worker-1`) sau khi vượt toàn bộ 4/4 tiêu chí định lượng (Penn `PCK_torso@0,2 = 0,9351`, COCO `det = 0,9937` / `PCK = 0,7933`, thắng Base trên **9/9 điều kiện nhiễu E4** với `p = 0,0001`).
>
> Hồ sơ kết quả gốc:
> - **Vòng 2 (GO — Staging):** [`results/20261212-e9-v2-r1/`](results/20261212-e9-v2-r1/) (Stage 6 Penn/COCO + `compare-*.json` + `model-card.md` + biểu đồ đối chứng) và [`results/20261212-e9-v2-r1-noise/`](results/20261212-e9-v2-r1-noise/) (Stage 7 trọn bộ **9 điều kiện nhiễu E4**). Trọng số `best.pt` (`6,50 MiB`, SHA-256 `876786ff3539d6199a2776b2173bb521123afe1afbae0363e89c678b87c62e4e`) và tệp `.jsonl` lưu trên GCS `gs://smart-workout-ml-asia-southeast1-831135/runs/yolov8n-pose-v2-r1-20261212/` (không commit vào Git).
> - **Vòng 1 (NO-GO — đối chứng):** [`results/20261211-e9-finetune-r2/`](results/20261211-e9-finetune-r2/) (44 tệp), [`results/20261211-e9-noise/`](results/20261211-e9-noise/) (19 tệp), và [`results/20261211-e9-finetune/`](results/20261211-e9-finetune/). Trọng số v1 (`6,82 MB`, SHA-256 `14a52ba08c6d...`) lưu riêng trên GCS.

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

### Lộ trình khắc phục đã thực thi thành công ở vòng fine-tune v2 (Mục 6)
1. **Trộn dữ liệu đa miền `penn_coco_v2.zip` (~33% COCO `train2017` full + tight-crop đủ 17 khớp) + 8.000 bản sao nhiễu phòng tập ngẫu nhiên** (hoàn toàn tách biệt với `Penn test`, `COCO val2017` và bộ preset kiểm thử E4).
2. **Nâng cấp `train.py` truyền tường minh `--optimizer AdamW --lr0 0.0005 --lrf 0.01 --cos-lr --freeze 0 --hsv-v 0.5 --erasing 0.2 --close-mosaic 10`** (chấm dứt triệt để việc `optimizer=auto` ghi đè tốc độ học).
3. **Mở cổng Cổng 2 nghiêm ngặt 4 tiêu chí:** chỉ triển khai Staging khi đồng thời vượt mục tiêu trên Penn `test`, giữ chống quên trên COCO `val2017`, thắng Base trên điều kiện phòng tập xấu E4, và không tăng độ trễ suy luận.

---

## 6. Vòng Fine-tune v2 (`20261212-e9-v2-r1`) — Khắc phục toàn diện & Quyết định GO Staging

### 6.1. Dữ liệu hỗn hợp `penn_coco_v2.zip` và kiểm tra chống rò rỉ tuyệt đối (`dataset-manifest.json`)

Bộ dữ liệu v2 được đóng gói bằng job CPU Vertex AI (`3958248182185459712`, `n1-standard-8`, `342,7 giây`, `~0,04 USD`, SHA-256 `a8082a6d...`, dung lượng `2.406,71 MiB`), tái sử dụng nguyên trạng tách video Penn Action của v1 và bổ sung 3 thành phần có kiểm chứng:

- **Tập `train` (`39.914` ảnh / `65.574` cá thể người):**
  - `20.914` ảnh Penn Action train sạch (`481` video, đã căn trái/phải C3 — `52,4%`).
  - `9.000` ảnh COCO `train2017` sạch không crowd (`≥ 6` khớp, xuất **đầy đủ mọi người** và đủ **17 khớp kể cả 5 điểm mặt** — `22,5%`).
  - `2.000` ảnh cắt cận cảnh đơn người (`coco_crop`, viền ngẫu nhiên `8–28%`, `seed = 101`) từ chính 9.000 ảnh COCO train nhằm bảo toàn độ nhạy trên ảnh cận cảnh `gt_crop` (`5,0%`).
  - `8.000` bản sao tăng cường nhiễu phòng gym (`6.000` Penn + `2.000` COCO, `seed = 42`, chỉ áp dụng trên tập `train`, dùng phân phối liên tục ngẫu nhiên hoàn toàn độc lập với preset/seed kiểm thử E4): `2.800` tối/nhiễu cảm biến (`dark`), `1.600` mờ chuyển động/lấy nét (`blur`), `1.200` che khuất (`occlude`), `800` nén & hạ phân giải (`compress`), `1.600` tổ hợp (`combo`) (`20,0%`).
- **Tập `val` (`3.502` ảnh / `5.743` cá thể người — 100% ảnh sạch):** `2.302` Penn val (`53` video) + `1.000` COCO `train2017` val (tách rời khỏi 9.000 ảnh train) + `200` COCO `train2017` tight-crop val (`seed = 202`). Nhờ có cả Penn và COCO trong tập `val`, cơ chế chọn `best.pt` tối ưu đồng thời cả miền gym lẫn khả năng tổng quát hoá.
- **Kiểm chứng chống rò rỉ dữ liệu (`zero_leakage_checks`):** xác nhận **`0` khung trùng** với toàn bộ `1.068` video `Penn Action test` và **`0` ảnh trùng** với toàn bộ `5.000` ảnh `COCO val2017`.

### 6.2. Nâng cấp `train.py` và diễn biến hội tụ trên GPU NVIDIA L4 (`2348703896609751040`)

- **Nâng cấp mã nguồn:** bổ sung các cờ siêu tham số tuỳ chọn (`--optimizer`, `--lrf`, `--cos-lr`, `--hsv-v`, `--erasing`, `--close-mosaic`, `--workers`, `--weight-decay`, `--warmup-epochs`) vào `ai-services/app/eval/finetune/train.py`, giữ nguyên 100% tương thích ngược với hợp đồng `PFTN-05`/`PFTN-06` (`pytest tests/test_finetune_train.py`: **12/12 PASS**, `ruff` và `mypy` sạch lỗi).
- **Cấu hình chạy `v2-r1`:** `g2-standard-8 + 1× NVIDIA L4` (`24 GB VRAM`), `batch = 64`, `epochs = 45`, `patience = 10`, `optimizer = AdamW`, `lr0 = 0,0005`, `lrf = 0,01`, `cos_lr = True`, `freeze = 0`, `hsv_v = 0,5`, `erasing = 0,2`, `close_mosaic = 10`, `seed = 0`.
- Trích tiến trình hội tụ trên tập val hỗn hợp Penn + COCO (`3.502` ảnh / `5.743` người) từ [`results/20261212-e9-v2-r1/results.csv`](results/20261212-e9-v2-r1/results.csv):

| Mốc Epoch | `train/pose_loss` | `val/pose_loss` | `Box mAP50` | `Box mAP50-95` | `Pose Precision` | `Pose Recall` | `Pose mAP50` | `Pose mAP50-95` | `lr` thực tế |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Epoch 1 | 3,5607 | 3,4122 | 0,7805 | 0,5171 | 0,6568 | 0,5534 | 0,5145 | 0,2421 | warmup |
| Epoch 3 *(hết warmup)* | 3,6942 | 3,3091 | 0,8106 | 0,5420 | 0,7011 | 0,5607 | 0,5649 | 0,2894 | **`0,00055`** |
| Epoch 10 | 3,2393 | 2,7583 | 0,8712 | 0,6249 | 0,8154 | 0,6411 | 0,6550 | 0,3749 | `0,00045` |
| Epoch 20 | 2,8834 | 2,4873 | 0,8827 | 0,6440 | 0,8265 | 0,6730 | 0,6858 | 0,4057 | `0,00031` |
| Epoch 35 *(cuối mosaic)* | 2,5119 | 2,4228 | 0,8935 | 0,6576 | 0,8293 | 0,6838 | 0,6968 | 0,4220 | `0,000074` |
| Epoch 36 *(bật `close_mosaic`)* | 1,9923 | 2,4206 | 0,8938 | 0,6582 | 0,8320 | 0,6840 | 0,6977 | 0,4228 | `0,000063` |
| **Epoch 44 *(đỉnh `best.pt`)*** | **1,8825** | **2,4093** | **0,8956** | **0,6598** | **0,8362** | **0,6833** | **0,7012** | **0,4260** | `0,0000074` |
| Epoch 45 | 1,8737 | 2,4079 | 0,8956 | 0,6599 | 0,8358 | 0,6824 | 0,7010 | 0,4256 | `0,0000056` |

- Trái ngược hoàn toàn với v1, đường cong `val/pose_loss` (`3,412 → 2,408`) và `Pose mAP50-95` (`0,242 → 0,426`) **hội tụ đơn điệu suốt 45/45 epoch mà không hề overfit**, đạt đỉnh `best_fitness = 1,13681` tại **Epoch 44** (`best.pt`, `6,50 MiB`, SHA-256 `876786ff3539...`, thời lượng train `13.690 giây = 3,80 giờ`, chi phí train `4,37 USD`).

| Đường cong huấn luyện v2 (`results.png`) | Đường cong Pose PR v2 (`PosePR_curve.png`) |
|---|---|
| ![Đường cong huấn luyện v2](results/20261212-e9-v2-r1/results.png) | ![Đường cong Pose PR v2](results/20261212-e9-v2-r1/PosePR_curve.png) |

### 6.3. Bảng đối chứng 3 phiên bản: Base → Fine-tune v1 (No-Go) → Fine-tune v2 (Go)

Trích từ [`results/20261212-e9-v2-r1/summary.md`](results/20261212-e9-v2-r1/summary.md) và `compare-*.json` (`sign_flip_monte_carlo`, `n_boot = 1.000`, `seed = 0`):

| Tập & chỉ số | `Base` (`yolov8n-pose`) | `v1` *(NO-GO)* | **`v2` (`876786ff3539` — GO)** | Hiệu `v2 − Base` (`p-value`) | Cổng Go |
|---|---:|---:|---:|---|---|
| **Penn test `PCK_torso@0,2`** (`n=547`) | 0,7916 `[0,7557; 0,8218]` | 0,9309 | **0,9351** `[0,9166; 0,9503]` | **`+14,35 pp`** (`p = 0,0001`) | **ĐẠT** (`≥ 0,88`) |
| Penn test `PCK_bbox@0,2` | 0,8539 `[0,8184; 0,8850]` | 0,9680 | **0,9628** `[0,9449; 0,9768]` | **`+10,89 pp`** (`p = 0,0001`) | — |
| Penn test `PCK_torso@0,1` / `@0,05` | `0,5836` / `0,3250` | `0,7715` / `0,4856` | **`0,8007` / `0,5227`** | **`+21,71` / `+19,77 pp`** | — |
| Penn test `detection_rate` | 0,9836 `[0,9763; 0,9898]` | 0,9875 | **0,9941** `[0,9888; 0,9975]` | **`+1,05 pp`** | — |
| **Penn test `NME_torso`** | 0,3356 `[0,2003; 0,5291]` | 0,0928 | **0,1402** `[0,0857; 0,2207]` | **`−58,2%`** (`p = 0,0001`) | **ĐẠT** (`≤ 0,16`) |
| **COCO val2017 `detection_rate`** (`n=2.390`) | 0,9937 `[0,9900; 0,9962]` | 0,4590 *(sập!)* | **0,9937** `[0,9904; 0,9967]` | **`0,00 pp`** *(bảo toàn 100%!)* | **ĐẠT** (`≥ 0,96`) |
| **COCO val2017 `PCK_torso@0,2`** | 0,8419 `[0,8321; 0,8506]` | 0,2217 *(sập!)* | **0,7933** `[0,7829; 0,8033]` | `−4,86 pp` *(hồi `+57,16 pp` so với v1)* | **ĐẠT** (`≥ 0,79`) |
| COCO val2017 `PCK_bbox@0,2` | 0,9299 `[0,9235; 0,9365]` | 0,3509 | **0,9109** `[0,9042; 0,9182]` | `−1,90 pp` | — |
| **Góc khuỷu `side` MAE** (`shoulder-elbow-wrist`) | `28,89°` (`R² 0,279`) | `13,48°` (`R² 0,828`) | **`11,39°`** (`R² 0,878`, cov `95,9%`) | **`−17,50°` (`−60,6%`)** | **ĐẠT** (`≤ 18°`) |
| Góc gối `side` MAE (`hip-knee-ankle`) | `11,42°` (`R² 0,828`) | `8,15°` | **`7,90°`** (`R² 0,902`, cov `95,2%`) | **`−3,52°` (`−30,8%`)** | — |
| Góc thân `side` MAE (`shoulder-hip-ankle`) | `11,14°` (cov `67,6%`) | `7,99°` | **`6,74°`** (cov `94,4%`) | **`−4,40°` (`−39,5%`)** | — |
| Góc hông `side` MAE (`shoulder-hip-knee`) | `9,51°` (`R² 0,895`) | `7,84°` | **`8,09°`** (`R² 0,925`, cov `92,4%`) | **`−1,42°` (`−14,9%`)** | — |

- **Theo từng bài tập trên Penn `test` (`strata`, góc `side`):** `v2` vượt cả Base lẫn `v1` ở mọi bài: `bench_press (side)` `0,5450 → 0,9455` (**`+40,05 pp`**), `bench_press (front)` `0,6170 → 0,9387` (`+32,17 pp`), `pushup (side)` `0,7309 → 0,9345` (`+20,36 pp`), `situp (side)` `0,7904 → 0,9662` (`+17,58 pp`), `clean_and_jerk (side)` `0,8272 → 0,9556` (`+12,84 pp`), `pullup (side)` `0,8514 → 0,9563` (`+10,49 pp`), `squat (side)` `0,9114 → 0,9472` (`+3,58 pp`).

![So sánh đối chứng Base vs v1 vs v2 trên Penn, COCO và sai số góc](results/20261212-e9-v2-r1/v2-ablation-penn-coco.png)

### 6.4. Đánh giá độ bền trọn bộ 9/9 điều kiện nhiễu E4 (`20261212-e9-v2-r1-noise`)

Chạy trên đúng `6.129` khung Penn Action `test` (`stride = 8`, [`results/20261212-e9-v2-r1-noise/summary.md`](results/20261212-e9-v2-r1-noise/summary.md)):

| Điều kiện nhiễu (E4) | `Base` `det` → `v2` `det` | `Base` `PCK@0,2` → `v2` `PCK@0,2` | Hiệu `PCK` (`v2 − Base`) | `Base` `NME` → `v2` `NME` | Kiểm định ghép cặp (`p-value`) |
|---|---:|---:|---:|---:|---|
| `clean` | `98,38% → 99,38%` | `0,7956 → 0,9342` | **`+13,86 pp`** | `0,3304 → 0,1400` | — |
| **`low_light`** *(điểm yếu nhất)* | `71,40% → 98,32%` (**`+26,9 pp`**) | `0,3162 → 0,8552` | **`+53,90 pp` (2,70×)** | `0,7484 → 0,1716` (`−77%`) | `p = 0,0001` (`n=547`) |
| **`motion_blur`** | `89,12% → 97,36%` (`+8,2 pp`) | `0,5039 → 0,8767` | **`+37,28 pp`** | `0,6228 → 0,1436` (`−77%`) | `p = 0,0001` (`n=547`) |
| **`jpeg_q10`** | `61,66% → 97,13%` (**`+35,5 pp`**) | `0,3446 → 0,8802` | **`+53,56 pp` (2,55×)** | `0,6377 → 0,1456` (`−77%`) | — |
| `downscale_0.25` | `95,42% → 98,61%` (`+3,2 pp`) | `0,6514 → 0,9124` | **`+26,10 pp`** | `0,4799 → 0,1220` (`−75%`) | — |
| `downscale_0.5` | `98,40% → 99,12%` | `0,7686 → 0,9324` | **`+16,38 pp`** | `0,3467 → 0,1150` (`−67%`) | — |
| `camera_shake` | `98,40% → 99,53%` | `0,6705 → 0,8063` | **`+13,58 pp`** | `0,3780 → 0,1848` (`−51%`) | — |
| **`occlusion`** | `96,75% → 92,97%` | `0,6387 → 0,8386` | **`+19,99 pp`** | `0,6100 → 0,1882` (`−69%`) | `p = 0,0001` (`n=547`) |
| **`combined_gym`** *(xấu nhất)* | `62,15% → 76,57%` (`+14,4 pp`) | `0,1829 → 0,5092` | **`+32,63 pp` (2,78×)** | `1,1740 → 0,4214` (`−64%`) | `p = 0,0001` (`n=547`) |

- **`v2` đánh bại mô hình gốc trên cả 9/9 điều kiện nhiễu phòng tập** với biên độ khổng lồ (`+13,6` đến `+53,9 điểm %`). Đáng chú ý nhất, trong điều kiện thiếu sáng (`low_light`), mờ chuyển động (`motion_blur`) và nén nặng (`jpeg_q10`), `v2` đạt `PCK_torso@0,2 = 0,855–0,880` — tức **cao hơn cả `YOLOv8n-pose` gốc trên video sáng sạch (`0,7956`)**! Dưới tổ hợp xấu nhất `combined_gym`, sai số góc khuỷu `side` giảm từ `51,22° → 21,62°` (`−29,6°`).

![Độ bền của v2 so với Base trên trọn bộ 9 điều kiện nhiễu E4](results/20261212-e9-v2-r1-noise/v2-noise-robustness-9cond.png)

### 6.5. Quyết định Cổng 2 (GO) & Xác minh triển khai trên Staging

- **Quyết định chính thức:** **GO — Triển khai `best.pt` (`v2-r1`, SHA-256 `876786ff3539d6199a2776b2173bb521123afe1afbae0363e89c678b87c62e4e`) lên Staging** cho dịch vụ `smart-workout-video-worker-1`.
- **Xác minh thực tế trên VM 2 Staging (`smart-workout-staging`, 12/12/2026):**
  - Đã đặt trọng số tại volume Docker `/var/lib/docker/volumes/smart-workout_ai_models/_data/pose/best.pt` (ánh xạ `/app/models/pose/best.pt`), khởi động lại riêng container `smart-workout-video-worker-1` (không chạm `backend`, `web`, `ai-services`, CSDL hay `/opt/agent-flow`).
  - Log khởi động xác nhận: `loading pose model weights: best.pt` → `video worker: started`, poll `POST /api/v1/ai/video-jobs/claim` trả `204 No Content` ổn định.
  - Smoke test trực tiếp trong container: `resolve_pose_weights() == '/app/models/pose/best.pt'`, `model_version == '8.2.0+876786ff3539'`, chạy suy luận 15 lượt trên ảnh Penn Action thật cho `p50 CPU = 286,2 ms` (`mean = 271,6 ms`), đầu ra chuẩn `(17, 3)`, độ tin cậy trung bình 12 khớp SW12 `0,907`.

---

## 7. Thống kê phần cứng, thời lượng và chi phí thực tế trên GCP Vertex AI (v1 + v2)

| Đợt & Lần chạy | Mã Job Vertex AI (`asia-southeast1`) | Phần cứng | Thời gian chạy (UTC) | Thời lượng | Trạng thái & kết quả giữ lại | Chi phí ước tính (USD) |
|---|---|---|---|---:|---|---:|
| **v1** — Job 1 *(thử nghiệm 1)* | `8893630423830102016` | `n1-standard-4` + `1× T4` | `14:06:40 → 14:26:16` (11/12) | 19m 36s | Lỗi `raytune` sau Ep 1; **giữ lại `penn_fitness.zip` (`469,94 MiB`) + `align-train`** | ~0,22–0,23 |
| **v1** — Job 2 *(train v1)* | `1713344505429622784` | `n1-standard-8` + `1× T4` | `15:20:43 → 17:20:47` (11/12) | 2h 00m 04s | Xong 100% train 35/50 epoch (`6.250 s`), lỗi `--provider vertex_ai` ở bước cuối | ~1,88–1,98 |
| **v1** — Job 3 *(eval v1)* | `2032677866507862016` | `n1-standard-4` + `1× T4` | `21:31:15 → 22:22:59` (11/12) | 51m 44s | **`JOB_STATE_SUCCEEDED`**: Stage 6 + Stage 7 (5 nhiễu) → chốt **NO-GO** | ~0,59–0,60 |
| **v2** — Job 4 *(build dataset v2)* | `3958248182185459712` | `n1-standard-8` *(CPU-only)* | `15:09:31 → 15:16:33` (12/12) | 7m 02s | **`JOB_STATE_SUCCEEDED`**: đóng gói & kiểm chống rò rỉ `penn_coco_v2.zip` (`2,41 GiB`) | ~0,04 |
| **v2** — Job 5 *(train + full eval v2)* | `2348703896609751040` | `g2-standard-8` + `1× L4` | `15:21:23 → 20:16:46` (12/12) | 4h 55m 23s | **`JOB_STATE_SUCCEEDED`**: train 45/45 epoch (`3,80h` = `4,37 USD`) + Stage 6 + Stage 7 **9/9 nhiễu** (`1,12h` = `1,29 USD`) → chốt **GO Staging** | ~5,66 |
| Lưu trữ GCS (~3,5 GB) | `gs://smart-workout-ml-asia-southeast1-831135` | Standard `ASIA-SOUTHEAST1` | 11–12/12/2026 | — | Bảo toàn trọn vẹn dataset v1/v2, trọng số `.pt`, `.jsonl` và bản sao kết quả | ~0,04 |
| **Tổng cộng toàn đợt E9 (v1 + v2)** | **5 Custom Jobs** | **T4 + L4 + CPU** | — | **8h 13m 49s** | **Đạt 4/4 tiêu chí Go, đã triển khai Staging (`v2` chỉ tốn ~5,70 USD / ngân sách 40 USD)** | **~8,43–8,55 USD** (~215.000 VND) |

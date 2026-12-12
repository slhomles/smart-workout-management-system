# 08. Đánh giá hiệu năng và độ trễ suy luận (E10)

> Trả lời một phần câu hỏi nghiên cứu **RQ7**: *Độ trễ suy luận của các mô hình trên máy tính, máy chủ và GPU là bao nhiêu; tối ưu engine v3 thay đổi hiệu năng trên điện thoại thế nào?*
> Hồ sơ kết quả gốc: [`results/20261211-e1-base/summary.md`](results/20261211-e1-base/summary.md), [`results/20261211-e4-noise/summary.md`](results/20261211-e4-noise/summary.md), [`results/20261211-e9-finetune-r2/summary.md`](results/20261211-e9-finetune-r2/summary.md), [`results/20261212-e9-v2-r1/summary.md`](results/20261212-e9-v2-r1/summary.md), [`results/20261212-e9-v2-r1-noise/summary.md`](results/20261212-e9-v2-r1-noise/summary.md).

---

## 1. Độ trễ suy luận trên CPU máy tính đánh giá (E1 & E4)

- **Phần cứng:** CPU Intel Core i5-12400 (12 luồng, không GPU), Linux x86_64, Python `3.12.3`, `mediapipe 0.10.30`, `torch 2.4.0+cpu`, `ultralytics 8.2.0`.
- **Quy ước đo:** bỏ `10` khung khởi động (`warmup_excluded = 10`), tính `p50`, `p95`, `mean` (ms/khung) trên toàn bộ `11.977` khung Penn Action test (`full_frame`, độ phân giải tối đa 640 × 480) và `2.380` ảnh COCO `gt_crop`.

| Mô hình | Tập & giao thức | `n` khung đo | `p50 (ms)` | `p95 (ms)` | `Mean (ms)` | Tốc độ tương đương (`1000 / p50`) |
|---|---|---:|---:|---:|---:|---:|
| `blazepose-lite@0.10.30` | Penn `full_frame` | 11.977 | **10,94** | 21,36 | 12,20 | ~91,4 fps |
| **`blazepose-full@0.10.30`** *(app)* | Penn `full_frame` | 11.977 | **15,52** | 26,06 | 17,01 | ~64,4 fps |
| `blazepose-heavy@0.10.30` | Penn `full_frame` | 11.977 | 48,26 | 62,73 | 49,62 | ~20,7 fps |
| **`yolov8n-pose@8.2.0`** *(worker)* | Penn `full_frame` | 11.977 | **24,37** | 34,37 | 25,30 | ~41,0 fps |
| `yolov8s-pose@8.2.0` | Penn `full_frame` | 11.977 | 54,62 | 71,83 | 57,78 | ~18,3 fps |
| `blazepose-full@0.10.30` | COCO `gt_crop` | 2.380 | 26,65 | 33,88 | 25,86 | ~37,5 fps |
| `yolov8n-pose@8.2.0` | COCO `gt_crop` | 2.380 | 22,86 | 39,68 | 24,89 | ~43,7 fps |

**Nhận xét từ bảng CPU:**

1. `BlazePose Full` nhanh gấp **3,1 lần** `BlazePose Heavy` (`15,52 ms` so với `48,26 ms`) trong khi chỉ kém `2,35 điểm %` PCK (mục 03) — điểm cân bằng tối ưu cho suy luận thời gian thực.
2. Trên cùng phần cứng CPU, `YOLOv8n-pose` (`24,37 ms` p50) nhanh gấp **2,24 lần** `YOLOv8s-pose` (`54,62 ms` p50), phù hợp với hạ tầng máy chủ video worker không GPU (VM 2 `e2-standard-4`, 4 vCPU, nơi tải thử đơn lẻ `YOLOv8n-pose` trên VM 2 đạt xấp xỉ `~483 ms/khung` bao gồm chi phí khởi tạo và xử lý ảnh theo lượt; với video 30 fps phân tích bất đồng bộ qua Redis/worker, chọn kiến trúc `nano` giúp giảm mạnh thời gian chờ của người dùng so với `small`).
3. Dưới các điều kiện nhiễu E4 (`6.119` khung đo, [`results/20261211-e4-noise/summary.md`](results/20261211-e4-noise/summary.md)), độ trễ `p50` ổn định quanh `14,4–15,8 ms` ở `BlazePose Full` (riêng `combined_gym` giảm xuống `11,74 ms` vì bộ phát hiện sớm trả về "không thấy người" ở 74% khung hình nên bỏ qua nhánh landmark) và `22,7–25,0 ms` ở `YOLOv8n-pose`.

---

## 2. Độ trễ suy luận trên GPU (Tesla T4 & NVIDIA L4) và CPU Staging (E9 v1 & v2)

Đo trong Job 3 (`2032677866507862016`, `n1-standard-4 + 1× Tesla T4`), Job 5 (`2348703896609751040`, `g2-standard-8 + 1× NVIDIA L4`), và trực tiếp trong container `smart-workout-video-worker-1` trên VM 2 Staging (`e2-standard-4`, CPU-only):

| Phần cứng & Mô hình | Tập & điều kiện | `n` khung đo | `p50 (ms)` | `p95 (ms)` | `Mean (ms)` |
|---|---|---:|---:|---:|---:|
| **T4** — `yolov8n-pose` gốc (`c6fa93dd`) | Penn `full_frame` (`clean`) | 11.977 | **12,56** | 17,88 | 13,25 |
| **T4** — `yolov8n-pose-ft` v1 (`14a52ba08c6d`) | Penn `full_frame` (`clean`) | 11.977 | **12,60** | 17,93 | 13,29 |
| **L4** — `yolov8n-pose` gốc (`c6fa93dd`) | Penn `full_frame` (`clean`) | 11.977 | **12,69** | 15,35 | 13,04 |
| **L4** — **`yolov8n-pose-ft-v2` (`876786ff3539`, Staging)** | Penn `full_frame` (`clean`) | 11.977 | **12,74** | **15,46** | 13,12 |
| **L4** — `yolov8n-pose` gốc (`c6fa93dd`) | COCO `gt_crop` (`clean`) | 2.380 | 13,48 | 16,68 | 14,39 |
| **L4** — **`yolov8n-pose-ft-v2` (`876786ff3539`, Staging)** | COCO `gt_crop` (`clean`) | 2.380 | **13,18** | **16,07** | 14,08 |
| **L4** — **`yolov8n-pose-ft-v2` (`876786ff3539`)** | Penn nhiễu (**9** điều kiện E4, `stride=8`) | 6.119 / điều kiện | `12,59–13,75` | `15,13–16,40` | `12,97–14,12` |
| **VM 2 CPU** — **`yolov8n-pose-ft-v2` (`best.pt`, container Staging)** | Smoke test thực tế (`0001/000001.jpg`, 3 warmup) | 15 | **286,2** | — | 271,6 |

- Fine-tune v2 giữ nguyên kiến trúc mạng `YOLOv8n-pose` (`6,50 MiB`), do đó **không phát sinh bất kỳ chi phí độ trễ nào** trên GPU (`12,74 ms` so với `12,69 ms` trên L4, lệch `0,05 ms` nằm trong nhiễu đo) lẫn CPU máy chủ Staging.

---

## 3. Các tối ưu hiệu năng đã triển khai cho app di động (`fe-pose-engine-v3`)

Module `fe-pose-engine-v3` (đã hợp nhất vào `main` và đóng gói trên bản build APK `0.3.0`) triển khai hai chế độ đối chứng trực tiếp trên cùng một bản build (`v3` so với `legacy`, kiểm chứng đơn vị tại `frontend/__tests__/fe-pose-engine-v3-frame-publish.test.ts` và `fe-pose-engine-v3-replay.test.ts`):

| Hạng mục tối ưu | Profile `legacy` (đối chứng cũ) | Profile `v3` (mới) | Mục tiêu kỹ thuật |
|---|---|---|---|
| `delegateMode` | `cpu` | `auto` (ưu tiên GPU delegate, tự hạ về CPU nếu lỗi) | Giảm thời gian suy luận MediaPipe trên điện thoại Android/iOS |
| `useCameraFormat` | `false` (độ phân giải mặc định cao) | `true` (chọn định dạng camera tối ưu theo E4 `downscale_0.5`) | Giảm tải giải mã & truyền khung hình mà chỉ ảnh hưởng < 4,4 pp PCK |
| `throttlePublish` | `false` (đẩy mọi khung lên JS/UI) | `true` (điều tiết nhịp cập nhật trạng thái UI) | Giảm nghẽn JS thread / re-render trên React Native |
| Ghi log hiệu năng | Chuẩn hợp đồng `sw-perf/v1` | Chuẩn hợp đồng `sw-perf/v1` | Cho phép đo lặp lại FPS, `p50`/`p95` frame time trên cùng thiết bị |

---

## 4. Số liệu FPS và độ trễ trên điện thoại thật (E10 mobile)

- **Trạng thái hiện tại:** **chưa có số liệu** — chờ đo thực tế trên điện thoại Android vật lý cài bản APK `0.3.0` (không sử dụng giả lập hay suy diễn số liệu từ CPU máy tính).
- **Quy trình đo chuẩn khi có máy thật (để bổ sung trực tiếp vào mục này):**
  1. Cài bản build APK `0.3.0` (chứa đủ cả 2 profile `v3` và `legacy` cùng model ghim `pose_landmarker_full.task` SHA-256 `5134a3aa...`).
  2. Trên cùng 1 thiết bị (ghi rõ tên máy, chip SoC, RAM, phiên bản Android, mức pin và nhiệt độ đầu phiên), mở màn Camera AI bài `barbell-back-squat` trong điều kiện ánh sáng ổn định.
  3. Chạy liên tục 60 giây ở profile `legacy`, xuất bản ghi `sw-perf/v1` (FPS trung bình, `p50`/`p95` inference ms, tỉ lệ khung rơi, mức nóng máy); nghỉ 2 phút để máy nguội; lặp lại đúng 60 giây ở profile `v3`.
  4. Lặp 3 phiên/cấu hình, lưu log JSON vào `results/<YYYYMMDD>-e10-mobile/` và điền bảng so sánh trước/sau.

# 03. Đánh giá độ chính xác điểm khớp (E1 & E4)

> Trả lời câu hỏi nghiên cứu **RQ1**: *Mô hình xác định khớp của app (BlazePose) và của worker (YOLOv8-Pose) chính xác đến đâu trên dữ liệu tập luyện công khai, và chịu được điều kiện phòng tập xấu đến mức nào?*
> Hồ sơ kết quả gốc: [`results/20261211-e1-base/`](results/20261211-e1-base/) và [`results/20261211-e4-noise/`](results/20261211-e4-noise/).

## 1. Thiết lập thí nghiệm

- **Phần cứng & phần mềm (theo `run-manifest.json`):** CPU Intel Core i5-12400 (12 luồng, không GPU), Python `3.12.3`, `mediapipe 0.10.30`, `torch 2.4.0+cpu`, `ultralytics 8.2.0`, `numpy 1.26.4`, `Pillow 10.4.0`, `seed = 0`.
- **Phạm vi chấm (theo [02-methodology.md](02-methodology.md)):** 12 khớp SW12 (vai, khuỷu, cổ tay, hông, gối, cổ chân hai bên), chỉ chấm khớp được gán nhãn thấy rõ; khung không phát hiện được người tính sai toàn bộ khớp. Khoảng tin cậy 95% (`CI95`) tính bằng bootstrap theo cụm (`1.000` lần lấy mẫu theo video ở Penn Action hoặc theo ảnh ở COCO).
- **Tập đánh giá:**
  - **E1 (điều kiện sạch):**
    - Penn Action `test` (7 lớp tập luyện: `squat`, `pushup`, `pullup`, `bench_press`, `clean_and_jerk`, `jumping_jacks`, `situp`), lấy mẫu bước `stride = 4` cho **`11.987` khung** thuộc **`547` video**, giao thức `full_frame` (ảnh gốc không cắt khung bao, đúng cách app và worker chạy thật). Có 1 khung có đường chéo thân quá nhỏ bị loại khỏi chuẩn hoá torso (`n_excluded_torso = 1`).
    - COCO `val2017` (`2.390` người trên `1.488` ảnh đạt tiêu chí ≥ 96 × 96 px và ≥ 8/12 khớp), giao thức `gt_crop` (cắt theo khung bao có lề) làm mốc đối chiếu tổng quát. Có `94` mẫu bị loại khỏi chuẩn hoá torso do thiếu khớp đường chéo thân (`n_excluded_torso = 94`).
  - **E4 (độ bền dưới nhiễu):** Penn Action `test` bước `stride = 8` (**`6.129` khung**, `547` video), so sánh trực tiếp 2 mô hình đang chạy thật trên hệ thống (`BlazePose Full` của app và `YOLOv8n-pose` của worker) trên **9 điều kiện**: `clean`, `low_light` (giảm sáng + nhiễu cảm biến), `motion_blur` (mờ chuyển động), `camera_shake` (rung lệch khung), `occlusion` (che khuất ngẫu nhiên), `jpeg_q10` (nén mạnh chất lượng 10), `downscale_0.5`, `downscale_0.25`, và `combined_gym` (tổ hợp thiếu sáng + mờ + rung + nén).

---

## 2. Kết quả E1: Độ chính xác khớp cơ sở

### 2.1. Bảng tổng hợp 5 mô hình (Penn Action test `full_frame` và COCO val2017 `gt_crop`)

| Mô hình (`model_id`) | Tập dữ liệu | Giao thức | Tỉ lệ phát hiện `[CI95]` | `PCK_torso@0,05` | `PCK_torso@0,1` | `PCK_torso@0,2` `[CI95]` | `PCK_detected@0,2` | `PCK_bbox@0,2` `[CI95]` | `PCK_fliptol@0,2` | `PDJ` `[CI95]` | `NME_torso` `[CI95]` |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `blazepose-lite@0.10.30+59929e1d1ee9` | Penn test | `full_frame` | 0,9616 `[0,9450; 0,9743]` | 0,3446 | 0,5976 | 0,7966 `[0,7676; 0,8208]` | 0,8237 | 0,8661 `[0,8374; 0,8917]` | 0,8056 | 0,5924 `[0,5637; 0,6176]` | 0,1714 `[0,1398; 0,2142]` |
| **`blazepose-full@0.10.30+5134a3aad27a`** *(app)* | Penn test | `full_frame` | 0,9535 `[0,9369; 0,9673]` | 0,3950 | 0,6469 | **0,8226** `[0,7938; 0,8447]` | 0,8549 | **0,8746** `[0,8449; 0,8993]` | 0,8294 | 0,6090 `[0,5785; 0,6354]` | **0,1560** `[0,1229; 0,1986]` |
| `blazepose-heavy@0.10.30+64437af838a6` | Penn test | `full_frame` | 0,9620 `[0,9464; 0,9743]` | 0,4386 | 0,6883 | 0,8461 `[0,8178; 0,8689]` | 0,8712 | 0,8877 `[0,8593; 0,9112]` | 0,8503 | 0,5894 `[0,5583; 0,6162]` | 0,1506 `[0,1170; 0,1949]` |
| **`yolov8n-pose@8.2.0+c6fa93dd1ee4`** *(worker)* | Penn test | `full_frame` | **0,9836** `[0,9763; 0,9897]` | 0,3250 | 0,5835 | **0,7915** `[0,7556; 0,8217]` | 0,8013 | **0,8539** `[0,8184; 0,8850]` | 0,8002 | 0,6350 `[0,6045; 0,6623]` | 0,3356 `[0,2002; 0,5291]` |
| `yolov8s-pose@8.2.0+234314cd8baf` | Penn test | `full_frame` | 0,9893 `[0,9836; 0,9941]` | 0,3993 | 0,6701 | 0,8577 `[0,8301; 0,8806]` | 0,8632 | 0,9078 `[0,8821; 0,9302]` | 0,8661 | 0,6886 `[0,6632; 0,7121]` | 0,2044 `[0,1400; 0,2936]` |
| `blazepose-full@0.10.30+5134a3aad27a` | COCO val | `gt_crop` | 0,8414 `[0,8276; 0,8565]` | 0,2952 | 0,5429 | 0,7096 `[0,6926; 0,7240]` | 0,8211 | 0,7983 `[0,7842; 0,8142]` | 0,7179 | 0,6000 `[0,5856; 0,6144]` | 0,1501 `[0,1427; 0,1590]` |
| `yolov8n-pose@8.2.0+c6fa93dd1ee4` | COCO val | `gt_crop` | **0,9937** `[0,9900; 0,9962]` | 0,3110 | 0,6208 | **0,8419** `[0,8319; 0,8506]` | 0,8464 | **0,9299** `[0,9236; 0,9364]` | 0,8469 | 0,7516 `[0,7407; 0,7622]` | 0,1769 `[0,1682; 0,1860]` |

Biểu đồ đường cong PCK theo ngưỡng chuẩn hoá `α` lưu tại [`results/20261211-e1-base/pck-curve.png`](results/20261211-e1-base/pck-curve.png).

![Đường cong PCK theo ngưỡng chuẩn hoá — E1](results/20261211-e1-base/pck-curve.png)

### 2.2. Nhận xét định lượng từ E1

1. **Lựa chọn `BlazePose Full` trên điện thoại là hợp lý về cân bằng độ chính xác/tốc độ:**
   - So với `Lite`, `Full` tăng `+2,60 điểm %` ở `PCK_torso@0,2` (`0,7966 → 0,8226`) và `+5,04 điểm %` ở ngưỡng chặt `PCK_torso@0,05` (`0,3446 → 0,3950`), trong khi độ trễ CPU trung vị chỉ tăng từ `10,94 ms → 15,52 ms` ([08-performance.md](08-performance.md)).
   - So với `Heavy`, `Full` chỉ kém `2,35 điểm %` (`0,8226` so với `0,8461`) nhưng nhanh hơn gấp **3,1 lần** (`15,52 ms` so với `48,26 ms`), phù hợp chạy thời gian thực trên điện thoại.
2. **Sự đối lập giữa miền ảnh đời thường (COCO) và miền bài tập (Penn Action):**
   - Trên COCO `val2017`, `YOLOv8n-pose` (vốn huấn luyện gốc trên COCO) vượt xa `BlazePose Full` (`PCK_torso@0,2 = 0,8419` so với `0,7096`, tỉ lệ phát hiện `99,37%` so với `84,14%` do BlazePose yêu cầu thấy đầu/thân trên rõ ràng).
   - Ngược lại, trên **Penn Action test** (động tác tập gym có các tư thế nằm ngang/chống đẩy), `BlazePose Full` vượt `YOLOv8n-pose` về cả `PCK_torso@0,2` (`0,8226` so với `0,7915`) lẫn `NME_torso` (**`0,1560`** — thấp hơn **2,15 lần** so với `0,3356` của YOLOv8n-pose), do YOLOv8n-pose có nhiều khung phát hiện được người nhưng dự đoán sai nặng toàn bộ chi ở tư thế nằm (`bench_press`, `pushup`).
   - `YOLOv8s-pose` khắc phục đáng kể (`0,8577`, `NME = 0,2044`) nhưng tốn hơn 2,2× thời gian suy luận CPU (`54,62 ms` so với `24,37 ms`). Đây chính là động lực trực tiếp cho thí nghiệm fine-tune `YOLOv8n-pose` (E9, [07-finetune-yolov8-pose.md](07-finetune-yolov8-pose.md)).
3. **Đối chiếu PDJ với Model Card của Google BlazePose GHUM 3D:**
   - Model card của Google công bố PDJ trên 1.400 ảnh điện thoại nội bộ: Lite `87,0%`, Full `91,8%`, Heavy `94,2%`.
   - Trên Penn Action test `full_frame` (ảnh nén web, nhiều động tác thể thao mạnh, nhiều khung tự che khuất), PDJ đo được theo đúng định nghĩa (yêu cầu đồng thời sai số < 20% kích thước thân **và** khớp độ tin cậy ≥ 0,5 khớp nhãn thấy/khuất) chỉ đạt `59,2%` (Lite), `60,9%` (Full) và `58,9%` (Heavy) — thấp hơn khoảng `30 điểm %` so với con số công bố của Google. Điều này khẳng định **không thể lấy số Model Card của nhà cung cấp làm cơ sở kết luận độ chính xác trong bài toán phòng tập**, mà cần đo độc lập kèm biên sai số.
4. **Kiểm soát nhiễu đảo trái/phải nhãn Penn Action (`PCK_fliptol`):**
   - Chênh lệch giữa `PCK_torso@0,2` chặt và `PCK_fliptol@0,2` chỉ khoảng `0,4–0,9 điểm %` (`0,8226` so với `0,8294` ở BlazePose Full, `n_flipped_frames = 680/11.987`; `0,7915` so với `0,8002` ở YOLOv8n-pose, `n_flipped_frames = 1.148/11.987`). Điều này chứng minh bước hiệu chỉnh quy ước đảo trái/phải khi chuyển đổi dữ liệu ([01-data-sources.md](01-data-sources.md) §4) đã loại bỏ phần lớn sai lệch hệ thống.

### 2.3. Độ chính xác theo từng khớp (SW12) trên Penn Action test

Trích từ [`results/20261211-e1-base/pck_per_joint.csv`](results/20261211-e1-base/pck_per_joint.csv) (`PCK_torso@0,2` / `NME_torso`):

| Khớp (SW12) | `BlazePose Full` (`PCK` / `NME`) | `BlazePose Heavy` (`PCK` / `NME`) | `YOLOv8n-pose` (`PCK` / `NME`) | `YOLOv8s-pose` (`PCK` / `NME`) |
|---|---:|---:|---:|---:|
| Vai trái / phải | 0,8382 / 0,8552 (`0,176` / `0,160`) | 0,8559 / 0,8728 (`0,168` / `0,157`) | 0,8179 / 0,8253 (`0,340` / `0,304`) | 0,8751 / 0,8788 (`0,190` / `0,177`) |
| Khuỷu trái / phải | 0,8099 / 0,8035 (`0,159` / `0,161`) | 0,8449 / 0,8392 (`0,143` / `0,150`) | **0,7459 / 0,7586** (`0,362` / `0,324`) | 0,8184 / 0,8460 (`0,248` / `0,203`) |
| Cổ tay trái / phải | 0,7919 / 0,8173 (`0,162` / `0,166`) | 0,8404 / 0,8414 (`0,158` / `0,166`) | **0,7188 / 0,7429** (`0,389` / `0,354`) | 0,7988 / 0,8015 (`0,279` / `0,249`) |
| Hông trái / phải | **0,7483 / 0,7518** (`0,174` / `0,186`) | **0,7650 / 0,7744** (`0,167` / `0,177`) | 0,7874 / 0,7834 (`0,310` / `0,292`) | 0,8545 / 0,8506 (`0,184` / `0,175`) |
| Gối trái / phải | 0,8613 / 0,8505 (`0,132` / `0,147`) | 0,8773 / 0,8736 (`0,126` / `0,138`) | 0,8273 / 0,8173 (`0,332` / `0,315`) | 0,9012 / 0,8912 (`0,173` / `0,160`) |
| Cổ chân trái / phải | 0,8800 / 0,8658 (`0,122` / `0,133`) | 0,8881 / 0,8816 (`0,128` / `0,137`) | 0,8483 / 0,8270 (`0,361` / `0,346`) | 0,8920 / 0,8811 (`0,209` / `0,209`) |

- **BlazePose Full** định vị rất ổn định phần chi dưới (cổ chân `0,87–0,88`, gối `0,85–0,86`) nhưng **yếu nhất ở khớp hông (`0,748–0,752`)**, gây lệch hệ thống ở các góc đi qua hông như góc gối và góc thân.
- **YOLOv8n-pose** lại yếu nhất ở **khuỷu tay (`0,746–0,759`) và cổ tay (`0,719–0,743`)**, nguyên nhân trực tiếp khiến sai số góc khuỷu ở góc quay nghiêng vọt lên tới `28,91°` (mục 04).

### 2.4. Phân tầng theo bài tập và góc nhìn (`strata` trên Penn Action test)

Chỉ liệt kê các tầng có đủ mẫu (`insufficient = false`, trích từ `metrics-*.json`):

| Bài tập | Góc nhìn | Số video | `BlazePose Full` (`PCK_torso@0,2`) | `YOLOv8n-pose` (`PCK_torso@0,2`) | `YOLOv8s-pose` (`PCK_torso@0,2`) |
|---|---|---:|---:|---:|---:|
| `squat` | `side` | 91 | 0,8402 | **0,9114** | 0,9272 |
| `squat` | `front` | 21 | 0,8889 | 0,9095 | 0,9406 |
| `squat` | `back` | 5 | 0,8929 | 0,9431 | 0,9161 |
| `pushup` | `side` | 87 | **0,8786** | 0,7309 | 0,8213 |
| `pushup` | `front` | 19 | 0,7019 | 0,5916 | 0,7014 |
| `pullup` | `side` | 27 | 0,8990 | 0,8512 | 0,9258 |
| `pullup` | `front` | 37 | 0,8273 | 0,8412 | 0,9250 |
| `pullup` | `back` | 37 | 0,7746 | 0,7792 | 0,8199 |
| `bench_press` | `side` | 48 | 0,6715 | **0,5447** | 0,6743 |
| `bench_press` | `front` | 23 | 0,5490 | 0,6168 | 0,7484 |
| `situp` | `side` | 48 | 0,7925 | 0,7895 | 0,8819 |
| `clean_and_jerk` | `side` | 26 | 0,8324 | 0,8272 | 0,8665 |
| `clean_and_jerk` | `front` | 18 | 0,8910 | 0,7723 | 0,8693 |
| `jumping_jacks` | `front` | 49 | 0,9437 | 0,8798 | 0,8998 |

Hai phát hiện nổi bật từ phân tầng:

1. **Ở tư thế đúng chuẩn góc quay nghiêng (`side`) của app**, `BlazePose Full` đạt rất tốt trên `pullup` (`0,8990`), `pushup` (`0,8786`), `squat` (`0,8402`), và `clean_and_jerk` (`0,8324`), nhưng tụt sâu ở `bench_press` (`0,6715`) do ghế tập, thanh tạ và đĩa tạ che khuất hông/khuỷu.
2. **`YOLOv8n-pose` gốc sụt nghiêm trọng trên các bài nằm ngang (`bench_press side = 0,5447`, `pushup side = 0,7309`)** dù rất mạnh ở tư thế đứng (`squat side = 0,9114`), vì dữ liệu huấn luyện gốc COCO thiên về người đứng/ngồi thẳng.

---

## 3. Kết quả E4: Độ bền dưới 9 điều kiện nhiễu phòng tập

Chạy trên `6.129` khung Penn Action test (`stride = 8`, [`results/20261211-e4-noise/summary.md`](results/20261211-e4-noise/summary.md)):

| Điều kiện nhiễu | `BlazePose Full` `det` | `BlazePose Full` `PCK_torso@0,2` (Δ so với `clean`) | `BlazePose Full` `NME` | `YOLOv8n-pose` `det` | `YOLOv8n-pose` `PCK_torso@0,2` (Δ so với `clean`) | `YOLOv8n-pose` `NME` |
|---|---:|---:|---:|---:|---:|---:|
| `clean` (chuẩn) | 0,9437 | **0,8128** (`0,0 pp`) | 0,1584 | 0,9837 | **0,7954** (`0,0 pp`) | 0,3304 |
| `downscale_0.5` | 0,9191 | 0,7692 (`−4,4 pp`) | 0,1722 | 0,9840 | 0,7689 (`−2,7 pp`) | 0,3467 |
| `camera_shake` | 0,9414 | 0,7004 (`−11,2 pp`) | 0,2082 | 0,9840 | 0,6705 (`−12,5 pp`) | 0,3780 |
| `occlusion` | 0,8465 | 0,6679 (`−14,5 pp`) | 0,2174 | 0,9675 | 0,6389 (`−15,7 pp`) | 0,6096 |
| `jpeg_q10` | 0,8331 | 0,6600 (`−15,3 pp`) | 0,2034 | 0,6166 | **0,3446** (`−45,1 pp`) | 0,6375 |
| `downscale_0.25` | 0,8080 | 0,6274 (`−18,5 pp`) | 0,2540 | 0,9540 | 0,6513 (`−14,4 pp`) | 0,4809 |
| `motion_blur` | 0,7605 | 0,5751 (`−23,8 pp`) | 0,2457 | 0,8912 | 0,5041 (`−29,1 pp`) | 0,6225 |
| **`low_light`** | **0,3803** | **0,3111** (`−50,2 pp`) | 0,2445 | 0,7140 | **0,3161** (`−47,9 pp`) | 0,7483 |
| **`combined_gym`** | **0,2571** | **0,1543** (`−65,9 pp`) | 0,3451 | 0,6216 | **0,1827** (`−61,3 pp`) | 1,1770 |

![Đường cong PCK theo các điều kiện nhiễu — E4](results/20261211-e4-noise/pck-curve.png)

### Các hàm ý kỹ thuật rút ra từ E4

1. **Hạ độ phân giải 50% (`downscale_0.5`) gần như an toàn:** cả hai mô hình chỉ giảm `2,7–4,4 điểm %` PCK, cho phép giảm kích thước khung đầu vào trên điện thoại (như cấu hình `useCameraFormat` trong `fe-pose-engine-v3`) để tăng FPS mà hầu như không hy sinh độ chính xác.
2. **Thiếu sáng (`low_light`) là nút thắt nguy hiểm nhất:**
   - Ở `BlazePose Full`, tỉ lệ phát hiện người rơi từ `94,37% → 38,03%` (mất người ở > 60% số khung), kéo PCK xuống `0,3111`.
   - Ở `YOLOv8n-pose`, bộ phát hiện giữ tốt hơn (`71,40%`), nhưng khi phát hiện được thì định vị khớp rất nhiễu (`NME = 0,7483`, sai số góc khuỷu tăng lên `56,75°`).
   - **Khuyến nghị sản phẩm:** cần hiển thị cảnh báo độ sáng yếu ngay trên màn hình canh khung camera AI (hoặc kiểm tra độ sáng trung bình khung hình) trước khi bắt đầu chấm tư thế.
3. **Nén video mạnh (`jpeg_q10`) đánh gục `YOLOv8n-pose` mạnh gấp 3 lần `BlazePose Full`:** PCK của YOLOv8n-pose tụt `−45,1 điểm %` (`0,7954 → 0,3446`) so với `−15,3 điểm %` ở BlazePose Full. Điều này nhắc nhở pipeline tải video lên máy chủ (worker) **không nên nén video quá tay ở phía client** trước khi gửi phân tích.
4. **Mờ chuyển động (`motion_blur`) và che khuất (`occlusion`):** làm giảm `14–29 điểm %` PCK và tăng mạnh nhiễu góc tức thời, củng cố vai trò bắt buộc của bộ lọc làm mượt `Median + EMA` và debounce thời gian (`150 ms`) trong engine v3.

---

## 4. Hạn chế của E1 & E4

- Nhiễu trong E4 là nhiễu tổng hợp trên ảnh Penn Action (chất lượng vốn ≤ 640 × 480), chưa mô phỏng được hiện tượng phản chiếu gương phòng tập hay nhiều người tập song song trong cùng khung hình.
- Toàn bộ kết quả E1/E4 chạy trên runtime `mediapipe 0.10.30` (CPU x86_64); cần đối chiếu thêm với độ trễ/ổn định trên runtime Android `tasks-vision 0.10.26` khi có thiết bị đo (mục 08).

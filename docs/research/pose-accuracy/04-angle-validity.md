# 04. Độ tin cậy phép đo góc và mô phỏng góc đặt camera (E2 & E3)

> Trả lời câu hỏi nghiên cứu **RQ2** (*Các góc mà luật dùng, tính từ khớp dự đoán, sai lệch bao nhiêu so với góc thật?*) và **RQ3** (*Camera lệch khỏi góc nghiêng bao nhiêu thì góc 2D còn đáng tin?*).
> Hồ sơ kết quả gốc: [`results/20261211-e1-base/angles.csv`](results/20261211-e1-base/angles.csv), các biểu đồ `bland-altman-*.png`, và [`results/20261211-e3-yaw/`](results/20261211-e3-yaw/).

---

## 1. Kết quả E2: Sai số đo góc trên đúng 4 phép đo của luật

Tất cả phép đo dùng chung đúng hàm hình học trong `ai-services/app/video_worker/geometry.py`, đánh giá trên Penn Action `test` (`full_frame`, điều kiện `clean`, chọn đúng bên có độ tin cậy cao nhất giống app/worker).

### 1.1. Sai số góc ở góc quay nghiêng (`side`) — góc chuẩn mà app yêu cầu

| Phép đo (`measurement`) | Bài tập dùng phép đo | Mô hình | `n` khung | `MAE (°)` `[CI95]` | `RMSE (°)` | `Bias (°)` | `Bland–Altman LoA 95% (°)` | Độ phủ | `R²` | Hồi quy `đo = a × thật + b` |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| `angle:hip-knee-ankle` | Squat, Lunge, Split Squat, Goblet, RDL | **`BlazePose Full`** *(app)* | 1.761 | **13,24** `[10,80; 16,11]` | 22,41 | +2,62 | `[-41,02; +46,25]` | 86,0% | 0,703 | `0,8982 × thật + 13,99` |
| `angle:hip-knee-ankle` | *(nt)* | `BlazePose Heavy` | 1.597 | 10,88 `[9,05; 12,92]` | 18,57 | +1,25 | `[-35,08; +37,58]` | 78,0% | 0,801 | `0,9901 × thật + 2,35` |
| `angle:hip-knee-ankle` | *(nt)* | `BlazePose Lite` | 1.689 | 17,42 `[14,37; 20,94]` | 27,78 | +7,30 | `[-45,26; +59,85]` | 82,5% | 0,572 | `0,7851 × thật + 31,35` |
| `angle:hip-knee-ankle` | *(nt)* | **`YOLOv8n-pose`** *(worker)* | 1.817 | **11,42** `[9,88; 13,52]` | 17,10 | +6,03 | `[-25,35; +37,41]` | 88,7% | 0,828 | `0,9344 × thật + 13,33` |
| `angle:hip-knee-ankle` | *(nt)* | `YOLOv8s-pose` | 1.768 | 9,30 `[7,77; 11,45]` | 15,17 | +4,08 | `[-24,56; +32,71]` | 86,3% | 0,867 | `1,0015 × thật + 3,91` |
| `angle:shoulder-hip-knee` | Squat (lưng), Deadlift, RDL, Curl, OHP, Pull-up | **`BlazePose Full`** *(app)* | 1.336 | **10,98** `[9,00; 13,18]` | 17,61 | −1,59 | `[-35,98; +32,80]` | 87,4% | 0,820 | `0,9850 × thật + 0,35` |
| `angle:shoulder-hip-knee` | *(nt)* | `BlazePose Heavy` | 1.208 | 10,55 `[8,94; 12,45]` | 16,23 | −2,53 | `[-33,97; +28,91]` | 79,0% | 0,852 | `1,0059 × thật − 3,27` |
| `angle:shoulder-hip-knee` | *(nt)* | **`YOLOv8n-pose`** *(worker)* | 1.350 | **9,52** `[8,17; 10,88]` | 12,98 | +3,90 | `[-20,38; +28,17]` | 88,3% | 0,895 | `0,9468 × thật + 10,81` |
| `angle:shoulder-hip-knee` | *(nt)* | `YOLOv8s-pose` | 1.399 | 9,44 `[8,08; 10,99]` | 13,95 | +1,93 | `[-25,16; +29,03]` | 91,5% | 0,876 | `0,9602 × thật + 7,06` |
| `angle:shoulder-hip-ankle` | Push-up (võng hông), Plank (giữ & võng hông) | **`BlazePose Full`** *(app)* | 920 | **6,27** `[5,51; 7,16]` | 8,49 | +1,19 | `[-15,29; +17,68]` | 88,0% | 0,217 | `0,4571 × thật + 92,95` |
| `angle:shoulder-hip-ankle` | *(nt)* | `BlazePose Heavy` | 875 | 6,25 `[5,37; 7,27]` | 9,54 | +1,10 | `[-17,48; +19,68]` | 83,7% | 0,216 | `0,5438 × thật + 78,18` |
| `angle:shoulder-hip-ankle` | *(nt)* | **`YOLOv8n-pose`** *(worker)* | 708 | **11,27** `[9,19; 13,95]` | 18,31 | −2,47 | `[-38,06; +33,12]` | 67,7% | 0,002 | `0,0604 × thật + 155,94` |
| `angle:shoulder-hip-ankle` | *(nt)* | `YOLOv8s-pose` | 728 | 8,30 `[6,94; 10,06]` | 13,15 | +0,60 | `[-25,16; +26,37]` | 69,6% | 0,245 | `0,7502 × thật + 42,69` |
| `angle:shoulder-elbow-wrist` | Push-up, Pull-up, Bench Press, Curl, OHP, Row | **`BlazePose Full`** *(app)* | 1.950 | **16,36** `[13,54; 19,59]` | 27,28 | +3,60 | `[-49,41; +56,60]` | 86,3% | 0,673 | `0,8078 × thật + 24,69` |
| `angle:shoulder-elbow-wrist` | *(nt)* | `BlazePose Heavy` | 1.847 | 14,11 `[11,59; 17,08]` | 24,55 | +1,88 | `[-46,11; +49,87]` | 81,7% | 0,728 | `0,8679 × thật + 16,63` |
| `angle:shoulder-elbow-wrist` | *(nt)* | `BlazePose Lite` | 1.932 | 19,20 `[16,46; 22,34]` | 30,56 | +3,38 | `[-56,17; +62,92]` | 85,5% | 0,590 | `0,7354 × thật + 32,65` |
| `angle:shoulder-elbow-wrist` | *(nt)* | **`YOLOv8n-pose`** *(worker)* | 1.602 | **28,91** `[24,17; 34,38]` | 44,51 | −3,70 | `[-90,66; +83,27]` | 70,9% | 0,278 | `0,4985 × thật + 51,94` |
| `angle:shoulder-elbow-wrist` | *(nt)* | `YOLOv8s-pose` | 1.772 | 20,73 `[17,49; 24,26]` | 34,02 | −1,15 | `[-67,81; +65,51]` | 78,4% | 0,518 | `0,7212 × thật + 29,81` |

### 1.2. Biểu đồ Bland–Altman (4 phép đo góc — E1/E2)

| Góc gối (`hip-knee-ankle`) | Góc hông (`shoulder-hip-knee`) |
|---|---|
| ![Bland–Altman góc gối](results/20261211-e1-base/bland-altman-angle_hip-knee-ankle.png) | ![Bland–Altman góc hông](results/20261211-e1-base/bland-altman-angle_shoulder-hip-knee.png) |

| Góc thân (`shoulder-hip-ankle`) | Góc khuỷu (`shoulder-elbow-wrist`) |
|---|---|
| ![Bland–Altman góc thân](results/20261211-e1-base/bland-altman-angle_shoulder-hip-ankle.png) | ![Bland–Altman góc khuỷu](results/20261211-e1-base/bland-altman-angle_shoulder-elbow-wrist.png) |

### 1.3. So sánh góc nhìn `side` so với `front` / `back` trên `BlazePose Full`

| Phép đo | `side` MAE (°) / Bias (°) | `front` MAE (°) / Bias (°) | `back` MAE (°) / Bias (°) | Hàm ý |
|---|---:|---:|---:|---|
| `angle:hip-knee-ankle` | **13,24** / +2,62 | 16,45 / **−12,20** | 13,21 / −10,34 | Quay chính diện gây bias âm nặng (−12,2°), làm squat nông bị đo thành sâu giả |
| `angle:shoulder-hip-knee` | **10,98** / −1,59 | 15,20 / **−11,54** | 9,48 / −6,44 | Quay chính diện lệch hệ thống −11,5°, làm tăng báo nhầm gập thân |
| `angle:shoulder-elbow-wrist` | **16,36** / +3,60 | 21,97 / **+13,53** | 22,07 / +15,14 | Quay chính diện/sau lưng tạo bias dương +13,5 đến +15,1° do hiệu ứng co ngắn cánh tay |
| `angle:shoulder-hip-ankle` | **6,27** / +1,19 | 8,24 / +2,52 (`n=23`, phủ 32,9%) | 90,64 (`n=10`) | Chỉ đáng tin ở góc quay nghiêng (`n=920`, độ phủ 88,0%) |

### 1.4. Phân tích chuyên sâu từ E2

1. **Độ tin cậy khác nhau rõ rệt theo từng khớp:**
   - Góc thân `shoulder-hip-ankle` có sai số nhỏ nhất ở `BlazePose Full` (`MAE = 6,27°`, `LoA [-15,3°; +17,7°]`), nhưng `R² = 0,217` thấp là do trong dữ liệu `pushup` hầu hết các khung có góc thân thật nằm sát dải hẹp `165–180°` (phương sai góc thật nhỏ, không phải do đo kém).
   - Góc hông `shoulder-hip-knee` (`MAE = 10,98°`, `R² = 0,820`, `bias = −1,59°`) và góc gối `hip-knee-ankle` (`MAE = 13,24°`, `R² = 0,703`, `bias = +2,62°`) tương quan tuyến tính tốt với góc thật, đủ tin cậy để đếm rep và hiệu chỉnh ngưỡng.
   - **Góc khuỷu `shoulder-elbow-wrist` là phép đo nhiễu nhất:** `BlazePose Full` có `MAE = 16,36°` (`LoA [-49,4°; +56,6°]`), còn `YOLOv8n-pose` gốc có `MAE = 28,91°` (`R² = 0,278`, độ phủ chỉ `70,9%`). Điều này giải thích tại sao các bài đẩy/kéo tay (`bench_press`, `pull_up`, `push_up`) rất dễ bị sai góc nếu quay lệch hoặc nếu mô hình yếu ở cổ tay/khuỷu tay (và ở E9, fine-tune đã kéo MAE góc khuỷu của YOLOv8n-pose xuống còn `13,48°`, `R² = 0,828`).
2. **Ý nghĩa của `LoA 95%` rộng (`±35°` đến `±56°`) ở mức khung đơn lẻ:**
   - Do còn các khung ngoại lai (khớp bị che, thanh tạ chắn tay, hoặc 1 khung nhảy điểm), sai số đơn khung có đuôi rộng.
   - Vì vậy, **tuyệt đối không được ra quyết định lỗi chỉ từ 1 khung hình đơn lẻ** — đây là cơ sở định lượng cho bộ ổn định (`Median-3/5 + EMA` kết hợp debounce liên tiếp `150 ms`) đang chạy trong cả app và worker.
3. **Đổi ngưỡng thật sang ngưỡng đo được cho E6:**
   - Các phương trình hồi quy ở bảng 1.1 (`đo = a × thật + b`) được dùng trực tiếp trong công cụ hiệu chỉnh E6 ([05-exercise-standards.md](05-exercise-standards.md)) để bù độ chệch hệ thống của `BlazePose Full` (ví dụ góc gối thật `78,24°` tương ứng `0,8982 × 78,24 + 13,99 ≈ 84,3° → 84°` khi BlazePose Full đo).

---

## 2. Kết quả E3: Mô phỏng góc đặt camera 3D trên EC3D

Chạy `python -m app.eval.standards yaw-sim` trên toàn bộ các chuỗi nhãn `correct` của EC3D (**`n = 10.623` khung 3D** thuộc 3 bài Squat, Lunges, Plank; kết quả tại [`results/20261211-e3-yaw/yaw_sim.csv`](results/20261211-e3-yaw/yaw_sim.csv), [`ratio.csv`](results/20261211-e3-yaw/ratio.csv) và [`yaw_sim.md`](results/20261211-e3-yaw/yaw_sim.md)).
Trong quy ước mô phỏng: `yaw = 0°` là camera đặt vuông góc ngang hông (quay nghiêng thuần), `yaw = 90°` là quay chính diện; `pitch` là góc chúc máy từ trên xuống (`0°`, `15°`, `30°`).

### 2.1. Góc lệch `yaw` tối đa cho phép (tại `pitch = 0°`)

| Ngưỡng sai số chiếu `p95` (áp trên cả 6 phép đo) | `Yaw` tối đa đạt chuẩn | Tỉ lệ vai/thân trung vị tại `yaw` đó | So sánh với `SIDE_VIEW_MAX_RATIO = 0,55` hiện tại |
|---|---:|---:|---|
| `p95 ≤ 5°` | **Không có** | — | Ngay tại `yaw = 0°`, chuyển động ngoài mặt phẳng đứng đã gây `p95 = 9,22°` ở góc hông và `8,82°` ở góc khuỷu |
| **`p95 ≤ 10°`** | **`15°`** | **`0,1080`** (p95: `0,2911`) | `0,1080 ≤ 0,55` (ngưỡng hiện tại `0,55` quá lỏng) |

### 2.2. Diễn biến sai số chiếu 2D theo `yaw` và `pitch` (trích `yaw_sim.csv`, `n = 10.623` khung)

| `Yaw (°)` | `Pitch (°)` | Góc gối `hip-knee-ankle` (`median` / `p95`) | Góc hông `shoulder-hip-knee` (`median` / `p95`) | Góc khuỷu `shoulder-elbow-wrist` (`median` / `p95`) | Góc thân `shoulder-hip-ankle` (`median` / `p95`) | Tỉ lệ vai/thân (`median` / `p95`) |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 | **0,70°** / **2,73°** | 0,95° / 9,22° | 1,80° / 8,82° | 1,65° / 6,53° | 0,0845 / 0,1728 |
| 5 | 0 | 0,59° / 2,53° | 1,32° / 8,69° | 1,81° / 7,89° | 1,80° / 7,31° | 0,0508 / 0,2020 |
| 10 | 0 | 0,50° / 2,90° | 1,76° / 9,16° | 1,78° / 7,81° | 1,83° / 8,28° | 0,0640 / 0,2476 |
| **15** | **0** | **0,55° / 3,55°** | **2,22° / 9,93°** | **1,61° / 8,84°** | **2,26° / 9,30°** | **0,1080 / 0,2911** |
| 20 | 0 | 0,79° / 4,35° | 2,69° / **10,98°** | 1,76° / **11,17°** | 3,05° / **10,53°** | 0,1581 / 0,3320 |
| 0 | 15 | 1,40° / 5,22° | 1,66° / 8,51° | 2,03° / **14,43°** | 0,56° / 5,52° | — |
| 15 | 15 | 1,56° / 8,51° | 1,77° / 8,88° | 2,10° / **14,36°** | 0,96° / 7,77° | — |
| 0 | 30 | 2,74° / 9,61° | 3,00° / 9,54° | 3,94° / **23,94°** | 3,30° / 7,90° | — |
| 15 | 30 | 3,57° / **16,47°** | 3,80° / **13,21°** | 4,28° / **24,38°** | 2,43° / 9,25° | — |

### 2.3. Tỉ lệ vai/thân theo `yaw` so với `SIDE_VIEW_MAX_RATIO = 0,55`

| `Yaw (°)` | 0° | 15° | 30° | 45° | 60° | 70° | **75°** | 90° |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Trung vị vai/thân | 0,0845 | **0,1080** | 0,2547 | 0,3840 | 0,4869 | 0,5371 | **0,5531** | 0,5832 |
| `p95` vai/thân | 0,1728 | **0,2911** | 0,4061 | 0,4955 | 0,5553 | 0,5776 | 0,5839 | 0,5927 |

### 2.4. Kết luận & khuyến nghị kỹ thuật từ E3

1. **Vì sao bắt buộc quay nghiêng (trả lời trực tiếp RQ3):**
   - Với `yaw ≤ 15°` và máy đặt ngang tầm người (`pitch = 0°`), sai số hình học chiếu 2D của góc gối rất nhỏ (`median 0,55°`, `p95 3,55°`) và cả 4 góc khớp đều giữ `p95 < 10°`.
   - Từ `yaw = 20°` trở đi, đồng loạt 3 góc (`shoulder-hip-knee`, `shoulder-elbow-wrist`, `shoulder-hip-ankle`) vượt `p95 > 10°`.
   - **Góc chúc máy `pitch` ảnh hưởng rất mạnh đến tay và gối:** chỉ cần đặt điện thoại cao/thấp tạo `pitch = 30°` ở `yaw = 15°`, sai số `p95` của góc khuỷu nhảy vọt lên `24,38°` và góc gối lên `16,47°`. Do đó hướng dẫn đặt máy cần nhấn mạnh đồng thời: **quay ngang người (lệch tối đa ~15°) và đặt điện thoại ngang tầm hông/thân, tránh chúc xuống quá 15°**.
2. **Phát hiện lỗ hổng ở ngưỡng `SIDE_VIEW_MAX_RATIO = 0,55` hiện tại:**
   - Ở `yaw = 15°`, tỉ lệ vai/thân trung vị chỉ là `0,1080` và phân vị `p95` là `0,2911`.
   - Ngưỡng `SIDE_VIEW_MAX_RATIO = 0,55` mà màn canh khung hiện tại đang dùng thực tế chỉ vượt ngưỡng trung vị tại **`yaw ≈ 75°`** (`0,5531`) — nghĩa là người tập xoay gần như chính diện (`45–70°`) vẫn được hệ thống chấp nhận là "góc nghiêng"!
   - **Khuyến nghị nâng cấp vòng sau:** siết ngưỡng cảnh báo mềm quanh `0,30` (tương ứng `p95` của `yaw = 15°`, hoặc `0,35` để dung sai cơ thể vai rộng) và chỉ chặn cứng quanh `0,45`, thay vì để một ngưỡng đơn `0,55` quá lỏng. *(Lưu ý: do EC3D chỉ có 4 người tập với độ rộng vai chuẩn hoá, cần kiểm thử thêm trên người thật vai rộng/hẹp trước khi đổi hằng số production.)*

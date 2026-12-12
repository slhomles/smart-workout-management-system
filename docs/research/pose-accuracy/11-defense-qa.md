# 11. Bộ câu hỏi bảo vệ dự kiến và dẫn chứng số liệu

> Người đọc: thành viên nhóm chuẩn bị bảo vệ trước hội đồng chấm đồ án. Mọi câu trả lời dưới đây đều trỏ thẳng tới con số đã kiểm chứng trong `docs/research/pose-accuracy/` và `results/`.

---

### Câu 1: Độ chính xác của mô hình nhận diện khớp đã được đánh giá thực nghiệm chưa, hay nhóm chỉ chép số từ tài liệu của Google/Ultralytics?

- **Trả lời:** Đã đánh giá thực nghiệm độc lập hoàn toàn trên dữ liệu công khai có nhãn (`seed = 0`, khoảng tin cậy 95% bootstrap theo cụm video/ảnh, không chép số nhà cung cấp).
- **Dẫn chứng ([03-keypoint-accuracy.md](03-keypoint-accuracy.md), `results/20261211-e1-base/`):**
  - Chấm 5 mô hình trên `11.987` khung (`547` video) Penn Action `test` giao thức `full_frame` và 2 mô hình trên `2.390` người COCO `val2017` `gt_crop`.
  - `BlazePose Full` (ghim đúng file `.task` `float16/1` SHA-256 `5134a3aa...` của app) đạt `PCK_torso@0,2 = 0,8226` `[0,7938; 0,8447]`, `PCK_bbox@0,2 = 0,8746`, `NME_torso = 0,1560`.
  - Đặc biệt, khi tính đúng chỉ số `PDJ` theo định nghĩa của Model Card Google BlazePose GHUM 3D, `BlazePose Full` trên Penn Action chỉ đạt **`60,9%`** (thấp hơn khoảng `30 điểm %` so với con số `91,8%` trên 1.400 ảnh nội bộ Google công bố) — chứng minh đánh giá độc lập là bắt buộc.

---

### Câu 2: Vì sao ứng dụng chọn `BlazePose Full` trên điện thoại và `YOLOv8n-pose` trên máy chủ?

- **Trả lời:** Dựa trên đánh đổi định lượng giữa độ chính xác khớp/góc và độ trễ suy luận (E1, E2, E10):
  - **Trên điện thoại:** `BlazePose Full` tăng `+2,60 pp` PCK (và `+5,04 pp` ở ngưỡng chặt `@0,05`) so với `Lite` mà chỉ tăng trễ CPU từ `10,94 ms → 15,52 ms`, trong khi nhanh gấp **3,1 lần** `Heavy` (`48,26 ms`, chỉ hơn `2,35 pp`). Ngoài ra `BlazePose Full` vượt `YOLOv8n-pose` gốc trên bài tập thể hình (`PCK 0,8226` so với `0,7915`; `NME 0,1560` thấp hơn 2,15 lần; góc khuỷu `16,36°` so với `28,91°`).
  - **Trên máy chủ worker (không GPU):** `YOLOv8n-pose` có tỉ lệ phát hiện người cao (`98,36%` trên Penn, `99,37%` trên COCO), hỗ trợ nhận diện nhiều người và nhanh gấp **2,24 lần** `YOLOv8s-pose` (`24,37 ms` so với `54,62 ms` p50 CPU).

---

### Câu 3: Góc khớp mà ứng dụng đo được có sai số bao nhiêu? Có đáng tin để chấm kỹ thuật không?

- **Trả lời:** Đã đo trực tiếp trên đúng 4 phép đo của `pose-rules.json` bằng đúng mã hình học sản phẩm `geometry.py` (E2, [04-angle-validity.md](04-angle-validity.md)).
- **Dẫn chứng (`BlazePose Full`, góc quay nghiêng `side`):**
  - Góc thân `shoulder-hip-ankle`: `MAE = 6,27°` `[5,51°; 7,16°]`.
  - Góc hông `shoulder-hip-knee`: `MAE = 10,98°` `[9,00°; 13,18°]`, `R² = 0,820`.
  - Góc gối `hip-knee-ankle`: `MAE = 13,24°` `[10,80°; 16,11°]`, `R² = 0,703`.
  - Góc khuỷu `shoulder-elbow-wrist`: khó nhất với `MAE = 16,36°` `[13,54°; 19,59°]`, `R² = 0,673`.
- **Cách đảm bảo độ tin cậy dù sai số đơn khung có `LoA 95%` rộng:** hệ thống không bao giờ báo lỗi từ 1 khung đơn lẻ mà đi qua chuỗi ổn định tín hiệu (`Median + EMA` + giữ bên `hysteresis` + debounce liên tiếp `150 ms` + lọc rep `< 400 ms`), giúp hạ tỉ lệ báo nhầm trên 22 chuỗi Squat & Lunge làm đúng xuống **`0,00` lần/phút** (`ts-v3`).

---

### Câu 4: Tại sao ứng dụng yêu cầu người tập quay nghiêng? Nếu người tập đặt điện thoại hơi lệch góc thì sao?

- **Trả lời:** Hai bằng chứng độc lập từ E2 và E3 ([04-angle-validity.md](04-angle-validity.md)):
  - **Từ E2 (Penn Action thật):** khi quay chính diện (`front`), góc gối và góc hông bị lệch hệ thống `−11,5°` đến `−12,2°` (khiến squat nông bị đo thành sâu giả), còn góc khuỷu lệch `+13,5°`.
  - **Từ E3 (mô phỏng xoay 3D trên `10.623` khung EC3D):** để sai số chiếu 2D ở phân vị `p95` không vượt `10°` trên mọi phép đo, góc lệch ngang `yaw` tối đa cho phép là **`15°`** (và góc chúc máy `pitch` không nên quá `15°`; nếu `pitch = 30°`, sai số `p95` góc khuỷu nhảy vọt lên `24,38°`).
  - **Phát hiện cần cải tiến:** tại `yaw = 15°`, tỉ lệ vai/thân trung vị là `0,1080` (`p95 = 0,2911`), trong khi ngưỡng `SIDE_VIEW_MAX_RATIO = 0,55` hiện tại chỉ chặn từ `yaw ≈ 75°`. Nhóm đề xuất siết ngưỡng cảnh báo mềm về `0,30–0,35` ở vòng tới sau khi đo kiểm trên nhiều tạng người thật.

---

### Câu 5: Bộ tiêu chuẩn 15 bài tập được dựng thế nào? Có phải nhóm "tự bịa" ngưỡng góc không?

- **Trả lời:** Không tự bịa. Toàn bộ 32 mục ngưỡng của 15 bài đều có hồ sơ nguồn gốc máy đọc được trong [`shared/constants/pose-rules-provenance.json`](../../../shared/constants/pose-rules-provenance.json), kiểm hợp lệ tự động trong CI (`python -m app.eval.standards check` → `OK 15 exercises`, khóa chặt `rules_sha256`), thẩm định qua 3 lớp ([05-exercise-standards.md](05-exercise-standards.md)):
  1. **Tài liệu sinh cơ học:** 14 nghiên cứu PubMed có bình duyệt + 15 hướng dẫn ExRx.
  2. **Sai số đo mô hình E2:** gắn `MAE`, `LoA 95%` và hồi quy tuyến tính đổi góc thật → góc đo.
  3. **Dữ liệu có nhãn (`train` only):** ROM Penn Action train và ROC EC3D train.
- Mức bằng chứng được tính tự động (không gán tay): **`A: 6` (18,8%), `B: 20` (62,5%), `C: 6` (18,8%)**. Nhóm công khai minh bạch 6 mục mức C nào chưa có dữ liệu kiểm chứng thay vì "đánh bóng".

---

### Câu 6: Trong báo cáo E8, vì sao bài `Plank` báo lỗi trên 25/25 chuỗi (`40,45` báo nhầm/phút) và ở E6 `PLANK_HIP_PIKE` đề xuất tận `89,22°`? Có phải lỗi thuật toán của app không?

- **Trả lời:** **Hoàn toàn không phải lỗi thuật toán** (`measure_segment_tilt` đã qua toàn bộ unit test hình học `APRV-05/06` và `PENG-07` với plank ngang `0°` → 0 lỗi).
- **Bằng chứng điều tra trực tiếp trên `data_3D.pickle` của EC3D ([05-exercise-standards.md](05-exercise-standards.md) §3):** tác giả EC3D đã xoay chuẩn hoá toàn bộ khung xương 3D sao cho đoạn thân (`hip → shoulder`) luôn dựng thẳng đứng dọc trục `+z` (`Δz = 0,191–0,201`, `Δxy = 0,016–0,020`) cho cả 3 bài tập — kể cả Plank nằm ngang! Do đó góc nghiêng thân so với phương ngang luôn rơi vào `86,6°–90,0°` (vượt `max_deg = 25°` ở 100% khung). Đồng thời ngay chuỗi `Plank/correct` EC3D có `min(shoulder-hip-ankle)` trung vị `151,2° < 160°` nên kích hoạt luôn `PLANK_HIP_SAG`. Tách riêng 2 bài hợp lệ hình học (Squat + Lunge), `ts-v3` đạt **`0,00` báo nhầm/phút**.

---

### Câu 7: Vì sao `SQUAT_SHALLOW_DEPTH` đạt `AUC = 0,97` trên tập train nhưng khi kiểm tra trên tập test (`Vidit`) lại chỉ đạt recall `0/4`?

- **Trả lời:** Đây là ví dụ thực nghiệm kinh điển của **biến thiên liên cá thể trên bộ dữ liệu ít người (`n = 4`)** và cũng là bằng chứng nhóm không hề "nhìn trộm" tập test:
  - Trên 3 người train (`Hugues/Isinsu/Sena`), lớp `not_low_enough` có góc gối nhỏ nhất phân tách rất rõ ở ngưỡng thật `78,24°` (ánh xạ `84°`, `AUC = 0,97`).
  - Nhưng người tập thứ 4 (`Vidit`) cực kỳ linh hoạt: ở cả 4 chuỗi bị gán nhãn `not_low_enough`, góc gối nhỏ nhất của `Vidit` vẫn xuống tới `59,7°; 67,2°; 71,2°; 78,9°` — tức sâu hơn cả ngưỡng `90°` lẫn `84°`. Với một ngưỡng cố định cho mọi người tập (không cá nhân hoá theo người dùng), không thể tách riêng người có độ dẻo cao như `Vidit` mà không gây báo nhầm hàng loạt cho người bình thường.

---

### Câu 8: Tại sao đã chạy hiệu chỉnh E6 xong mà Cổng 1 lại quyết định **giữ nguyên `pose-rules.json`**?

- **Trả lời:** Vì nhóm không áp dụng mù quáng kết quả train mà **đã chạy thí nghiệm đối chứng trước–sau (`20261212-*-after`) trên tập test `Vidit` và bộ test tích hợp** ([05-exercise-standards.md](05-exercise-standards.md) §4, [06-rep-form-evaluation.md](06-rep-form-evaluation.md) §4):
  1. Nâng `extended_deg` của Squat `160 → 162` làm tụt 16,1 pp tỉ lệ đếm đúng rep (`51,61% → 35,48%`).
  2. Hạ `flexed_deg` của Lunge `100 → 91` làm F1 `partial_rom` tụt từ `0,9000 → 0,7826` (`FP` tăng từ `1 → 4`).
  3. Gắn `margin_deg = 11°` (`1,0 × MAE`) lên `SQUAT_BACK_ROUNDING` (`min_deg = 40°`) kết hợp lọc Median + EMA + debounce 150 ms làm lọc mất cả lỗi gù lưng nặng `25°` (400 ms) trong ca test `PENG-06`.
- Thay vì tinh chỉnh lại tham số sau khi đã biết điểm tập test (vi phạm kỷ luật thực nghiệm), nhóm chốt giữ luật v2 ổn định, nâng cấp đầy đủ `pose-rules-provenance.json`, bảo toàn 267/267 test xanh và công bố trọn vẹn cả kết quả ablation làm cơ sở cho chu kỳ cải tiến tiếp theo.

---

### Câu 9: Quá trình fine-tune `YOLOv8n-pose` (E9) diễn ra thế nào? Vì sao vòng 1 bị từ chối (No-Go) còn vòng 2 lại được triển khai lên Staging (Go)?

- **Trả lời:** Đây là minh chứng rõ nhất cho quy trình MLOps có cổng kiểm soát chất lượng thực chất ([07-finetune-yolov8-pose.md](07-finetune-yolov8-pose.md)):
  - **Vòng 1 (NO-GO):** huấn luyện đơn miền 100% trên Penn Action đẩy `PCK_torso@0,2` lên `0,9309` (`+13,94 pp`), nhưng gặp **quên thảm hoạ** trên COCO `val2017` (`PCK −62,02 pp`, `detection_rate 99,37% → 45,90%`) và mất phát hiện trong `low_light` (`71,40% → 31,24%`). Chẩn đoán Stage 7 chỉ ra 3 nguyên nhân gốc: 0% dữ liệu replay COCO, `optimizer=auto` ghi đè `lr0` lên `0,0096` (gấp 5× dự kiến), và thiếu tăng cường nhiễu phòng gym / 5 điểm mặt. Nhóm kiên quyết **không triển khai v1**.
  - **Vòng 2 (GO — đã triển khai Staging `876786ff3539`):** xây tập hỗn hợp `penn_coco_v2.zip` (`39.914` ảnh train gồm Penn + ~33% COCO `train2017` full/tight-crop đủ 17 khớp + 8.000 bản sao nhiễu phòng gym ngẫu nhiên, xác minh `0` trùng lặp với Penn `test` & COCO `val2017`) và ép tường minh `AdamW (lr0=0,0005, cos_lr, freeze=0)` trên NVIDIA L4. Kết quả vượt trọn vẹn **4/4 tiêu chí Go**:
    1. **Penn Action `test`:** `PCK_torso@0,2 = 0,9351` (**`+14,35 pp`**, `p = 0,0001`), `NME_torso = 0,1402` (`−58,2%`), góc khuỷu `side` MAE giảm từ **`28,89° → 11,39°`** (`−60,6%`, `R²: 0,279 → 0,878`).
    2. **Chống quên COCO `val2017`:** **`detection_rate = 0,9937`** (giữ nguyên 100%, `0,00 pp` tụt) và `PCK_torso@0,2 = 0,7933` (chỉ giảm `4,86 pp`, phục hồi `+57,16 pp` so với v1).
    3. **Độ bền nhiễu phòng gym (9/9 điều kiện E4):** thắng Base ở cả 9/9 điều kiện (`low_light: 0,3162 → 0,8552`, `motion_blur: 0,5039 → 0,8767`, `jpeg_q10: 0,3446 → 0,8802`, `combined_gym: 0,1829 → 0,5092`, tất cả `p = 0,0001`).
    4. **Độ trễ:** không đổi (`12,74 ms` vs `12,69 ms` trên L4; `286,2 ms` p50 CPU trong container Staging).

---

### Câu 10: Nhóm tránh rò rỉ dữ liệu (`data leakage`) giữa train và test như thế nào?

- **Trả lời:** Áp dụng chặt 4 lớp bảo vệ ([02-methodology.md](02-methodology.md) §3):
  1. **Penn Action:** tôn trọng ranh giới `train`/`test` chính thức; khi tách `val` cho E9 (`481/53` video), tách **theo video** chứ không tách ngẫu nhiên theo khung hình.
  2. **EC3D:** tách **theo người tập** (`Hugues/Isinsu/Sena` cho E6 train; giữ nguyên `Vidit` 88 chuỗi hoàn toàn độc lập cho E7/E8 test, đúng chuẩn bài báo ACCV 2022).
  3. **Kiểm tra chống quên độc lập:** dùng COCO `val2017` (không nằm trong tập train E9).
  4. **Không chỉnh ngược theo tập test:** khi thấy Cổng 1 và Cổng 2 chưa đạt kỳ vọng trên tập test/COCO, nhóm chấp nhận kết quả âm (No-Go) thay vì tinh chỉnh hậu kiểm trên tập test.

---

### Câu 11: Hai luồng App (TypeScript) và Worker (Python) viết bằng 2 ngôn ngữ khác nhau — làm sao đảm bảo chấm điểm nhất quán?

- **Trả lời:** Cả hai luồng đọc chung **một tệp duy nhất** `shared/constants/pose-rules.json` (khóa SHA-256) và được kiểm đối chứng tự động bằng bộ hợp đồng replay C4/C5 (`python -m app.eval.rep_form parity`) trên 88 chuỗi thật ([06-rep-form-evaluation.md](06-rep-form-evaluation.md) §5):
  - `n_rules_mismatch = 0` (khớp luật 100%).
  - `rep_count_match_rate = 1,0000` (88/88 chuỗi khớp tuyệt đối số rep).
  - `start_offset_diff = 0,0 ms` (cả trung bình lẫn trung vị).
  - `jaccard_mean = 0,9659` (`85/88` chuỗi khớp tập mã lỗi tuyệt đối; 3 chuỗi chênh do khác biệt kiến trúc đã ghi nhận rõ: debounce khung so với ms và cách ghi mã partial).

---

### Câu 12: Điều kiện phòng tập thiếu sáng ảnh hưởng lớn nhất trong E4 — hệ thống giải quyết thế nào?

- **Trả lời:** E4 định lượng rõ `low_light` làm `BlazePose Full` mất phát hiện ở `62%` khung hình (`PCK` giảm `−50,2 pp`) và làm `YOLOv8n-pose` gốc tụt xuống `PCK = 0,3162` (`jpeg_q10` tụt xuống `0,3446`). Nhóm đã giải quyết đồng bộ cả hai luồng: (1) **Luồng video worker (đã kiểm chứng & triển khai Staging):** mô hình `YOLOv8n-pose-ft-v2` tăng độ bền thiếu sáng `low_light` lên **`0,8552` (`+53,90 pp`, `det = 98,32%`)**, `motion_blur` lên **`0,8767` (`+37,28 pp`)**, `jpeg_q10` lên **`0,8802` (`+53,56 pp`)** và `combined_gym` lên **`0,5092` (gấp 2,78×)**; (2) **Luồng app di động:** tận dụng `downscale_0.5` an toàn (`−2,7` đến `−4,4 pp`), không nén quá mạnh video gửi lên worker, và hướng tới bổ sung cảnh báo độ sáng yếu trên màn canh khung.

---

### Câu 13: Hiệu năng FPS trên điện thoại thật và đánh giá người dùng cuối (E10/E11 mobile) đã có chưa?

- **Trả lời:** Chưa có số liệu đo trên thiết bị vật lý, và bộ tài liệu ghi rõ ràng **"chưa có số liệu"** tại [08-performance.md](08-performance.md) §4 và [09-ux-evaluation.md](09-ux-evaluation.md) §3 (tuyệt đối không suy diễn hay giả lập số liệu). Mã nguồn đối chứng `v3` so với `legacy` (`sw-perf/v1`) cùng tính năng giọng nói/giữ sáng màn hình (`fe-ai-trainer-ux-v3`) đã tích hợp sẵn trong bản APK `0.3.0`, sẵn sàng chạy theo đúng quy trình đo 60 giây × 3 lần ngay khi có thiết bị thử nghiệm.

---

### Câu 14: Toàn bộ thí nghiệm cloud tốn bao nhiêu chi phí và hội đồng có tái lập được không?

- **Trả lời:** Tổng chi phí thực tế cho **cả 2 vòng fine-tune (5 Vertex AI Custom Jobs: 3 job T4 vòng 1 ~`2,71–2,83 USD` + 1 job CPU build dataset v2 `0,04 USD` + 1 job NVIDIA L4 train & đánh giá toàn diện v2 `5,66 USD`) cộng lưu trữ GCS** là **`~8,43–8,55 USD`** (~215.000 VND) — thấp hơn rất nhiều so với ngân sách dự phòng 40 USD. Toàn bộ quy trình tái lập được đóng gói thành CLI tất định trong `ai-services/app/eval/` với `seed = 0`, kèm đầy đủ `run-manifest.json` (git SHA, mã băm dữ liệu/trọng số, phiên bản thư viện), CSV/JSON/PNG trong `docs/research/pose-accuracy/results/` và bản sao đầy đủ trọng số `.pt`/dự đoán `.jsonl` trên GCS.

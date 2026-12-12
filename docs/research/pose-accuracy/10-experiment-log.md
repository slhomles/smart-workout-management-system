# 10. Nhật ký thí nghiệm

> Ghi theo ngày, kể cả lần chạy thất bại hay kết quả không như mong đợi. Mỗi lần chạy có số liệu trỏ tới `results/<run-id>/`.
> Người đọc: hội đồng chấm đồ án và nhóm.

## 11/12/2026

### Ghim model của app

- **Việc:** so file `pose_landmarker_full.task` tải từ đường dẫn `float16/latest` (CI dùng tới nay) với bản có số phiên bản
  `float16/1`.
- **Kết quả:** hai file cùng dung lượng (9.398.198 byte) nhưng khác SHA-256. Giải nén ra thì hai model bên trong
  (`pose_detector.tflite`, `pose_landmarks_detector.tflite`) trùng mã băm; chỉ khác thời điểm đóng gói trong file zip (lệch 2 giây).
  Bản Lite và Heavy thì `latest` trùng hẳn bản `1`.
- **Kết luận:** model app dùng tới nay chính là bản `1`. CI được đổi sang tải `float16/1` và dừng build nếu SHA-256 khác
  `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1`. Nhờ vậy model được đánh giá và model trong app là một.

### Tải dữ liệu công khai

- **Penn Action:** tải từ máy chủ gốc của University of Pennsylvania. Một kết nối chỉ đạt khoảng 160 KB/s (ước tính hơn 5 giờ cho
  3,2 GB). Máy chủ hỗ trợ tải theo đoạn (HTTP Range), nên phần còn lại được tải bằng 8 đoạn song song (khoảng 1 MB/s) rồi ghép lại và
  kiểm bằng `gzip -t` cùng SHA-256 (mục 01).
- **COCO val2017:** tải từ `images.cocodataset.org`.
- **EC3D:** file `data_3D.pickle` (21 MB) có sẵn trong repo GitHub của tác giả, không cần Google Drive.

### Trinh sát EC3D

- **An toàn:** file pickle có thể chứa mã thực thi. Đã liệt kê các lớp mà file yêu cầu bằng `pickletools` (không nạp). Chỉ có
  `numpy.core.multiarray._reconstruct`, `numpy.ndarray`, `numpy.dtype`, nên nạp bằng bộ giải chỉ cho phép đúng ba lớp này.
- **Cấu trúc:** `labels` (29.789 × 5: bài tập, người tập, nhãn, rep, khung) và `poses` (29.789 × 3 × 25). Có 371 chuỗi, mỗi chuỗi là
  một rep dài 24–208 khung.
- **Bố cục khớp:** OpenPose BODY_25. Căn cứ: độ dài xương hai bên tương đương (đùi 0,140 so với 0,141; cánh tay trên 0,103 so với
  0,108) và vai trái nằm phía +x so với vai phải. Trục z hướng lên: cổ cao hơn cổ chân 0,386 theo z, gần 0 theo x và y.
- **Nhãn:** đánh số chung cho cả ba bài. Cách đánh số suy ra từ thứ tự lớp trong Table 1 của bài báo và khớp đúng tập nhãn của từng
  bài trong file: 1 đúng, 2 chân quá rộng, 3 gối đổ vào, 4 chưa đủ sâu, 5 gập thân, 6 gối vượt mũi chân, 7 võng lưng, 8 gù lưng.
  - Số chuỗi mỗi bài khớp bài báo (132 squat, 127 lunge, 103 plank) khi bỏ nhãn 10.
  - Nhãn 10 (9 chuỗi squat) không được bài báo mô tả, nên bị loại khỏi mọi phân tích.
- **Chia train/test:** người tập `Vidit` có 88 chuỗi, khớp cột "Subject 4" mà bài báo dùng làm tập test.
- **Hạn chế ghi nhận:** tư thế đã được tác giả căn giữa và chuẩn hoá độ dài xương, nên chỉ dùng góc và tỉ lệ, không dùng khoảng cách
  tuyệt đối.

### Trinh sát Penn Action

- **Tải và giải nén:** bản tải đủ 3.235.203.923 byte, `gzip -t` báo nguyên vẹn, SHA-256 `e3e41bd9…97de`. Giải nén bằng `tarfile` của
  Python với bộ lọc `data`, bộ lọc này chặn đường dẫn tuyệt đối, `..` và liên kết ra ngoài. Thời gian giải nén 38 giây, được 3,6 GB.
- **Tên hành động:** file nhãn dùng `squat`, `pushup`, `pullup`, `situp`, khác tên trên trang chủ (`squats`, `push_ups`…). Nếu
  dùng tên theo trang chủ, adapter sẽ không ánh xạ được bài nào sang luật của app. Đã sửa spec trước khi giao cho agent.
- **Phát hiện quan trọng về trái/phải:**
  - Vẽ khung xương lên ảnh: ở video nhìn chính diện, khớp ghi `left` nằm bên trái ảnh, tức bên phải của người; ở video nhìn sau
    lưng, khớp `left` nằm bên phải ảnh, cũng là bên phải của người. Vậy nhãn bị đảo so với tài liệu.
  - Thống kê trên mọi video có đủ 4 khớp vai, hông: quy ước "đảo" đúng ở 398/461 video chính diện và 476/566 video sau lưng.
  - Xem kỹ 2 video ngoại lệ: một video nằm đẩy tạ (góc "chính diện" không rõ nghĩa khi người nằm); một video clean and jerk mà
    khung giữa theo quy ước số đông nhưng nhiều khung khác bị đảo, tức nhãn mâu thuẫn ngay trong video.
  - **Quyết định:** ánh xạ theo quy ước số đông; đánh giá thêm kiểu "chịu lật" theo khung; căn trái/phải nhãn train theo dự đoán của
    model gốc trước khi fine-tune.
  - **Ý nghĩa:** nếu không phát hiện, PCK của các khớp tay chân sẽ thấp sai lệch, sai số góc bị so trên nhầm chi, và fine-tune sẽ dạy
    model nhầm trái/phải.
- **Khung bao:** có dạng [x1, y1, x2, y2] (mép phải cách khớp xa nhất trung vị 8 px; nếu là [x, y, w, h] thì phải cách 185 px).
- **`dimensions`:** dạng [cao, rộng, số khung], đôi khi lệch 1 px so với ảnh thật (13/233 video lấy mẫu), nên dùng kích thước ảnh thật.

### Model card BlazePose GHUM 3D

- Đọc trực tiếp PDF model card (Google, 16/04/2021). Chỉ số là PDJ (= PCK@0,2 kèm điều kiện trạng thái thấy khớp nhãn) trên 1.400 ảnh
  điện thoại nội bộ: Lite 87,0%, Full 91,8%, Heavy 94,2%. Hai người gán nhãn độc lập chỉ khớp nhau 97,5%.
- Bản nháp plan trước đó ghi "95,5–96,3% trên Yoga/Dance/HIIT"; con số này **không có** trong model card hiện hành nên đã bỏ.
  E1 sẽ tính PDJ theo đúng định nghĩa này để đặt cạnh số của Google.

### Tra cứu tài liệu cho từng ngưỡng

- **Phạm vi:** 32 mục cần nguồn, gồm `rep`/`hold`, các mã lỗi và mã chưa đủ biên độ của 15 bài.
- **Nguồn đã kiểm:** tra PubMed qua E-utilities, lấy đúng PMID, DOI và đọc **tóm tắt** của 14 bài báo có bình duyệt (Schoenfeld 2010,
  2014; Myer 2014; Kushner 2015; Bloomquist 2013; Kubo 2019; Escamilla 2000; Lee 2018; Farrokhi 2008; Youdas 2010; Fenwick 2009;
  van den Tillaar 2019; Oliveira 2009; Evangelista 2025).
- **Cách ghi nhận định:** mỗi nhận định chỉ ghi đúng điều tóm tắt nói, vị trí ghi "Tóm tắt (PubMed)". Toàn văn phần lớn cần trả phí
  nên chưa được trích.
- **Trang ExRx:** 15 trang mà luật gốc trích đều trả lỗi 403 khi tải tự động. Không cố lách; các trang vẫn được giữ làm nguồn, kèm ghi
  chú "chưa đối chiếu, cần người đọc lại".
- **Kết quả:** 21/32 mục có ít nhất một nguồn bình duyệt; 11 mục chỉ có trang ExRx (mức bằng chứng C cho tới khi có dữ liệu).
  File: `sources/literature.json`.
- **Số liệu đáng chú ý:** Bloomquist 2013 định nghĩa squat sâu là gập gối 0–120° và squat nông 0–60°; Youdas 2010 đo biên độ khuỷu
  khi pull-up trung bình 93,4 ± 14,6°.
- **Sửa phát sinh:** bảng ROC trong spec M4 ghi `tilt:hip-shoulder:horizontal` cho `PLANK_HIP_PIKE`, trong khi luật đo đoạn
  vai→hông. Đã sửa thành `tilt:shoulder-hip:horizontal` để tra được hồi quy sai số đúng phép đo.

### Môi trường đánh giá trên máy tính

- Máy chạy đánh giá: CPU Intel i5-12400 (12 luồng), RAM 15 GB, không có GPU; Python 3.12.
- Thư viện: torch 2.4.0 bản CPU, ultralytics 8.2.0, numpy 1.26.4, opencv-python-headless 4.10.0.84.
- `mediapipe`: bản 0.10.14 ghim trong `requirements-ml.txt` **không cài được trên Python 3.12** (chỉ có từ 0.10.15). Chọn 0.10.30, bản
  gần nhất với runtime 0.10.26 của app Android. Docker của ai-services dùng Python 3.11 nên bản ghim vẫn chạy ở đó.
- **Chạy thử:** BlazePose Full (file `.task` đã ghim) trên một khung Penn Action mất khoảng 25 ms trên CPU.
- **Xác nhận độc lập phát hiện trái/phải:** ở khung chính diện 1660/000041, MediaPipe (theo quy ước giải phẫu) đặt vai trái của người ở
  bên phải ảnh (x = 251), còn nhãn `left_shoulder` của Penn ở bên trái ảnh (x ≈ 212). Một model khác hẳn cũng cho thấy nhãn Penn bị
  đảo, khớp với quyết định ở mục trinh sát Penn.

### Chuyển dữ liệu thật bằng công cụ của module `ai-pose-eval-data`

- Bot xong module lúc 11:25 (PR #111). Chạy `verify`: cả 4 file khớp SHA-256 trong manifest.
- **Lỗi lần chạy đầu:** `convert-penn` dừng vì 2/2.326 video (1154 pull-up, 1865 squat) có `bbox` ít hơn số khung đúng 1 dòng. Lúc trinh
  sát đã kiểm số dòng của toạ độ khớp và số ảnh, nhưng **chưa kiểm số dòng của `bbox`**. Đã sửa: dòng thiếu được dựng lại từ khớp như
  dòng hỏng, kèm test hồi quy; mảng thừa dòng vẫn báo lỗi.
- **Kết quả:**
  - Penn Action: train 1.258 video / 87.543 khung, test 1.068 video / 76.298 khung. Riêng 7 lớp tập luyện: 46.168 khung train,
    47.124 khung test (squat test 11.313 khung, trong đó 8.762 khung quay nghiêng).
  - COCO val2017: 2.390 người trên 1.488 ảnh đạt tiêu chí (≥ 96 × 96 px, ≥ 8/12 khớp).

### Viết spec cho agent flow

Bốn module đầu (`ai-pose-eval-data`, `ai-pose-keypoint-eval`, `ai-pose-finetune`, `ai-pose-standards-v3`) cùng các module tiếp theo (`ai-pose-rep-form-eval`, `fe-pose-engine-v3`, `fe-ai-trainer-ux-v3`) có spec trong `docs/features/` và đã được hợp nhất vào `main` (đến PR #123). Agent chỉ dùng dữ liệu tổng hợp trong test; toàn bộ quá trình chạy trên dữ liệu thật được ghi lại dưới đây.

### Chạy E1 (5 mô hình) và E4 (9 điều kiện nhiễu) trên CPU máy tính

- **Thư mục kết quả:** `results/20261211-e1-base/` (tạo lúc `07:43:20Z`), `results/20261211-e4-noise/` (`08:13:36Z`), `git_sha = 916a6bbd...`.
- **Kết quả E1:** trên Penn Action test `full_frame` (`11.987` khung, `547` video), `BlazePose Full` đạt `PCK_torso@0,2 = 0,8226` (`NME = 0,1560`, `p50 = 15,52 ms`), `Heavy` `0,8461` (`48,26 ms`), `Lite` `0,7966` (`10,94 ms`), `YOLOv8n-pose` `0,7915` (`NME = 0,3356`, `24,37 ms`), `YOLOv8s-pose` `0,8577` (`54,62 ms`). Trên COCO `gt_crop` (`2.390` người): `YOLOv8n-pose` `0,8419`, `BlazePose Full` `0,7096`.
- **Kết quả E4:** `low_light` làm tụt mạnh nhất cả hai mô hình (`BlazePose Full` `0,8128 → 0,3111`, `det 38,03%`; `YOLOv8n-pose` `0,7954 → 0,3161`, `NME 0,7483`). `jpeg_q10` ảnh hưởng mạnh gấp 3 lần lên `YOLOv8n-pose` (`−45,1 pp`) so với `BlazePose Full` (`−15,3 pp`). `downscale_0.5` chỉ giảm nhẹ `2,7–4,4 pp`.

### Chạy E3 (yaw-sim), E6 (calibrate), E7, E8/E11 và Parity trên VM 2 (không gian tách biệt `/home/AD/pose-v3-work/`)

- **Nguyên tắc vận hành:** chạy toàn bộ thí nghiệm trong thư mục cô lập `/home/AD/pose-v3-work/` trên VM 2 (`e2-standard-4`, Python `3.12.3`), tuyệt đối không chạm `/opt/smart-workout`, `/opt/agent-flow`, hay CSDL Staging.
- **E3 (`results/20261211-e3-yaw/`):** chạy trên `10.623` khung 3D nhãn `correct` của EC3D. Kết quả: không có yaw đạt `p95 ≤ 5°`; đạt `p95 ≤ 10°` tại `max_yaw = 15°` (tỉ lệ vai/thân trung vị `0,1080`, p95 `0,2911`), trong khi `SIDE_VIEW_MAX_RATIO = 0,55` chỉ bị vượt ở `yaw ≈ 75°`.
- **E6 (`results/20261211-e6-calibrate/`):** hiệu chỉnh 32 mục trên 15 bài bằng Penn train + EC3D train (`Hugues/Isinsu/Sena`) + sai số E2 của `blazepose-full`. Nâng mức bằng chứng từ 32 mục mức C lên `A: 6, B: 20, C: 6`. Ghi nhận dấu hiệu bất thường cần điều tra ở `PLANK_HIP_PIKE` (`89,22°`), `GOBLET_TORSO_LEAN` (`4,43°`), `PLANK_HIP_SAG` (`AUC = 0,28`) và `SQUAT_BACK_ROUNDING` (`AUC = 0,21`).
- **E7, E8/E11 & Parity (`results/20261211-e7-reps-ec3d/`, `20261211-e8-form-{py-v3,ts-v3,ts-legacy}/`, `20261211-e8-parity/`):** sinh `88` chuỗi C4 từ EC3D test (`Vidit`, `seed = 0`), chạy cả 3 engine (`py-v3`, `ts-v3`, `ts-legacy`).
  - E7: cả 3 engine giống nhau 100%, `walking-lunge` exact `87,50%`, `barbell-back-squat` `51,61%`, `plank` `0%` (do quy ước isometric).
  - E8/E11: `Lunges/partial_rom` `F1 = 0,9000` (`0,00` báo nhầm/phút); `Plank` báo `25/25` chuỗi (`40,45` lần/phút); `SQUAT` 0/4 và 0/7 recall (`ts-v3` `0,00` báo nhầm/phút, `py-v3` `3,23` lần/phút).
  - Parity `ts-v3 ↔ py-v3`: `rep_count_match_rate = 1,0000`, `start_offset_diff = 0,0 ms`, `jaccard_mean = 0,9659` (`85/88` khớp tuyệt đối).

### Fine-tune YOLOv8n-Pose trên GCP Vertex AI (E9) — Nhật ký đủ cả 3 job (gồm 2 job lỗi)

- **Job 1 — Lần chạy thử thất bại (`8893630423830102016`, `yolov8n-pose-penn-20261211`):**
  - Phần cứng: `n1-standard-4 + 1× T4` (`asia-southeast1`), `14:06:40Z → 14:26:16Z` (`19m36s`, `~0,22–0,23 USD`).
  - **Thành quả giữ lại:** đã chạy xong Stage căn trái/phải (`align-train`, `20,81 MiB`), xuất thành công `penn_fitness.zip` (`469,94 MiB`, `481/53` video, `20.914/2.302` ảnh, `lr_flipped = 810`, `skipped = 0`) và đẩy lên GCS `gs://smart-workout-ml-asia-southeast1-831135/datasets/penn_fitness.zip` cùng `dataset-manifest.json` (lưu hồ sơ tại `results/20261211-e9-finetune/`).
  - **Lỗi xảy ra:** dừng cuối Epoch 1 (`14:25:44Z`) với lỗi `AttributeError: module 'ray.train._internal.session' has no attribute '_get_session'` do image Vertex AI `pytorch-gpu.2-4.py310:latest` cài sẵn `ray` phiên bản mới không tương thích callback `raytune` của `ultralytics 8.2.0`.
  - **Khắc phục (đã có xác nhận trước khi sửa):** thêm `DISABLED_INTEGRATIONS` và `_disable_external_callbacks(ultralytics)` trong `ai-services/app/eval/finetune/train.py` cùng unit test `test_train_disables_supported_ultralytics_integration_callbacks` trong `ai-services/tests/test_finetune_train.py` (`11/11` pass; xác nhận trực tiếp trên `ultralytics 8.2.0` thật rằng `raytune.callbacks == {}`).
- **Job 2 — Huấn luyện thành công, lỗi ở bước ghi manifest cuối (`1713344505429622784`, `yolov8n-pose-penn-20261211-r2`):**
  - Phần cứng: nâng cấp lên `n1-standard-8 + 1× T4` (tốc độ `~2m54s/epoch`, nhanh hơn 1,63× so với Job 1), tái sử dụng `penn_fitness.zip`, đồng bộ checkpoint 5 phút/lần lên GCS; chạy `15:20:43Z → 17:20:47Z` (`2h00m04s`, `~1,88–1,98 USD`).
  - **Thành quả giữ lại:** hoàn thành 100% huấn luyện `35/50` epoch (`6.250 s`, early-stop `patience = 10`, đỉnh **Epoch 25**: `Pose mAP50 = 0,8393`, `Pose mAP50-95 = 0,5343`, `best_fitness = 1,32285`), lưu an toàn `best.pt` (`6,82 MB`, SHA-256 `14a52ba08c6d...`), `last.pt`, `results.csv` và 11 biểu đồ huấn luyện lên GCS.
  - **Lỗi xảy ra:** thoát mã 2 ở Stage 6C (`17:20:25Z`) do script vỏ `run_e9_vertex_r2.sh` gõ nhầm `--provider vertex_ai` thay vì `--provider vertex`. Toàn bộ trọng số huấn luyện không bị ảnh hưởng.
- **Job 3 — Đánh giá độc lập Stage 6 + Stage 7 thành công (`2032677866507862016`, `yolov8n-pose-penn-20261211-eval`):**
  - Phần cứng: `n1-standard-4 + 1× T4`, `21:31:15Z → 22:22:59Z` (`51m44s`, `~0,59–0,60 USD`), **`JOB_STATE_SUCCEEDED`**.
  - Sửa tham số thành `--provider vertex`, đồng bộ GCS ngay sau từng chặng. Toàn bộ 44 tệp Stage 6 (`results/20261211-e9-finetune-r2/`) và 19 tệp Stage 7 (`results/20261211-e9-noise/`) được sao lưu đồng bộ 3 lớp (local repo, GCS, VM 2).
  - **Kết quả chính:** Penn test `PCK_torso@0,2` `0,7915 → 0,9309` (`+13,94 pp`, `p = 0,0001`), `occlusion` `+19,93 pp`; nhưng COCO `gt_crop` tụt `−62,02 pp` (`0,8419 → 0,2217`, `det 45,90%`) và `low_light det` tụt `71,40% → 31,24%`.
  - **Tổng chi phí cả 3 job + GCS:** `3h11m24s` GPU T4, ước tính `~2,71–2,83 USD`.

---

## 12/12/2026

### Chẩn đoán nguyên nhân gốc bất thường trên EC3D (Plank `40,45` báo nhầm/phút & `89,22°`)

- **Việc:** viết script đo trực tiếp `Δz`, `Δxy`, `max_tiltH`, `min_sha`, `min_knee` trên toàn bộ `sequences.jsonl` của EC3D trên VM 2.
- **Phát hiện:** tác giả EC3D đã xoay cứng mọi khung 3D sao cho đoạn thân (`hip → shoulder`) dựng thẳng đứng theo trục `+z` (`Δz ≈ 0,195`, `Δxy ≈ 0,018`) cho cả 3 bài — kể cả Plank nằm ngang (`max_tiltH` trung vị `88,6°–89,1°`) và Squat đổ thân (`89,8°–90,0°`). Do đó mọi phép đo `segment_tilt` phụ thuộc trọng lực đều không hợp lệ trên EC3D, và lỗi không đến từ mã nguồn app/worker.

### Thí nghiệm đối chứng Cổng 1 (Ablation) và quyết định chốt Phương án A

- **Việc:** thử áp dụng có chọn lọc các đề xuất mức cao nhất từ E6 train (`barbell-back-squat` `162/84/120`, `walking-lunge` `flexed 91`, và `margin_deg = round(MAE_E2)` cho 7 check `joint_angle`), đồng bộ lên VM 2 và chạy lại toàn bộ E7/E8/E11/Parity trên đúng `88` chuỗi C4 EC3D test (`results/20261212-*-after/`) cùng 7 suite test pose Frontend.
- **Phát hiện đối chứng:**
  1. Squat E7 `exact` giảm từ `51,61% → 35,48%` (mất 5 rep do nâng `extended_deg` `160 → 162`).
  2. Lunge `partial_rom` E8 `F1` giảm từ `0,9000 → 0,7826` (`FP` tăng `1 → 4` do siết `flexed_deg` `100 → 91` từ chỉ 3 người train).
  3. 3 ca test Frontend fail: `FPRV-01` (kiểm `toEqual` cấu trúc v2 không có `margin_deg`) và 2 ca `PENG-06` (`margin_deg = 11` trên `min_deg = 40` đẩy ngưỡng kích hoạt xuống `29°`, kết hợp Median + EMA + debounce 150 ms làm lọc mất cả lỗi gù lưng `25°` kéo dài 400 ms).
  4. Mặt tích cực ghi nhận: Squat báo nhầm trên `py-v3` giảm `3,23 → 0,00` lần/phút, Parity Jaccard tăng `0,9659 → 0,9886`.
- **Quyết định (Phương án A — đã có xác nhận):** hoàn tác `shared/constants/pose-rules.json` về bản v2 ổn định (`e9b7aa62...`), cập nhật đầy đủ `shared/constants/pose-rules-provenance.json` (`A: 6, B: 20, C: 6`, `reviewed: 12`, `standards check` OK 15 bài), giữ nguyên trọn vẹn cả 6 thư mục ablation `20261212-*-after/` trên local + GCS + VM 2 để báo cáo trung thực. Kiểm thử lại toàn bộ 7/7 suite pose Frontend: **`267/267` PASS**.

### Chốt Cổng 2 (NO-GO Staging) và Cổng 3 (Bộ tài liệu 03–11 + PR)

- **Cổng 2 (v1):** chốt **KHÔNG triển khai `best.pt` v1 lên Staging** do vi phạm cổng chống quên COCO (`−62,02 pp`) và tụt detection dưới `low_light` (`31,24%`).
- **Cổng 3 (đợt 1):** hoàn thiện bộ tài liệu `03`–`11` và hợp nhất vào `main` qua PR #128 (`4425a62`, CI xanh).

### Fine-tune YOLOv8n-Pose v2 trên Vertex AI (`NVIDIA L4`) — Vượt 4/4 tiêu chí Go & Triển khai Staging

- **Mục tiêu:** xử lý dứt điểm 3 nguyên nhân gốc của v1 trong hạn mức ngân sách ≤ 40 USD.
- **Nâng cấp `train.py`:** bổ sung các cờ tuỳ chọn (`--optimizer`, `--lrf`, `--cos-lr`, `--hsv-v`, `--erasing`, `--close-mosaic`, `--workers`, `--weight-decay`, `--warmup-epochs`) giữ nguyên 100% tương thích ngược `PFTN-05`/`PFTN-06`; kiểm chứng `pytest tests/test_finetune_train.py` (`12/12` PASS), `ruff`, `mypy`.
- **Job 4 — Đóng gói dataset hỗn hợp `penn_coco_v2.zip` (`3958248182185459712`, `n1-standard-8` CPU-only, `15:09:31Z → 15:16:33Z`, `7m02s`, `~0,04 USD`):**
  - Hợp nhất `20.914` Penn train + `9.000` COCO `train2017` full (không crowd, đủ 17 khớp) + `2.000` COCO tight-crop + `8.000` bản sao nhiễu phòng gym ngẫu nhiên (tổng `39.914` train / `65.574` cá thể; val sạch gồm `2.302` Penn + `1.000` COCO full + `200` COCO tight-crop = `3.502` ảnh / `5.743` cá thể).
  - Xác nhận **`0` trùng lặp** với 1.068 video Penn `test` và 5.000 ảnh COCO `val2017`; lưu `penn_coco_v2.zip` (`2.406,71 MiB`, SHA-256 `a8082a6d...`) trực tiếp lên GCS.
- **Job 5 — Huấn luyện `v2-r1` + đánh giá trọn bộ Stage 6 & Stage 7 9/9 nhiễu (`2348703896609751040`, `g2-standard-8 + 1× NVIDIA L4`, `15:21:23Z → 20:16:46Z`, `4h55m23s`, `~5,66 USD`, `JOB_STATE_SUCCEEDED`):**
  - Huấn luyện `45/45` epoch (`13.690 s = 3,80h`, `4,37 USD`) với `AdamW (lr0=0,0005, lrf=0,01, cos_lr, freeze=0, batch=64, close_mosaic=10)`. Hội tụ mượt suốt 45 epoch, không overfit, đỉnh tại **Epoch 44** (`Box mAP50 = 0,8956`, `Pose mAP50 = 0,7012`, `Pose mAP50-95 = 0,4260`, `best.pt` `6,50 MiB`, SHA-256 `876786ff3539...`).
  - **Kết quả Stage 6 (`results/20261212-e9-v2-r1/`):** Penn `test` `PCK_torso@0,2 = 0,9351` (`+14,35 pp`, `p = 0,0001`), `NME_torso = 0,1402` (`−58,2%`), góc khuỷu `side` MAE `28,89° → 11,39°` (`−60,6%`, `R² 0,279 → 0,878`); COCO `val2017` giữ nguyên **`detection_rate = 0,9937`** (`0,00 pp` tụt) và `PCK_torso@0,2 = 0,7933` (`−4,86 pp`).
  - **Kết quả Stage 7 (`results/20261212-e9-v2-r1-noise/`):** thắng Base trên **9/9 điều kiện nhiễu E4** (`low_light: 0,3162 → 0,8552`, `det 98,32%`; `motion_blur: 0,5039 → 0,8767`; `jpeg_q10: 0,3446 → 0,8802`; `downscale_0.25: 0,6514 → 0,9124`; `occlusion: 0,6387 → 0,8386`; `combined_gym: 0,1829 → 0,5092`, tất cả `p = 0,0001`).
- **Chốt Cổng 2 (GO) & Triển khai Staging (`20:19Z`):**
  - Đặt `best.pt` (`876786ff3539`) vào `/var/lib/docker/volumes/smart-workout_ai_models/_data/pose/best.pt`, khởi động lại riêng `smart-workout-video-worker-1`.
  - Xác nhận log `loading pose model weights: best.pt` → `video worker: started`; smoke test trong container xác nhận `MODEL_VERSION = 8.2.0+876786ff3539`, `p50 CPU = 286,2 ms`, `sw12_mean_conf = 0,907`.
  - Đồng bộ trọn bộ kết quả nhẹ + 2 biểu đồ đối chứng mới qua 3 lớp (local repo, GCS, VM 2) và mở PR hợp nhất vào `main`. Tổng chi phí toàn đợt v2 chỉ **`~5,70 USD`** (lũy kế v1 + v2: `~8,43–8,55 USD`).



# Đánh giá độ chính xác và dựng bộ tiêu chuẩn cho module "Chỉnh tư thế"

> Người đọc: hội đồng chấm đồ án và nhóm phát triển.
> Trạng thái: **hoàn tất giai đoạn đánh giá dữ liệu công khai và huấn luyện (11–12/12/2026)**. Các hạng mục đo thực tế trên điện thoại vật lý (E10 FPS thiết bị thật và E11 kiểm thử người dùng thực trên bản APK 0.3.0) được ghi rõ **"chưa có số liệu"**; không có con số nào bị ước đoán hay điền trước khi đo.

## 1. Mục đích

Module chỉnh tư thế của Smart Workout gồm hai luồng xử lý:

1. **Camera AI thời gian thực trên điện thoại:** chạy MediaPipe Pose Landmarker (`pose_landmarker_full.task`, phiên bản ghim `float16/1`) bằng engine TypeScript trên thiết bị.
2. **Worker phân tích video phía máy chủ (`ai-services`):** chạy Ultralytics YOLOv8-Pose (`MODELS_DIR/pose/best.pt`, trọng số fine-tune v2 SHA-256 `876786ff3539`, đã triển khai trên Staging) bằng engine Python.

Bộ tài liệu này trả lời bằng thí nghiệm có thể tái lập ba câu hỏi trọng tâm:

1. Độ chính xác của mô hình xác định điểm khớp đã được đánh giá chưa, và bằng cách nào?
2. Bộ tiêu chuẩn (ngưỡng góc và vùng dung sai) cho từng bài tập được dựng như thế nào?
3. Với mỗi bài tập, làm sao biết ngưỡng góc là đúng, và góc mà ứng dụng đo được có tin được không?

Mọi thí nghiệm chỉ dùng **dữ liệu công khai** có nhãn ([01-data-sources.md](01-data-sources.md)). Ngưỡng và trọng số chỉ được hiệu chỉnh/huấn luyện trên tập `train` và báo cáo độc lập trên tập `test` ([02-methodology.md](02-methodology.md)).

## 2. Bản đồ câu hỏi → thí nghiệm → tài liệu

| Câu hỏi | Thí nghiệm | Tài liệu | Trạng thái |
|---|---|---|---|
| Mô hình xác định khớp chính xác đến đâu? | E1: PCK, PDJ, NME, tỉ lệ phát hiện của BlazePose Lite/Full/Heavy và YOLOv8n/s-pose trên Penn Action test và COCO val2017 | [03-keypoint-accuracy.md](03-keypoint-accuracy.md) | **Hoàn tất** (`20261211-e1-base`) |
| Ứng dụng chịu được điều kiện xấu không? | E4: độ chính xác khớp dưới 9 điều kiện nhiễu phòng tập (thiếu sáng, mờ chuyển động, rung, che khuất, nén JPEG, hạ phân giải, tổ hợp) | [03-keypoint-accuracy.md](03-keypoint-accuracy.md) | **Hoàn tất** (`20261211-e4-noise`) |
| Góc đo được có tin được không? | E2: sai số góc theo đúng 4 phép đo của luật (MAE, RMSE, bias, Bland–Altman LoA, hồi quy tuyến tính) | [04-angle-validity.md](04-angle-validity.md) | **Hoàn tất** (`20261211-e1-base`) |
| Vì sao phải quay nghiêng, lệch bao nhiêu thì còn đúng? | E3: mô phỏng xoay camera (yaw 0–90°, pitch 0/15/30°) trên 10.623 khung xương 3D của EC3D | [04-angle-validity.md](04-angle-validity.md) | **Hoàn tất** (`20261211-e3-yaw`) |
| Bộ tiêu chuẩn được dựng thế nào? | E6: phương pháp 3 lớp (tài liệu → sai số đo E2 → ROM Penn train & ROC EC3D train), kiểm chứng nguồn gốc C6 | [05-exercise-standards.md](05-exercise-standards.md) | **Hoàn tất** (`20261211-e6-calibrate`, `20261212-e6-calibrate-after`) |
| Luật đếm rep và bắt lỗi đúng đến đâu? | E7, E8 & Parity: chạy đúng engine app (TS) và worker (Py) trên 88 chuỗi EC3D test (`Vidit`), so trước–sau Cổng 1 | [06-rep-form-evaluation.md](06-rep-form-evaluation.md) | **Hoàn tất** (`20261211-e7/e8/parity`, `20261212-*-after`) |
| Có cải tiến mô hình không? | E9: fine-tune YOLOv8n-Pose trên Vertex AI — vòng 1 (T4, No-Go) & vòng 2 hỗn hợp Penn + COCO + nhiễu gym (L4, **GO — đã triển khai Staging**) | [07-finetune-yolov8-pose.md](07-finetune-yolov8-pose.md) | **Hoàn tất — GO (v2)** (`20261212-e9-v2-r1`, `20261212-e9-v2-r1-noise`) |
| Nhanh hơn bao nhiêu? | E10: độ trễ suy luận trên CPU máy tính, CPU VM 2 và GPU T4; FPS thực tế trên điện thoại Android/iOS | [08-performance.md](08-performance.md) | **Xong CPU/GPU**; điện thoại thật: *chưa có số liệu* |
| Trải nghiệm tốt hơn thế nào? | E11: báo nhầm mỗi phút trên chuỗi làm đúng (trước/sau Cổng 1), cải tiến UX v3 (PR #123), đánh giá heuristic trên máy thật | [09-ux-evaluation.md](09-ux-evaluation.md) | **Xong replay E11**; kiểm thử người dùng: *chưa có số liệu* |

Các tài liệu bổ trợ:

- Nền tảng dữ liệu & phương pháp: [01-data-sources.md](01-data-sources.md), [02-methodology.md](02-methodology.md).
- Nhật ký đầy đủ mọi lần chạy (gồm cả 2 job cloud lỗi, xử lý sự cố và chi phí): [10-experiment-log.md](10-experiment-log.md).
- Bộ câu hỏi bảo vệ dự kiến và dẫn chứng số liệu: [11-defense-qa.md](11-defense-qa.md).

## 3. Tóm tắt kết quả chính và quyết định tại các cổng rà soát

1. **Độ chính xác khớp (E1, E4):** Trên Penn Action test (`11.987` khung, `547` video), `BlazePose Full` (app) đạt `PCK_torso@0,2 = 0,8226` (CI95 `[0,7938; 0,8447]`, `NME = 0,1560`), nhỉnh hơn `YOLOv8n-pose` gốc (`0,7915`, `NME = 0,3356`) nhưng thua `YOLOv8s-pose` (`0,8577`). Trong điều kiện phòng tập xấu (E4), **thiếu sáng (`low_light`)** là điểm yếu lớn nhất của cả hai họ mô hình (`PCK_torso@0,2` tụt xuống `0,3111` ở BlazePose Full và `0,3161` ở YOLOv8n-pose).
2. **Độ tin cậy góc & góc đặt camera (E2, E3):** Ở góc quay nghiêng (`side`), `BlazePose Full` đo tốt nhất góc thân `shoulder-hip-ankle` (`MAE = 6,27°`), tiếp theo là góc hông `shoulder-hip-knee` (`10,98°`), góc gối `hip-knee-ankle` (`13,24°`), và khó nhất là góc khuỷu `shoulder-elbow-wrist` (`16,36°`). Mô phỏng 3D trên `10.623` khung EC3D (E3) chỉ ra để sai số chiếu 2D ở phân vị p95 không vượt `10°`, góc lệch ngang `yaw` không được quá **15°** (tỉ lệ vai/thân trung vị `0,1080`, p95 `0,2911`), trong khi ngưỡng kiểm khung hiện tại `SIDE_VIEW_MAX_RATIO = 0,55` chỉ chặn khi lệch tới `~75°`.
3. **Cổng 1 — Hiệu chỉnh ngưỡng & nguồn gốc (E6, E7, E8):** Đã nâng cấp toàn bộ `shared/constants/pose-rules-provenance.json` từ 32 mục mức C lên **`A: 6, B: 20, C: 6`** (12 mục đã qua rà soát `reviewed`, đạt `standards check` OK 15 bài). Qua thí nghiệm đối chứng (ablation `20261212-*-after`) trên 88 chuỗi EC3D test (`Vidit`), việc áp dụng đồng loạt đề xuất E6 (`extended_deg = 162` ở Squat, `flexed_deg = 91` ở Lunge) và `margin_deg = 1,0 × MAE` (`11°` trên `SQUAT_BACK_ROUNDING`) làm giảm độ khớp đếm rep Squat (`51,61% → 35,48%`), giảm F1 bắt lỗi nông Lunge (`0,9000 → 0,7826`) và làm mất lỗi gù lưng `25°` trong ca test tổng hợp `PENG-06` do tương tác với lọc Median + EMA + debounce 150 ms. Do đó, nhóm **giữ nguyên các ngưỡng v2 ổn định trong `shared/constants/pose-rules.json`** (quyết định **No-Go** có đối chứng), đồng thời ghi nhận đầy đủ cả hai bộ kết quả để cải tiến ở chu kỳ sau.
4. **Phát hiện phương pháp luận về EC3D:** Kiểm tra trực tiếp toạ độ 3D của `data_3D.pickle` xác nhận tác giả EC3D đã xoay chuẩn hoá thân (`hip → shoulder`) hướng thẳng đứng dọc trục `+z` cho cả 3 bài (kể cả Plank nằm ngang, khiến góc nghiêng thân so với phương ngang luôn ~89°). Điều này giải thích hiện tượng `PLANK_HIP_PIKE` kích hoạt 25/25 chuỗi trên EC3D mà không phải do lỗi mã nguồn của app hay worker.
5. **Cổng 2 — Fine-tune YOLOv8n-Pose trên Vertex AI (E9 v1 → v2, GO Staging):**
   - **Vòng 1 (v1 — No-Go):** huấn luyện đơn miền trên 100% Penn Action tăng `PCK_torso@0,2` lên `0,9309` (`+13,94 pp`) nhưng gặp quên thảm hoạ trên COCO (`−62,02 pp`, `det 45,90%`) và tụt `low_light det` (`31,24%`) do thiếu dữ liệu replay COCO và `optimizer=auto` ghi đè `lr0` lên `0,0096`. Nhóm từ chối triển khai v1.
   - **Vòng 2 (v2 — GO, đã triển khai Staging):** trộn `penn_coco_v2.zip` (`39.914` ảnh train gồm Penn + ~33% COCO `train2017` full/tight-crop đủ 17 khớp + 8.000 bản sao nhiễu phòng gym ngẫu nhiên, 0% rò rỉ với Penn `test` & COCO `val2017`), nâng cấp `train.py` ép tường minh `AdamW (lr0=0,0005, cos_lr, freeze=0)` trên NVIDIA L4 (`2348703896609751040`, chi phí v2 ~`5,70 USD`). Kết quả vượt toàn bộ **4/4 tiêu chí Go**: Penn `test` `PCK_torso@0,2 = 0,9351` (`+14,35 pp`, `p = 0,0001`), `NME_torso = 0,1402` (`−58,2%`), góc khuỷu `side` MAE `28,89° → 11,39°` (`−60,6%`); COCO `val2017` giữ nguyên **`detection_rate = 0,9937`** (`0,00 pp` tụt) và `PCK_torso@0,2 = 0,7933` (`−4,86 pp`, phục hồi `+57,16 pp` so với v1); **thắng Base trên 9/9 điều kiện nhiễu E4** (`low_light: 0,3162 → 0,8552`, `motion_blur: 0,5039 → 0,8767`, `jpeg_q10: 0,3446 → 0,8802`, `combined_gym: 0,1829 → 0,5092`, `p = 0,0001`); và không tăng độ trễ. Trọng số `best.pt` (`876786ff3539`) đã được triển khai và kiểm thử khói thành công trên `smart-workout-video-worker-1` (Staging). Tổng chi phí toàn đợt E9 (v1 + v2): **~8,43–8,55 USD** (~215.000 VND).

## 4. Cách tái lập

Công cụ nằm trong `ai-services/app/eval/` (các module `ai-pose-eval-data`, `ai-pose-keypoint-eval`, `ai-pose-finetune`, `ai-pose-standards-v3`, `ai-pose-rep-form-eval`; spec ở `docs/features/`). Quy trình chung:

1. Đặt biến `AI_EVAL_PUBLIC_DATA_DIR` trỏ tới thư mục **ngoài repo**; tải dữ liệu theo URL trong `datasets/public/manifest.json` vào `raw/<dataset>/`.
2. Từ `ai-services/` (đã kích hoạt môi trường Python), kiểm mã băm và chuyển dữ liệu: `python -m app.eval.pose_data verify`, `extract`, `convert-penn`, `convert-coco`, và `python -m app.eval.standards convert-ec3d`.
3. Chạy đánh giá khớp (E1, E2, E4): `python -m app.eval.pose_accuracy predict …`, `score …`.
4. Chạy tiêu chuẩn & mô phỏng (E3, E6): `python -m app.eval.standards yaw-sim …`, `calibrate …`, `check`, `cards …`.
5. Chạy đánh giá rep/form & parity (E7, E8, E11): `python -m app.eval.rep_form synth-ec3d …`, `run-py …`, `npx jest --config jest.replay.config.js` (từ `frontend/`), rồi `score-reps`, `score-form`, `parity`.
6. Mỗi lần chạy ghi `results/<run-id>/run-manifest.json` gồm git SHA, mã băm dữ liệu và trọng số, phiên bản thư viện, seed, phần cứng.

Dữ liệu thô, tệp dự đoán `.jsonl` dung lượng lớn và trọng số `.pt` **không** được commit vào Git (chỉ lưu trữ trên GCS `gs://smart-workout-ml-asia-southeast1-831135/` và máy chủ thí nghiệm). Chỉ commit kết quả tổng hợp nhẹ (CSV, JSON, Markdown, PNG) trong `docs/research/pose-accuracy/results/`.

## 5. Nguyên tắc

- **Đánh giá đúng thứ đang chạy:** file model của app được ghim theo phiên bản `float16/1` và kiểm SHA-256 trong CI (`frontend/assets/models/README.md`); worker được đánh giá qua đúng estimator và tham số suy luận của nó.
- **Không tự chấm điểm:** hiệu chỉnh/huấn luyện trên `train`, báo cáo trên `test`; khoảng tin cậy 95% bootstrap theo cụm (video, ảnh hoặc người tập) với `1.000` lần lấy mẫu và `seed = 0`.
- **Trung thực với kết quả âm:** cả hai kết quả bất lợi (ablation Cổng 1 trên `Vidit` và catastrophic forgetting COCO ở Cổng 2) đều được công bố nguyên vẹn làm cơ sở cho quyết định No-Go thay vì chỉnh sửa để làm đẹp số liệu.
- Nội dung do AI hỗ trợ soạn được nhóm rà soát kỹ trước khi nộp.

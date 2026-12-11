# Đánh giá độ chính xác và dựng bộ tiêu chuẩn cho module "Chỉnh tư thế"

> Người đọc: hội đồng chấm đồ án và nhóm phát triển.
> Trạng thái: **đang thực hiện** (bắt đầu 11/12/2026). Mục nào chưa có số liệu ghi rõ "chưa có số liệu"; không có con số nào được
> điền trước khi chạy thí nghiệm.

## 1. Mục đích

Module chỉnh tư thế gồm hai luồng: camera AI realtime trên điện thoại (MediaPipe Pose Landmarker) và worker phân tích video
(YOLOv8-Pose). Bộ tài liệu này trả lời bằng thí nghiệm có thể chạy lại ba câu hỏi:

1. Độ chính xác của mô hình xác định điểm khớp đã được đánh giá chưa, và bằng cách nào?
2. Bộ tiêu chuẩn (ngưỡng góc) cho từng bài tập được dựng như thế nào?
3. Với mỗi bài tập, làm sao biết ngưỡng góc là đúng, và góc mà ứng dụng đo được có tin được không?

Mọi thí nghiệm chỉ dùng **dữ liệu công khai** có nhãn (mục 01). Ngưỡng được hiệu chỉnh trên tập train và báo cáo trên tập test.

## 2. Bản đồ câu hỏi → thí nghiệm → tài liệu

| Câu hỏi | Thí nghiệm | Tài liệu | Trạng thái |
|---|---|---|---|
| Mô hình xác định khớp chính xác đến đâu? | E1: PCK, NME, tỉ lệ phát hiện của BlazePose Lite/Full/Heavy và YOLOv8n/s-pose trên Penn Action test và COCO val2017 | [03-keypoint-accuracy.md](03-keypoint-accuracy.md) | chưa có số liệu |
| Góc đo được có tin được không? | E2: sai số góc theo đúng các phép đo mà luật dùng (MAE, RMSE, Bland–Altman) | [04-angle-validity.md](04-angle-validity.md) | chưa có số liệu |
| Vì sao phải quay nghiêng, lệch bao nhiêu thì còn đúng? | E3: mô phỏng xoay camera trên khung xương 3D của EC3D | [04-angle-validity.md](04-angle-validity.md) | chưa có số liệu |
| Ứng dụng chịu được điều kiện xấu không? | E4: độ chính xác khớp dưới thiếu sáng, mờ, rung, che khuất, nén, độ phân giải thấp | [03-keypoint-accuracy.md](03-keypoint-accuracy.md) | chưa có số liệu |
| Bộ tiêu chuẩn được dựng thế nào? | E6: tài liệu sinh cơ học → sai số đo → dữ liệu có nhãn (ROM trên Penn Action train, ROC trên EC3D train) | [05-exercise-standards.md](05-exercise-standards.md) | chưa có số liệu |
| Luật đếm rep và bắt lỗi đúng đến đâu? | E7, E8: chạy đúng engine của app (replay) và của worker trên EC3D test | [06-rep-form-evaluation.md](06-rep-form-evaluation.md) | chưa có số liệu |
| Có cải tiến mô hình không? | E9: fine-tune YOLOv8-Pose trên Penn Action train, so trước/sau trên Penn Action test, kiểm tra quên trên COCO | [07-finetune-yolov8-pose.md](07-finetune-yolov8-pose.md) | chưa có số liệu |
| Nhanh hơn bao nhiêu? | E10: FPS, độ trễ suy luận trên máy tính và trên điện thoại (trước/sau, cùng bản build) | [08-performance.md](08-performance.md) | chưa có số liệu |
| Trải nghiệm tốt hơn thế nào? | E11: đánh giá heuristic trước/sau, số lần báo nhầm mỗi phút trên chuỗi làm đúng | [09-ux-evaluation.md](09-ux-evaluation.md) | chưa có số liệu |

Hai tài liệu nền: [01-data-sources.md](01-data-sources.md) (nguồn dữ liệu, giấy phép, mã băm) và
[02-methodology.md](02-methodology.md) (định nghĩa chỉ số, cách chia dữ liệu, các mối đe doạ tính hợp lệ).
Nhật ký mọi lần chạy, kể cả lần thất bại: [10-experiment-log.md](10-experiment-log.md).
Câu hỏi bảo vệ dự kiến và câu trả lời trỏ tới số liệu: `11-defense-qa.md` (viết sau khi có kết quả).

## 3. Cách tái lập

Công cụ nằm trong `ai-services/app/eval/` (các module `ai-pose-eval-data`, `ai-pose-keypoint-eval`, `ai-pose-finetune`,
`ai-pose-standards-v3`, `ai-pose-rep-form-eval`; spec ở `docs/features/`). Quy trình chung:

1. Đặt biến `AI_EVAL_PUBLIC_DATA_DIR` trỏ tới một thư mục **ngoài repo**; tải dữ liệu theo URL trong
   `datasets/public/manifest.json` vào `raw/<dataset>/`.
2. Từ `ai-services/`, kiểm mã băm và chuyển dữ liệu: `python -m app.eval.pose_data verify`, `extract`, `convert-penn`, `convert-coco`.
3. Chạy dự đoán và chấm điểm: `python -m app.eval.pose_accuracy predict …`, `score …`.
4. Mỗi lần chạy ghi `results/<run-id>/run-manifest.json` gồm git SHA, mã băm dữ liệu và trọng số, phiên bản thư viện, seed, phần cứng.

Dữ liệu thô và trọng số **không** được commit (dung lượng và điều khoản phân phối lại). Chỉ commit kết quả tổng hợp
(CSV, JSON, Markdown, hình) trong `results/`.

## 4. Nguyên tắc

- **Đánh giá đúng thứ đang chạy:** file model của app được ghim theo phiên bản và kiểm SHA-256 trong CI
  (`frontend/assets/models/README.md`); worker được đánh giá qua đúng estimator và tham số suy luận của nó.
- **Không tự chấm điểm:** hiệu chỉnh trên train, báo cáo trên test; khoảng tin cậy 95% bootstrap theo video (khung liền nhau tương quan
  nên không lấy mẫu theo khung).
- **Nói rõ giới hạn:** dữ liệu công khai khác điều kiện quay bằng điện thoại trong phòng tập; mức bằng chứng của từng ngưỡng được ghi
  A/B/C, không "đánh bóng" ngưỡng chỉ dựa trên tài liệu.
- Nội dung do AI hỗ trợ soạn được nhóm rà soát trước khi nộp.

# 02. Phương pháp đánh giá

> Người đọc: hội đồng chấm đồ án và nhóm. Tài liệu này định nghĩa chính xác mọi chỉ số và cách chia dữ liệu trước khi có kết quả,
> để kết quả không thể được "chọn sau".

## 1. Câu hỏi nghiên cứu

| Mã | Câu hỏi | Thí nghiệm |
|---|---|---|
| RQ1 | Mô hình xác định khớp của app (BlazePose) và của worker (YOLOv8-Pose) chính xác đến đâu trên dữ liệu tập luyện công khai? | E1, E4 |
| RQ2 | Các góc mà luật dùng, tính từ khớp dự đoán, sai lệch bao nhiêu so với góc tính từ khớp gán nhãn? | E2 |
| RQ3 | Camera lệch khỏi góc nghiêng bao nhiêu thì góc 2D còn đáng tin? | E3 |
| RQ4 | Ngưỡng của từng bài tập có căn cứ gì: tài liệu, sai số đo, dữ liệu có nhãn? | E6 |
| RQ5 | Luật đếm rep và bắt lỗi chạy trên đúng engine của app và worker cho kết quả đúng đến đâu? | E7, E8 |
| RQ6 | Fine-tune YOLOv8-Pose có cải thiện độ chính xác khớp cho worker không? | E9 |
| RQ7 | App nhanh hơn và dùng dễ hơn bao nhiêu sau cải tiến? | E10, E11 |

## 2. Bộ khớp chung và ánh xạ

Các bộ dữ liệu và mô hình dùng bố cục khớp khác nhau. Mọi chỉ số được tính trên **12 khớp mà luật của app dùng** (gọi là SW12):
vai, khuỷu, cổ tay, hông, gối, cổ chân, mỗi khớp hai bên.

| SW12 | Penn Action (13, đánh số từ 1) | COCO (17, từ 0) | BlazePose (33, từ 0) | OpenPose BODY_25 (EC3D, từ 0) |
|---|---|---|---|---|
| left_shoulder | 2 | 5 | 11 | 5 |
| right_shoulder | 3 | 6 | 12 | 2 |
| left_elbow | 4 | 7 | 13 | 6 |
| right_elbow | 5 | 8 | 14 | 3 |
| left_wrist | 6 | 9 | 15 | 7 |
| right_wrist | 7 | 10 | 16 | 4 |
| left_hip | 8 | 11 | 23 | 12 |
| right_hip | 9 | 12 | 24 | 9 |
| left_knee | 10 | 13 | 25 | 13 |
| right_knee | 11 | 14 | 26 | 10 |
| left_ankle | 12 | 15 | 27 | 14 |
| right_ankle | 13 | 16 | 28 | 11 |

Đầu (Penn), mặt (COCO, BlazePose) và bàn chân (BlazePose, BODY_25) không được chấm vì luật không dùng.

## 3. Chia dữ liệu

| Dữ liệu | Dùng để | Chia |
|---|---|---|
| Penn Action | E1, E2, E4 (báo cáo), E6 ROM (hiệu chỉnh), E9 (huấn luyện/kiểm tra) | Theo cờ train/test chính thức của bộ dữ liệu. Hiệu chỉnh và huấn luyện chỉ dùng **train**; báo cáo trên **test**. Tập val để huấn luyện tách từ train **theo video** |
| COCO val2017 | E1 (mốc so sánh chung), E9 (kiểm tra mô hình có "quên" sau fine-tune không) | Toàn bộ người đủ lớn (≥ 96 × 96 px) và đủ khớp (≥ 8/12) |
| EC3D | E3 (mô phỏng), E6 ROC (hiệu chỉnh), E8 (báo cáo) | 3 người tập đầu cho hiệu chỉnh, người thứ 4 cho kiểm tra, đúng cách chia của bài báo gốc |

## 4. Chỉ số

### 4.1. Độ chính xác khớp (E1, E4, E9)

- **PCK@α (Percentage of Correct Keypoints):** một khớp đúng khi `‖dự đoán − nhãn‖ ≤ α × chuẩn`, α ∈ {0,05; 0,1; 0,2}.
  Chỉ chấm khớp được gán nhãn là thấy rõ. Báo theo hai cách chuẩn hoá:
  - **theo thân**: chuẩn là đường chéo vai–hông dài hơn trong hai đường chéo, theo quy ước "torso" của các bộ FLIC/LSP;
  - **theo khung bao (bbox)**: chuẩn là `max(rộng, cao)` của khung bao người, quy ước thường dùng với Penn Action.
- Khung model không phát hiện người: mọi khớp được chấm tính là **sai**. Có báo thêm "PCK khi đã phát hiện" để tách hai loại lỗi.
- **PDJ theo model card BlazePose GHUM 3D:** khớp đúng khi trạng thái thấy dự đoán (điểm tin cậy ≥ 0,5) khớp nhãn **và** sai số
  không quá 20% kích thước thân. Chỉ số này chép đúng định nghĩa Google dùng, để đặt kết quả cạnh số Google công bố
  (Full 91,8% trên 1.400 ảnh nội bộ). Vì dữ liệu khác nhau, hai con số chỉ so được về độ lớn.
- **NME:** trung bình `‖dự đoán − nhãn‖ / chuẩn` trên các khớp đã phát hiện.
- **Tỉ lệ phát hiện:** số khung phát hiện được người / số khung.

### 4.2. Sai số góc (E2)

- Các phép đo lấy thẳng từ `shared/constants/pose-rules.json`: góc khớp 3 điểm (vd hông–gối–cổ chân), độ nghiêng đoạn thân so với
  phương đứng hoặc ngang, độ lệch ngang chuẩn hoá theo chiều dài thân. Công thức tính dùng chung code với worker
  (`ai-services/app/video_worker/geometry.py`), không viết lại.
- Góc nhãn được đo **cùng bên** (trái/phải) với bên mà model chọn, đúng như app chọn bên khi chạy.
- Với mỗi phép đo: MAE, RMSE, độ chệch (bias = trung bình dự đoán − nhãn), độ lệch chuẩn, **giới hạn đồng thuận Bland–Altman 95%**
  (bias ± 1,96 × độ lệch chuẩn), độ phủ (tỉ lệ khung đo được cả hai), và hồi quy tuyến tính `đo = a × thật + b`.
- Hồi quy này dùng để đổi một ngưỡng tính bằng "độ thật" (theo tài liệu) sang "độ mà model đo được" (mục 4.4).

### 4.3. Mô phỏng góc camera (E3)

Khung xương 3D của EC3D được xoay quanh trục đứng (yaw 0° là quay nghiêng thuần, 90° là chính diện) và nghiêng xuống (pitch), chiếu
thành 2D, rồi so góc 2D với góc 3D thật. Cùng lúc tính tỉ lệ "khoảng cách hai vai / chiều dài thân" đúng như app dùng để từ chối góc
quay sai (`SIDE_VIEW_MAX_RATIO`). Kết quả: yaw lớn nhất mà sai số góc còn trong giới hạn, và tỉ lệ khung hình tương ứng.

### 4.4. Hiệu chỉnh ngưỡng (E6): ba lớp

1. **Tài liệu sinh cơ học:** định nghĩa kỹ thuật đúng, góc nhìn, pha của động tác; mỗi ý ghi nguồn, vị trí trong nguồn, ngày truy cập.
2. **Sai số đo:** MAE của phép đo ở E2 thành biên dung sai `margin_deg`. Có biên thì một vi phạm chỉ được báo khi vượt ngưỡng quá biên,
   và chỉ hết khi quay về trong ngưỡng gốc. Cách này giảm báo nhầm quanh ngưỡng do nhiễu đo.
3. **Dữ liệu có nhãn:**
   - **ROM:** phân bố biên độ chuyển động trên Penn Action train, cho ngưỡng đếm rep;
   - **ROC:** trên các lỗi có nhãn của EC3D train, cho ngưỡng bắt lỗi. Báo AUC (thống kê Mann–Whitney) kèm khoảng tin cậy, ngưỡng
     theo chỉ số Youden (TPR − FPR lớn nhất) và theo F1 lớn nhất.

Ngưỡng đề xuất được đổi sang độ model đo được bằng hồi quy ở 4.2. Mỗi ngưỡng nhận **mức bằng chứng**:
- **A**: tài liệu và ROC trên dữ liệu có nhãn;
- **B**: tài liệu và (sai số đo hoặc ROM);
- **C**: chỉ có tài liệu.

Mức này được tính tự động từ các trường có thật trong file nguồn gốc ngưỡng, không gán tay.

### 4.5. Đếm rep và bắt lỗi (E7, E8)

- **Đếm rep:** MAE, MAE chuẩn hoá theo số rep thật, tỉ lệ sai lệch không quá 1 rep (OBO), tỉ lệ đúng tuyệt đối.
- **Bắt lỗi:** precision, recall, F1 theo từng mã lỗi; ma trận nhầm lẫn; số lần báo nhầm mỗi phút trên các chuỗi làm đúng.
  Lỗi có nhãn mà luật không có phép đo tương ứng được ghi là "chưa bao phủ", không tính vào điểm.
- Chạy trên **đúng code** đang chạy: engine TypeScript của app (phát lại chuỗi landmark qua `pose-session`) và engine Python của worker.

### 4.6. Khoảng tin cậy và so sánh

- Khoảng tin cậy 95% bằng **bootstrap theo cụm**: cụm là video (Penn Action), người tập (EC3D), hoặc ảnh (COCO); 1.000 lần lấy mẫu,
  seed cố định.
- So sánh hai mô hình trên cùng mẫu (vd trước/sau fine-tune): hiệu trung bình theo video kèm khoảng tin cậy bootstrap, và p-value của
  kiểm định đổi dấu (sign-flip) hai phía. Kiểm định đếm chính xác khi có ≤ 16 video.

## 5. Các mối đe doạ tính hợp lệ

| Mối đe doạ | Ảnh hưởng | Cách giảm hoặc cách báo |
|---|---|---|
| Dữ liệu công khai khác điều kiện thật (camera điện thoại, phòng tập, góc đặt máy) | Số đo có thể lạc quan hơn thực tế | E4 thêm nhiễu và giảm độ phân giải; ghi rõ là giới hạn; đề xuất thu dữ liệu thật có đồng ý ở hướng phát triển |
| Runtime khác nhau: app Android chạy `tasks-vision` 0.10.26, đánh giá trên máy tính dùng `mediapipe` 0.10.30 (Python 3.12; bản 0.10.14 ghim trong `requirements-ml.txt` chỉ có cho Python ≤ 3.11) | Kết quả có thể lệch nhẹ dù cùng file model | Dùng đúng file `.task` app đóng gói (SHA-256 ghim); đo tốc độ trên điện thoại thật bằng màn hiển thị số đo |
| File nhãn Penn Action không ghi fps | Thời gian (ms) của chuỗi Penn là ước lượng | Giả định 30 fps, ghi vào hồ sơ mỗi lần chạy; thời gian không ảnh hưởng chỉ số khớp |
| Nhãn khớp bị che của Penn Action là ước lượng của người gán | PCK có thể bị lệch nếu chấm cả khớp bị che | Mặc định chỉ chấm khớp thấy rõ |
| EC3D: tư thế 3D đã được tác giả chuẩn hoá độ dài xương; cách đánh số nhãn là suy luận từ bài báo | Góc vẫn đúng nhưng đơn vị khoảng cách không có nghĩa; nhãn có thể bị hiểu sai | Chỉ dùng góc và tỉ lệ; ghi rõ cách suy luận nhãn ở 01; loại nhãn không có trong bài báo |
| EC3D chỉ có 4 người tập | Khoảng tin cậy rộng, ngưỡng có thể chưa tổng quát | Báo khoảng tin cậy theo người tập; ngưỡng chỉ được nâng lên mức A khi có ROC |
| Fine-tune trên Penn Action có thể quá khớp với bộ đó | Số trước/sau trên Penn Action lạc quan | Chia theo video; kiểm tra quên trên COCO; kết quả âm vẫn báo cáo |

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

Bốn module đầu (`ai-pose-eval-data`, `ai-pose-keypoint-eval`, `ai-pose-finetune`, `ai-pose-standards-v3`) có spec trong
`docs/features/`. Agent chỉ dùng dữ liệu tổng hợp trong test; chạy trên dữ liệu thật là bước thủ công được ghi lại ở đây.

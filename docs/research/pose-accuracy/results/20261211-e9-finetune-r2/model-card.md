# Model Card — YOLOv8-Pose Fine-tune

## Mô tả

Mô hình YOLOv8-Pose được fine-tune trên tập train của Penn Action (các lớp động tác thể hình) nhằm cải thiện ước lượng tư thế 2D cho worker phân tích video của hệ thống Smart Workout.

- Trọng số khởi tạo: `/tmp/work/weights/yolov8n-pose.pt`
- SHA-256 (`best.pt`): `14a52ba08c6dda9325512e0b272c552b882c908cd4c48758db272b6e116dbc60`
- Thời điểm tạo (UTC): `2026-12-11T17:05:56Z`

## Mục đích sử dụng

- Dùng trong worker phân tích video phía máy chủ (`MODELS_DIR/pose/best.pt`) để ước lượng 12 khớp thân–chi (SW12), tính góc khớp và đếm nhịp tập luyện.
- Không thay thế mô hình thời gian thực (BlazePose) chạy trên thiết bị di động.
- Chỉ sử dụng cho mục đích nghiên cứu và học thuật; không dùng cho chẩn đoán y khoa.

## Dữ liệu huấn luyện

- Nguồn dữ liệu: Penn Action (chỉ tập `train`, không sử dụng tập `test`).
- Các lớp động tác thể hình: `squat, pushup, pullup, bench_press, clean_and_jerk, jumping_jacks, situp`.
- Cách chia dữ liệu: chia `train`/`val` theo video để tránh rò rỉ khung hình cùng video.
- Đầu vào dữ liệu (`data`): `/tmp/work/penn_fitness.zip`
- Số ảnh huấn luyện: chưa có số liệu

## Cấu hình huấn luyện

| Tham số | Giá trị |
| --- | --- |
| `model` | /tmp/work/weights/yolov8n-pose.pt |
| `epochs` | 50 |
| `patience` | 10 |
| `imgsz` | 640 |
| `batch` | 32 |
| `lr0` | 0.002 |
| `freeze` | 10 |
| `seed` | 0 |
| `epochs_run` | 35 |
| `best_epoch` | 34 |
| `ultralytics` | 8.2.0 |
| `torch` | 2.4.0+cu124 |
| `gpu_name` | Tesla T4 |

## Chỉ số trước/sau

| Chỉ số | Trước | Sau |
| --- | --- | --- |
| PCK@0.2 theo thân | 0.7915 | 0.9309 |
| PCK@0.2 theo bbox | 0.8539 | 0.9680 |
| NME theo thân | 0.3356 | 0.0928 |
| Kiểm tra quên trên COCO (PCK@0.2 theo thân) | 0.8419 | 0.2217 |

## Chi phí và phần cứng

| Hạng mục | Giá trị |
| --- | --- |
| Nền tảng (provider) | vertex |
| Mã job (job_id) | 1713344505429622784 |
| Vùng (region) | asia-southeast1 |
| Loại máy (machine_type) | n1-standard-8 |
| Loại GPU (accelerator_type) | NVIDIA_TESLA_T4 |
| Số GPU (accelerator_count) | 1 |
| Thời lượng (giây) | 6250.0 |
| Đơn giá (USD/giờ) | chưa có số liệu |
| Chi phí ước tính (USD) | chưa có số liệu |

## Giấy phép

- YOLOv8: AGPL-3.0.
- Penn Action: chỉ dùng cho nghiên cứu.
- Trọng số fine-tune: trọng số chỉ dùng cho mục đích học thuật.

## Hạn chế

- 5 điểm mặt (mũi, mắt trái/phải, tai trái/phải) được ghi `0 0 0` trong quá trình huấn luyện nên độ tin cậy điểm mặt của mô hình sau fine-tune không có ý nghĩa; chỉ đánh giá và sử dụng 12 khớp SW12.
- Nhãn trái/phải trong Penn Action có thể bị lẫn ở một tỷ lệ video nhất định; cần căn trái/phải trước khi xuất dữ liệu huấn luyện.
- Mô hình fine-tune tập trung vào các động tác thể hình của Penn Action nên có thể giảm độ chính xác trên tư thế tổng quát ngoài miền dữ liệu (theo dõi qua chỉ số kiểm tra quên trên COCO).

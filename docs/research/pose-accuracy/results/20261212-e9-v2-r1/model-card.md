# Model Card — YOLOv8-Pose Fine-tune

## Mô tả

Mô hình YOLOv8-Pose được fine-tune trên tập train của Penn Action (các lớp động tác thể hình) nhằm cải thiện ước lượng tư thế 2D cho worker phân tích video của hệ thống Smart Workout.

- Trọng số khởi tạo: `/tmp/work/weights/yolov8n-pose.pt`
- SHA-256 (`best.pt`): `876786ff3539d6199a2776b2173bb521123afe1afbae0363e89c678b87c62e4e`
- Thời điểm tạo (UTC): `2026-12-12T19:10:41Z`

## Mục đích sử dụng

- Dùng trong worker phân tích video phía máy chủ (`MODELS_DIR/pose/best.pt`) để ước lượng 12 khớp thân–chi (SW12), tính góc khớp và đếm nhịp tập luyện.
- Không thay thế mô hình thời gian thực (BlazePose) chạy trên thiết bị di động.
- Chỉ sử dụng cho mục đích nghiên cứu và học thuật; không dùng cho chẩn đoán y khoa.

## Dữ liệu huấn luyện

- Nguồn dữ liệu: Penn Action (chỉ tập `train`, không sử dụng tập `test`).
- Các lớp động tác thể hình: `squat, pushup, pullup, bench_press, clean_and_jerk, jumping_jacks, situp`.
- Cách chia dữ liệu: chia `train`/`val` theo video để tránh rò rỉ khung hình cùng video.
- Đầu vào dữ liệu (`data`): `/tmp/work/penn_coco_v2.zip`
- Số ảnh huấn luyện: chưa có số liệu

## Cấu hình huấn luyện

| Tham số | Giá trị |
| --- | --- |
| `model` | /tmp/work/weights/yolov8n-pose.pt |
| `epochs` | 45 |
| `patience` | 10 |
| `imgsz` | 640 |
| `batch` | 64 |
| `lr0` | 0.0005 |
| `freeze` | 0 |
| `seed` | 0 |
| `epochs_run` | 45 |
| `best_epoch` | 44 |
| `ultralytics` | 8.2.0 |
| `torch` | 2.4.0+cu124 |
| `gpu_name` | NVIDIA L4 |

## Chỉ số trước/sau

| Chỉ số | Trước | Sau |
| --- | --- | --- |
| PCK@0.2 theo thân | 0.7916 | 0.9351 |
| PCK@0.2 theo bbox | 0.8539 | 0.9628 |
| NME theo thân | 0.3356 | 0.1402 |
| Kiểm tra quên trên COCO (PCK@0.2 theo thân) | 0.8419 | 0.7933 |

## Chi phí và phần cứng

| Hạng mục | Giá trị |
| --- | --- |
| Nền tảng (provider) | vertex |
| Mã job (job_id) | 2348703896609751040 |
| Vùng (region) | asia-southeast1 |
| Loại máy (machine_type) | g2-standard-8 |
| Loại GPU (accelerator_type) | NVIDIA_L4 |
| Số GPU (accelerator_count) | 1 |
| Thời lượng (giây) | 13690.0 |
| Đơn giá (USD/giờ) | 1.15 |
| Chi phí ước tính (USD) | 4.37 |

## Giấy phép

- YOLOv8: AGPL-3.0.
- Penn Action: chỉ dùng cho nghiên cứu.
- Trọng số fine-tune: trọng số chỉ dùng cho mục đích học thuật.

## Hạn chế

- 5 điểm mặt (mũi, mắt trái/phải, tai trái/phải) được ghi `0 0 0` trong quá trình huấn luyện nên độ tin cậy điểm mặt của mô hình sau fine-tune không có ý nghĩa; chỉ đánh giá và sử dụng 12 khớp SW12.
- Nhãn trái/phải trong Penn Action có thể bị lẫn ở một tỷ lệ video nhất định; cần căn trái/phải trước khi xuất dữ liệu huấn luyện.
- Mô hình fine-tune tập trung vào các động tác thể hình của Penn Action nên có thể giảm độ chính xác trên tư thế tổng quát ngoài miền dữ liệu (theo dõi qua chỉ số kiểm tra quên trên COCO).

# Dataset cho AI Models

> ⚠️ **Lưu ý**: Các file media lớn (`.mp4`, `.mov`, `.jpg`, `.png`) không commit vào Git (đã được ignore trong `.gitignore`).

## 📂 Cấu Trúc

```
datasets/
├── gym-equipment/       # Ảnh thiết bị phòng gym + manifest.json (cho YOLOv8-cls)
├── pose-references/     # Video tập gym thật + manifest.json (cho YOLOv8-Pose & benchmark)
└── README.md
```

## 📥 Tải Bộ Mẫu Thật (Creative Commons)

Từ thư mục `ai-services/` (đã cài `requirements-ml.txt` + `ffmpeg`, hoặc chạy trong Docker image `ai-services`):

```bash
python -m app.eval.fetch_samples --out-dir ../datasets
```

Lệnh sẽ tải các video tập gym công khai (Squat, Overhead Press, Deadlift, Barbell Curl, Push-up) và ảnh thiết bị gym (Dumbbell, Barbell, Pull-up bar), chuẩn hoá về MP4 H.264 và sinh `manifest.json`.

## 📱 Thêm Video Quay Bằng Điện Thoại Của Bạn

1. Chép file video vào `datasets/pose-references/` theo quy ước tên `<exercise_slug>__<ten_clip>.mp4`, ví dụ:
   - `barbell-back-squat__phong_tap_toi.mp4`
   - `push-up__goc_nghieng.mp4`
   - `barbell-curl__quay_rung_tay.mp4`
   *(6 slug hợp lệ trong `shared/constants/pose-rules.json`: `barbell-back-squat`, `conventional-deadlift`, `push-up`, `barbell-curl`, `overhead-press`, `walking-lunge`.)*
2. Quét lại `manifest.json`:
   ```bash
   python -m app.eval.fetch_samples --out-dir ../datasets --scan-only
   ```
3. (Tuỳ chọn) Mở `datasets/pose-references/manifest.json` và điền `"expected_reps": <số rep thật>` cho từng clip.

## 🧪 Chạy Test Thật & Benchmark Nhiễu

```bash
cd ai-services
# Chạy test tích hợp YOLOv8 + OpenCV + ffmpeg thật
pytest -m real_ml -v

# Chạy benchmark so sánh Raw vs Stabilized trên video sạch + 7 mức nhiễu
# (low_light, motion_blur, camera_shake, occlusion, passerby, heavy_compression, combined_gym)
python -m app.eval.benchmark --datasets-dir ../datasets --out-md ../datasets/benchmark-report.md
```

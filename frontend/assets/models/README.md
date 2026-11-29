# File model MediaPipe Pose Landmarker

Màn Camera AI (`src/screens/ai-trainer/camera/PoseCamera.tsx`) chạy MediaPipe Pose Landmarker trên điện thoại
qua binding `react-native-mediapipe-posedetection` (spec `fe-ai-trainer` §6 ý 12, ý 13). Binding đọc file model
theo tên, nên file phải nằm trong app trước khi build.

**KHÔNG commit file `.task` vào repo** (spec `fe-ai-trainer` §6 ý 13, câu hỏi Q5): mỗi máy tự tải về.

## Tải file

Nguồn chính thức: trang MediaPipe Pose Landmarker
<https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker#models>

| Biến thể | Tên file | URL tải |
|---|---|---|
| Full (đang dùng) | `pose_landmarker_full.task` | <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task> |
| Lite | `pose_landmarker_lite.task` | <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task> |
| Heavy | `pose_landmarker_heavy.task` | <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task> |

## Đặt file

1. Lưu file vào đúng thư mục này: `frontend/assets/models/pose_landmarker_full.task`.
2. Chạy `npx expo prebuild` (hoặc build dev build). Config plugin `react-native-mediapipe-posedetection` trong
   `app.json` (`assetsPaths: ["./assets/models/"]`) chép file sang `android/app/src/main/assets/` và vào bundle iOS.
   File `.md` trong thư mục này được bỏ qua (`ignoredPattern`).

Đổi biến thể (vd dùng Lite cho máy yếu) thì đặt file tương ứng vào đây và sửa hằng `POSE_MODEL_FILE` trong
`PoseCamera.tsx`. Owner chọn biến thể theo độ trễ đo trên máy thật (Q5).

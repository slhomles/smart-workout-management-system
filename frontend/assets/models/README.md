# File model MediaPipe Pose Landmarker

Màn Camera AI (`src/screens/ai-trainer/camera/PoseCamera.tsx`) chạy MediaPipe Pose Landmarker trên điện thoại
qua binding `react-native-mediapipe-posedetection` (spec `fe-ai-trainer` §6 ý 12, ý 13). Binding đọc file model
theo tên, nên file phải nằm trong app trước khi build.

**KHÔNG commit file `.task` vào repo** (spec `fe-ai-trainer` §6 ý 13, câu hỏi Q5): mỗi máy tự tải về.

## Tải file

Nguồn chính thức: trang MediaPipe Pose Landmarker
<https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker#models>

| Biến thể | Tên file | URL tải | SHA-256 |
|---|---|---|---|
| Full (đang dùng) | `pose_landmarker_full.task` | <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task> | `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1` |
| Lite | `pose_landmarker_lite.task` | <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task> | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |
| Heavy | `pose_landmarker_heavy.task` | <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task> | `64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b` |

Dùng URL có số phiên bản (`float16/1`), không dùng `float16/latest`. Bản `latest` của Full có cùng hai model `.tflite` bên trong
nhưng khác thời điểm đóng gói, nên mã băm của file khác và không tái lập được. CI (`android-apk.yml`, `ios-ipa.yml`) tải đúng URL
Full ở trên và dừng build nếu SHA-256 không khớp, để bản app luôn chứa đúng model đã được đánh giá độ chính xác. Kiểm tra file
tải tay: `sha256sum pose_landmarker_full.task`.

## Đặt file

1. Lưu file vào đúng thư mục này: `frontend/assets/models/pose_landmarker_full.task`.
2. Chạy `npx expo prebuild` (hoặc build dev build). Config plugin `react-native-mediapipe-posedetection` trong
   `app.json` (`assetsPaths: ["./assets/models/"]`) chép file sang `android/app/src/main/assets/` và vào bundle iOS.
   File `.md` trong thư mục này được bỏ qua (`ignoredPattern`).

Đổi biến thể (vd dùng Lite cho máy yếu) thì đặt file tương ứng vào đây và sửa hằng `POSE_MODEL_FILE` trong
`PoseCamera.tsx`. Owner chọn biến thể theo độ trễ đo trên máy thật (Q5).

## Bản APK release (R8)

`expo prebuild` mặc định bật R8 cho bản release (`android.enableMinifyInReleaseBuilds=true`). R8 xoá hoặc đổi tên
class mà VisionCamera, MediaPipe (protobuf lite, Flogger) và worklets gọi qua JNI/reflection. Trên máy thật đã gặp:
model không nạp được ("Field platform_ for sv2 not found"), frame processor báo `NoSuchMethodError:
Frame.getOrientation()`, và `com.google.mediapipe.framework.Graph` ném `ExceptionInInitializerError` (Flogger bị đổi tên)
nên không tạo được detector, camera AI không có khung xương.

Vì vậy config plugin `frontend/plugins/withReleaseKeepRules.js` (khai báo trong `app.json`) **tắt R8** cho bản release
(`android.enableMinifyInReleaseBuilds=false`, `android.enableShrinkResourcesInReleaseBuilds=false`) và vẫn ghi sẵn luật
`-keep` vào `android/app/proguard-rules.pro` để bật lại R8 sau này. Muốn bật lại R8 thì phải bổ sung luật cho mọi thư
viện dùng JNI/reflection, rồi build release và thử camera AI trên máy thật. Lỗi này chỉ xuất hiện ở bản release, dev
build không gặp.

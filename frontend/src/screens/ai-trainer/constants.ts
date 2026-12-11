/** Hằng số của module AI chỉnh tư thế (spec fe-ai-trainer §2.3, bảng "Hàm thuần"). */

/** Mô tả dự án §5 bước 2: "đếm ngược 3-2-1" trước khi bắt đầu đếm rep. */
export const ALIGN_COUNTDOWN_SECONDS = 3;

/**
 * Hằng UX: vào căn khung quá chừng này (ms) mà MediaPipe chưa trả khung nào thì báo "AI chưa nhận được hình ảnh"
 * kèm "Thử lại", để phân biệt lỗi pipeline với việc chưa thấy người (spec fe-camera-framing §2.3).
 */
export const NO_FRAME_TIMEOUT_MS = 5000;

/** Thời lượng rung (ms): hằng UX, không phải số liệu tập luyện. */
export const REP_VIBRATION_MS = 80;
export const WARNING_VIBRATION_MS = 300;

/** Tên model theo ví dụ `CreatePoseAnalysisRequest` của backend (spec §6 ý 7). */
export const POSE_MODEL_NAME = 'mediapipe_blazepose';

/**
 * Phiên bản MediaPipe Tasks Vision (backend nhận chuỗi 1–50 ký tự). Binding `react-native-mediapipe-posedetection`
 * 0.4.0 khai báo pod `MediaPipeTasksVision ~> 0.10.14` (iOS) và `tasks-vision:0.10.26` (Android); giữ mức tối
 * thiểu chung 0.10.14, cũng là giá trị ví dụ trong `backend/app/schemas/pose_analysis.py`.
 */
export const POSE_MODEL_VERSION = '0.10.14';

/** Số lỗi tối đa mỗi phân tích, khớp `MAX_ISSUES` của `pose_analysis.py`. */
export const MAX_POSE_ISSUES = 500;

/** Thời gian tối thiểu hiện banner lỗi và thời gian chờ nói lại cùng mã lỗi (ms, spec fe-ai-trainer-ux-v3 §2.3). */
export const BANNER_MIN_MS = 1200;
export const SPEECH_COOLDOWN_MS = 4000;

/** Ngưỡng dung sai căn khung (ms): khung chưa sẵn sàng dưới mức này không đặt lại đếm ngược (spec fe-ai-trainer-ux-v3 §2.4). */
export const ALIGN_GRACE_MS = 400;

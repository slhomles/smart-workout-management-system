/** Hằng số của module AI chỉnh tư thế (spec fe-ai-trainer §2.3, bảng "Hàm thuần"). */

/** Mô tả dự án §5 bước 2: "đếm ngược 3-2-1" trước khi bắt đầu đếm rep. */
export const ALIGN_COUNTDOWN_SECONDS = 3;

/** Thời lượng rung (ms): hằng UX, không phải số liệu tập luyện. */
export const REP_VIBRATION_MS = 80;
export const WARNING_VIBRATION_MS = 300;

/** Tên model theo ví dụ `CreatePoseAnalysisRequest` của backend (spec §6 ý 7). */
export const POSE_MODEL_NAME = 'mediapipe_blazepose';

/**
 * Phiên bản MediaPipe Tasks (backend nhận chuỗi 1–50 ký tự). Tạm lấy theo ví dụ trong
 * `backend/app/schemas/pose_analysis.py`; task cài binding camera (T03) sẽ đối chiếu với thư viện thật đã dùng.
 */
export const POSE_MODEL_VERSION = '0.10.14';

/** Số lỗi tối đa mỗi phân tích, khớp `MAX_ISSUES` của `pose_analysis.py`. */
export const MAX_POSE_ISSUES = 500;

/**
 * Thông điệp lỗi của `POST /ai/video-jobs` (spec fe-video-analysis §2.3, §6 ý 5).
 * Rẽ nhánh theo `error.code` và `details[].field`, KHÔNG so `message` (Claude_api_respone.md §3, §10, §10.3).
 */
import { PERMISSION_DENIED_MESSAGE } from '@/screens/auth/form-errors';
import { getErrorCode, getErrorMessage, getFieldErrors, NETWORK_ERROR } from '@/services/api/errors';

const EXERCISE_SET_NOT_FOUND = 'exercise_set_not_found';
const VALIDATION_ERROR = 'validation_error';
const PERMISSION_DENIED = 'permission_denied';

// `details[].field` mà `video_job_service.py` trả: `set_id` khi bài tập chưa hỗ trợ AI, `source_video_media_id`
// khi video không hợp lệ. Mã chi tiết (`ai_tracking_not_supported`, `invalid_media`) chưa đăng ký nên không dùng.
const SET_FIELD = 'set_id';
const SOURCE_VIDEO_FIELD = 'source_video_media_id';

const MESSAGES = {
  setNotFound: 'Không tìm thấy hiệp tập',
  aiNotSupported: 'Bài tập của hiệp này chưa hỗ trợ AI phân tích video',
  invalidVideo: 'Video không hợp lệ hoặc chưa tải lên xong',
  network: 'Không kết nối được máy chủ',
};

function validationMessage(err: unknown): string {
  const fields = getFieldErrors(err);
  if (SET_FIELD in fields) return MESSAGES.aiNotSupported;
  if (SOURCE_VIDEO_FIELD in fields) return MESSAGES.invalidVideo;
  return getErrorMessage(err);
}

export function createVideoJobErrorMessage(err: unknown): string {
  switch (getErrorCode(err)) {
    case EXERCISE_SET_NOT_FOUND:
      return MESSAGES.setNotFound;
    case VALIDATION_ERROR:
      return validationMessage(err);
    case PERMISSION_DENIED:
      return PERMISSION_DENIED_MESSAGE;
    case NETWORK_ERROR:
      return MESSAGES.network;
    default:
      return getErrorMessage(err);
  }
}

/**
 * Thông điệp lỗi của `POST /media/videos` và `POST /ai/video-jobs` (spec fe-video-analysis §2.3, §6 ý 5).
 * Rẽ nhánh theo `error.code` và `details[].field`, KHÔNG so `message` (Claude_api_respone.md §3, §10, §10.3).
 */
import { PERMISSION_DENIED_MESSAGE } from '@/screens/auth/form-errors';
import { getErrorCode, getErrorMessage, getFieldErrors, NETWORK_ERROR } from '@/services/api/errors';

const EXERCISE_SET_NOT_FOUND = 'exercise_set_not_found';
const EXERCISE_NOT_FOUND = 'exercise_not_found';
const VALIDATION_ERROR = 'validation_error';
const PERMISSION_DENIED = 'permission_denied';
const SERVICE_UNAVAILABLE = 'service_unavailable';

const SET_FIELD = 'set_id';
const EXERCISE_FIELD = 'exercise_id';
const SOURCE_VIDEO_FIELD = 'source_video_media_id';
const FILE_FIELD = 'file';

const MESSAGES = {
  setNotFound: 'Không tìm thấy hiệp tập',
  exerciseNotFound: 'Không tìm thấy bài tập',
  aiNotSupported: 'Bài tập của hiệp này chưa hỗ trợ AI phân tích video',
  exerciseAiNotSupported: 'Bài tập này chưa hỗ trợ AI phân tích video',
  invalidVideo: 'Video không hợp lệ hoặc chưa tải lên xong',
  invalidUploadFile: 'Vui lòng chọn video MP4 hoặc MOV (tối đa 100 MB)',
  storageUnavailable: 'Kho lưu trữ video tạm thời không khả dụng, vui lòng thử lại',
  network: 'Không kết nối được máy chủ',
};

function validationMessage(err: unknown): string {
  const fields = getFieldErrors(err);
  if (SET_FIELD in fields) return MESSAGES.aiNotSupported;
  if (EXERCISE_FIELD in fields) return MESSAGES.exerciseAiNotSupported;
  if (FILE_FIELD in fields) return MESSAGES.invalidUploadFile;
  if (SOURCE_VIDEO_FIELD in fields) return MESSAGES.invalidVideo;
  return getErrorMessage(err);
}

export function createVideoJobErrorMessage(err: unknown): string {
  switch (getErrorCode(err)) {
    case EXERCISE_SET_NOT_FOUND:
      return MESSAGES.setNotFound;
    case EXERCISE_NOT_FOUND:
      return MESSAGES.exerciseNotFound;
    case VALIDATION_ERROR:
      return validationMessage(err);
    case PERMISSION_DENIED:
      return PERMISSION_DENIED_MESSAGE;
    case SERVICE_UNAVAILABLE:
      return MESSAGES.storageUnavailable;
    case NETWORK_ERROR:
      return MESSAGES.network;
    default:
      return getErrorMessage(err);
  }
}

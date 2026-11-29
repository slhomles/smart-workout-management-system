/**
 * Kiểm và dựng dữ liệu lưu ảnh tiến độ (spec fe-progress-gallery §2.2 "Thêm ảnh" bước 3; §2.4).
 * Hàm thuần, không gọi API, để hook form chỉ lo state và điều hướng.
 */
import { emptyFormErrors, toFormErrors, type FormErrors } from '@/screens/auth/form-errors';
import type { CaptureSource, PhotoAngle, PickedAsset, UploadPhotoInput } from '@/types/progress-gallery';

import { buildUploadFile, NOTE_MAX_LENGTH } from './gallery-utils';

/** Field của `POST /progress-photos` có chỗ hiện lỗi trên màn: `file` dưới ảnh xem trước, `note` dưới ô "Ghi chú". */
export type AddPhotoField = 'file' | 'note';
export type AddPhotoErrors = FormErrors<AddPhotoField>;

/** Ảnh đã qua `validateAsset` cùng nguồn của nó. */
export type PhotoDraft = { asset: PickedAsset; captureSource: CaptureSource };

export const NOTE_TOO_LONG_MESSAGE = `Ghi chú tối đa ${NOTE_MAX_LENGTH} ký tự`;
export const STORAGE_UNAVAILABLE_MESSAGE = 'Kho lưu trữ ảnh đang gián đoạn, vui lòng thử lại sau';

const SAVE_ERROR_OPTIONS = {
  fields: ['file', 'note'] as const,
  messages: { service_unavailable: STORAGE_UNAVAILABLE_MESSAGE },
};

/** Lỗi phía client trước khi gọi API; chỉ có giới hạn độ dài ghi chú sau `trim()`. */
export function validateNote(note: string): AddPhotoErrors {
  const errors = emptyFormErrors<AddPhotoField>();
  if (note.trim().length > NOTE_MAX_LENGTH) errors.fields.note = NOTE_TOO_LONG_MESSAGE;
  return errors;
}

/** Key `note` chỉ có khi ghi chú sau `trim()` khác rỗng; không gửi `taken_at` (spec §6 ý 4). */
export function buildUploadInput(draft: PhotoDraft, angle: PhotoAngle, note: string): UploadPhotoInput {
  const trimmedNote = note.trim();
  return {
    file: buildUploadFile(draft.asset),
    angle,
    capture_source: draft.captureSource,
    ...(trimmedNote ? { note: trimmedNote } : {}),
  };
}

/** Rẽ nhánh theo `error.code` qua `toFormErrors` (403 → thông điệp chung, lỗi mạng → "Không kết nối được máy chủ"). */
export function toAddPhotoErrors(err: unknown): AddPhotoErrors {
  return toFormErrors(err, SAVE_ERROR_OPTIONS);
}

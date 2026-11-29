/**
 * Kiểm và dựng dữ liệu lưu cặp so sánh (spec fe-progress-gallery §2.2 "So sánh"; §2.4).
 * Hàm thuần, không gọi API, để hook lưu chỉ lo state và cache.
 */
import { emptyFormErrors, toFormErrors, type FormErrors } from '@/screens/auth/form-errors';
import type { CreatePhotoComparisonRequest, ProgressPhoto } from '@/types/progress-gallery';

import { TITLE_MAX_LENGTH } from './gallery-utils';

/** Field của `POST /photo-comparisons` có ô trên màn; `before_photo_id`/`after_photo_id` thì hiện lỗi chung. */
export type CompareField = 'title';
export type CompareErrors = FormErrors<CompareField>;

export const TITLE_TOO_LONG_MESSAGE = `Tiêu đề tối đa ${TITLE_MAX_LENGTH} ký tự`;
export const COMPARISON_EXISTS_MESSAGE = 'Cặp ảnh này đã được lưu trước đó';

const SAVE_ERROR_OPTIONS = {
  fields: ['title'] as const,
  messages: { conflict: COMPARISON_EXISTS_MESSAGE },
};

/** Lỗi phía client trước khi gọi API; chỉ có giới hạn độ dài tiêu đề sau `trim()`. */
export function validateTitle(title: string): CompareErrors {
  const errors = emptyFormErrors<CompareField>();
  if (title.trim().length > TITLE_MAX_LENGTH) errors.fields.title = TITLE_TOO_LONG_MESSAGE;
  return errors;
}

/** Key `title` chỉ có khi tiêu đề sau `trim()` khác rỗng (spec §2.2 "So sánh"). */
export function buildComparisonRequest(
  before: ProgressPhoto,
  after: ProgressPhoto,
  title: string,
): CreatePhotoComparisonRequest {
  const trimmedTitle = title.trim();
  return {
    before_photo_id: before.id,
    after_photo_id: after.id,
    ...(trimmedTitle ? { title: trimmedTitle } : {}),
  };
}

/** Rẽ nhánh theo `error.code` qua `toFormErrors` (403 → thông điệp chung, lỗi mạng → "Không kết nối được máy chủ"). */
export function toCompareErrors(err: unknown): CompareErrors {
  return toFormErrors(err, SAVE_ERROR_OPTIONS);
}

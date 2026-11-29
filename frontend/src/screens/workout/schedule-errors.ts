/**
 * Quy lỗi của `POST /scheduled-workouts` về thứ màn xếp lịch hiện (spec fe-workout §2.2 "Xếp lịch", §2.4).
 * Rẽ nhánh theo `error.code` và `details[].code`, KHÔNG so `message` (Claude_api_respone.md §3).
 */
import { isAxiosError } from 'axios';

import { toFormErrors } from '@/screens/auth/form-errors';
import { getErrorCode, type ApiErrorBody, type ApiErrorDetail } from '@/services/api/errors';

const VALIDATION_ERROR = 'validation_error';
// `details[].code` backend trả khi nhóm cơ của buổi chưa hồi phục (spec §6 ý 2; spec workout-routine §6 ý 6).
const MUSCLE_NOT_RECOVERED = 'muscle_not_recovered';
const DATE_FIELD = 'scheduled_date';

export type ScheduleErrors = {
  /** Thông điệp từng nhóm cơ chưa hồi phục; khác `null` thì hiện khung cảnh báo thay cho lỗi chung. */
  warnings: string[] | null;
  /** Lỗi hiện dưới ô ngày. */
  field: string | null;
  /** Lỗi chung của form. */
  form: string | null;
};

const NO_ERRORS: ScheduleErrors = { warnings: null, field: null, form: null };

function errorDetails(err: unknown): ApiErrorDetail[] {
  if (!isAxiosError(err)) return [];
  const details = (err.response?.data as Partial<ApiErrorBody> | undefined)?.error?.details;
  return Array.isArray(details) ? details : [];
}

/** Thông điệp các `details` có `code = muscle_not_recovered`, hoặc `null` nếu lỗi không phải cảnh báo phục hồi. */
export function recoveryWarnings(err: unknown): string[] | null {
  if (getErrorCode(err) !== VALIDATION_ERROR) return null;
  const warnings = errorDetails(err)
    .filter((detail) => detail.code === MUSCLE_NOT_RECOVERED)
    .map((detail) => detail.message);
  return warnings.length > 0 ? warnings : null;
}

export function scheduleErrors(err: unknown): ScheduleErrors {
  if (err == null) return NO_ERRORS;
  // Kiểm cảnh báo trước: cảnh báo cũng là `validation_error`, không được rơi vào thông điệp chung.
  const warnings = recoveryWarnings(err);
  if (warnings) return { ...NO_ERRORS, warnings };
  const errors = toFormErrors(err, { fields: [DATE_FIELD] });
  return { warnings: null, field: errors.fields[DATE_FIELD] ?? null, form: errors.form };
}

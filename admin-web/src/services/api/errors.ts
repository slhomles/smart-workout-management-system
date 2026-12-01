/** Đọc lỗi API theo Claude_api_respone.md §3: `error.response.data.error.code` (chữ thường). File core. */
import { isAxiosError } from 'axios';

export type ApiErrorDetail = {
  field: string | null;
  message: string;
  code: string;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
    request_id?: string;
  };
};

export type AntdFieldError = {
  name: string;
  errors: string[];
};

export const NETWORK_ERROR = 'network_error';
const DEFAULT_ERROR_MESSAGE = 'Đã có lỗi, vui lòng thử lại';
const NETWORK_ERROR_MESSAGE = 'Không kết nối được máy chủ';
const POSITIVE_INT_PATTERN = /^\d+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isApiErrorDetail(value: unknown): value is ApiErrorDetail {
  if (!isRecord(value)) return false;
  const hasValidField = value.field === null || typeof value.field === 'string';
  return hasValidField && typeof value.message === 'string' && typeof value.code === 'string';
}

function extractErrorBody(err: unknown): ApiErrorBody['error'] | null {
  if (!isAxiosError(err)) return null;
  const data: unknown = err.response?.data;
  if (!isRecord(data) || !isRecord(data.error)) return null;

  const { code, message, details, request_id } = data.error;
  if (typeof code !== 'string') return null;

  return {
    code,
    message: typeof message === 'string' ? message : '',
    details: Array.isArray(details) ? details.filter(isApiErrorDetail) : [],
    request_id: typeof request_id === 'string' ? request_id : undefined,
  };
}

/** Mã lỗi ổn định để rẽ nhánh; lỗi mạng (AxiosError không có response) trả `network_error`. */
export function getErrorCode(err: unknown): string | null {
  if (isAxiosError(err) && !err.response) return NETWORK_ERROR;
  return extractErrorBody(err)?.code ?? null;
}

/** Danh sách chi tiết lỗi (`details[]`) theo Claude_api_respone.md §3. */
export function getErrorDetails(err: unknown): ApiErrorDetail[] {
  return extractErrorBody(err)?.details ?? [];
}

/** Gom lỗi theo field (`field != null`) thành `{ [field]: message }`. */
export function getFieldErrors(err: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  for (const detail of getErrorDetails(err)) {
    if (detail.field !== null && detail.field.length > 0) {
      result[detail.field] = detail.message;
    }
  }
  return result;
}

/** Chuyển lỗi `validation_error` sang định dạng truyền thẳng vào `form.setFields` của Ant Design. */
export function toAntdFieldErrors(err: unknown): AntdFieldError[] {
  const grouped = new Map<string, string[]>();
  for (const detail of getErrorDetails(err)) {
    if (detail.field === null || detail.field.length === 0) continue;
    const existing = grouped.get(detail.field);
    if (existing) {
      existing.push(detail.message);
    } else {
      grouped.set(detail.field, [detail.message]);
    }
  }
  return Array.from(grouped, ([name, errors]) => ({ name, errors }));
}

/** Thông báo để hiển thị (chỉ để hiện, KHÔNG rẽ nhánh theo message). */
export function getErrorMessage(err: unknown, fallback = DEFAULT_ERROR_MESSAGE): string {
  if (getErrorCode(err) === NETWORK_ERROR) return NETWORK_ERROR_MESSAGE;
  const message = extractErrorBody(err)?.message;
  return message ? message : fallback;
}

/** Đọc `retry_after_seconds` từ `details[]` của lỗi `account_locked` (backend/app/services/auth_service.py). */
export function getRetryAfterSeconds(err: unknown): number | null {
  const detail = getErrorDetails(err).find((item) => item.code === 'retry_after_seconds');
  if (!detail) return null;
  const raw = detail.message.trim();
  if (!POSITIVE_INT_PATTERN.test(raw)) return null;
  const seconds = Number(raw);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

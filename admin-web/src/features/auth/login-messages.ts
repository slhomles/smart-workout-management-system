/** Ánh xạ lỗi đăng nhập theo error.code (docs/features/admin-core.md §2.2). */
import {
  NETWORK_ERROR,
  getErrorCode,
  getErrorMessage,
  getRetryAfterSeconds,
} from '@/services/api/errors';

const NOT_ADMIN_MESSAGE = 'Tài khoản không có quyền quản trị';
const ACCOUNT_LOCKED_DEFAULT_MESSAGE = 'Tài khoản đã bị khoá. Vui lòng liên hệ quản trị viên.';

const STATIC_LOGIN_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  invalid_credentials: 'Email hoặc mật khẩu không đúng',
  account_disabled: 'Tài khoản đã bị vô hiệu hoá. Vui lòng liên hệ quản trị viên.',
  email_not_verified: 'Email chưa được xác thực.',
  [NETWORK_ERROR]: 'Không kết nối được máy chủ',
};

export class NotAdminError extends Error {
  readonly code = 'not_admin';

  constructor() {
    super(NOT_ADMIN_MESSAGE);
    this.name = 'NotAdminError';
  }
}

export function isNotAdminError(err: unknown): err is NotAdminError {
  return err instanceof NotAdminError;
}

function formatAccountLockedMessage(err: unknown): string {
  const retryAfterSeconds = getRetryAfterSeconds(err);
  if (retryAfterSeconds === null) {
    return ACCOUNT_LOCKED_DEFAULT_MESSAGE;
  }
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Tài khoản tạm khoá. Thử lại sau ${minutes} phút.`;
}

/** Trả thông báo lỗi hiển thị trên Alert theo error.code; trả null với validation_error để form đổ vào từng ô. */
export function getLoginErrorMessage(err: unknown): string | null {
  if (isNotAdminError(err)) {
    return NOT_ADMIN_MESSAGE;
  }

  const code = getErrorCode(err);
  if (code === 'validation_error') {
    return null;
  }
  if (code === 'account_locked') {
    return formatAccountLockedMessage(err);
  }
  if (code !== null && code in STATIC_LOGIN_ERROR_MESSAGES) {
    return STATIC_LOGIN_ERROR_MESSAGES[code];
  }
  return getErrorMessage(err);
}

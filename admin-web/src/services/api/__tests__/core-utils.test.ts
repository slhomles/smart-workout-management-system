import { theme } from 'antd';
import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  hasAnyAdminPermission,
  hasPermission,
} from '@/features/auth/permissions';
import {
  NETWORK_ERROR,
  getErrorCode,
  getErrorDetails,
  getErrorMessage,
  getFieldErrors,
  getRetryAfterSeconds,
  toAntdFieldErrors,
  type ApiErrorBody,
} from '@/services/api/errors';
import {
  clearSession,
  getAccessToken,
  getDeviceId,
  getRefreshToken,
  saveSessionTokens,
  setAccessToken,
} from '@/services/api/session';
import { getThemeConfig } from '@/styles/theme';

const ADMIN_USER_PERMISSIONS: readonly string[] = [...ADMIN_PERMISSIONS];
const EDITOR_USER_PERMISSIONS: readonly string[] = [
  'exercise:update',
  'equipment:manage',
  'muscle_group:manage',
  'plan_template:manage',
];
const DEMO_USER_PERMISSIONS: readonly string[] = ['exercise:read', 'workout_session:read'];

function createApiError(status: number, body: ApiErrorBody): AxiosError<ApiErrorBody> {
  const config: InternalAxiosRequestConfig = { headers: new AxiosHeaders() };
  const response: AxiosResponse<ApiErrorBody> = {
    data: body,
    status,
    statusText: 'Error',
    headers: {},
    config,
  };
  return new AxiosError('Request failed', AxiosError.ERR_BAD_REQUEST, config, undefined, response);
}

function createNetworkError(): AxiosError {
  const config: InternalAxiosRequestConfig = { headers: new AxiosHeaders() };
  return new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
}

describe('ADMC-01: errors.ts, permissions.ts & theme.ts', () => {
  it('ADMC-01 getErrorCode trả mã chữ thường cho lỗi API, network_error cho lỗi mạng và null cho lỗi thường', () => {
    const validationErr = createApiError(422, {
      error: {
        code: 'validation_error',
        message: 'Dữ liệu không hợp lệ',
        details: [],
      },
    });
    const lockedErr = createApiError(423, {
      error: {
        code: 'account_locked',
        message: 'Tài khoản đang bị khoá',
        details: [],
      },
    });

    expect(getErrorCode(validationErr)).toBe('validation_error');
    expect(getErrorCode(lockedErr)).toBe('account_locked');
    expect(getErrorCode(createNetworkError())).toBe(NETWORK_ERROR);
    expect(getErrorCode(createNetworkError())).toBe('network_error');
    expect(getErrorCode(new Error('Unexpected'))).toBeNull();
    expect(getErrorCode(null)).toBeNull();
  });

  it('ADMC-01 getErrorDetails, getFieldErrors và toAntdFieldErrors trích đúng lỗi theo field và bỏ qua field null', () => {
    const validationErr = createApiError(422, {
      error: {
        code: 'validation_error',
        message: 'Dữ liệu không hợp lệ',
        details: [
          { field: 'email', message: 'Email sai định dạng', code: 'value_error' },
          { field: 'password', message: 'Mật khẩu phải có ít nhất 8 ký tự', code: 'string_too_short' },
          { field: null, message: 'Lỗi chung', code: 'general' },
        ],
        request_id: 'req-001',
      },
    });

    expect(getErrorDetails(validationErr)).toHaveLength(3);
    expect(getErrorDetails(new Error('plain'))).toEqual([]);

    expect(getFieldErrors(validationErr)).toEqual({
      email: 'Email sai định dạng',
      password: 'Mật khẩu phải có ít nhất 8 ký tự',
    });
    expect(getFieldErrors(new Error('plain'))).toEqual({});

    expect(toAntdFieldErrors(validationErr)).toEqual([
      { name: 'email', errors: ['Email sai định dạng'] },
      { name: 'password', errors: ['Mật khẩu phải có ít nhất 8 ký tự'] },
    ]);
    expect(toAntdFieldErrors(createNetworkError())).toEqual([]);
  });

  it('ADMC-01 toAntdFieldErrors gom nhiều thông báo cho cùng một field', () => {
    const multiErr = createApiError(422, {
      error: {
        code: 'validation_error',
        message: 'Dữ liệu không hợp lệ',
        details: [
          { field: 'password', message: 'Cần có chữ cái', code: 'value_error' },
          { field: 'password', message: 'Cần có chữ số', code: 'value_error' },
        ],
      },
    });

    expect(toAntdFieldErrors(multiErr)).toEqual([
      { name: 'password', errors: ['Cần có chữ cái', 'Cần có chữ số'] },
    ]);
  });

  it('ADMC-01 getRetryAfterSeconds đọc số giây dương và trả null khi thiếu hoặc không hợp lệ', () => {
    const lockedWithRetry = createApiError(423, {
      error: {
        code: 'account_locked',
        message: 'Tài khoản đang bị khoá',
        details: [{ field: null, message: '840', code: 'retry_after_seconds' }],
      },
    });
    const lockedNoDetails = createApiError(423, {
      error: {
        code: 'account_locked',
        message: 'Tài khoản đang bị khoá',
        details: [],
      },
    });
    const invalidZero = createApiError(423, {
      error: {
        code: 'account_locked',
        message: 'Tài khoản đang bị khoá',
        details: [{ field: null, message: '0', code: 'retry_after_seconds' }],
      },
    });
    const invalidNegative = createApiError(423, {
      error: {
        code: 'account_locked',
        message: 'Tài khoản đang bị khoá',
        details: [{ field: null, message: '-15', code: 'retry_after_seconds' }],
      },
    });
    const invalidText = createApiError(423, {
      error: {
        code: 'account_locked',
        message: 'Tài khoản đang bị khoá',
        details: [{ field: null, message: '840s', code: 'retry_after_seconds' }],
      },
    });

    expect(getRetryAfterSeconds(lockedWithRetry)).toBe(840);
    expect(getRetryAfterSeconds(lockedNoDetails)).toBeNull();
    expect(getRetryAfterSeconds(invalidZero)).toBeNull();
    expect(getRetryAfterSeconds(invalidNegative)).toBeNull();
    expect(getRetryAfterSeconds(invalidText)).toBeNull();
    expect(getRetryAfterSeconds(new Error('plain'))).toBeNull();
  });

  it('ADMC-01 getErrorMessage trả thông báo mạng, message API hoặc fallback', () => {
    const apiErr = createApiError(401, {
      error: {
        code: 'invalid_credentials',
        message: 'Sai thông tin đăng nhập',
        details: [],
      },
    });

    expect(getErrorMessage(createNetworkError())).toBe('Không kết nối được máy chủ');
    expect(getErrorMessage(apiErr)).toBe('Sai thông tin đăng nhập');
    expect(getErrorMessage(new Error('boom'))).toBe('Đã có lỗi, vui lòng thử lại');
    expect(getErrorMessage(new Error('boom'), 'Lỗi tuỳ chỉnh')).toBe('Lỗi tuỳ chỉnh');
  });

  it('ADMC-01 hasAnyAdminPermission và hasPermission kiểm tra đúng 8 quyền quản trị cho admin, editor, demo và rỗng', () => {
    expect(ADMIN_PERMISSIONS).toEqual([
      'system_report:read',
      'user:read',
      'exercise:update',
      'equipment:manage',
      'muscle_group:manage',
      'plan_template:manage',
      'ai_job:read',
      'audit_log:read',
    ]);

    expect(hasAnyAdminPermission(ADMIN_USER_PERMISSIONS)).toBe(true);
    expect(hasAnyAdminPermission(EDITOR_USER_PERMISSIONS)).toBe(true);
    expect(hasAnyAdminPermission(DEMO_USER_PERMISSIONS)).toBe(false);
    expect(hasAnyAdminPermission([])).toBe(false);

    expect(hasPermission(EDITOR_USER_PERMISSIONS, 'exercise:update')).toBe(true);
    expect(hasPermission(EDITOR_USER_PERMISSIONS, 'user:read')).toBe(false);
    expect(hasPermission([], 'user:read')).toBe(false);
  });

  it('ADMC-01 getThemeConfig cấu hình đúng token thương hiệu cho chế độ sáng và tối', () => {
    const lightTheme = getThemeConfig('light');
    const darkTheme = getThemeConfig('dark');

    expect(lightTheme.token?.colorPrimary).toBe('#1E5EFF');
    expect(lightTheme.token?.borderRadius).toBe(8);
    expect(lightTheme.token?.fontFamily).toContain('Be Vietnam Pro');
    expect(lightTheme.algorithm).toBe(theme.defaultAlgorithm);

    expect(darkTheme.token?.colorPrimary).toBe('#1E5EFF');
    expect(darkTheme.token?.borderRadius).toBe(8);
    expect(darkTheme.token?.fontFamily).toContain('Be Vietnam Pro');
    expect(darkTheme.algorithm).toBe(theme.darkAlgorithm);
  });
});

describe('ADMC-02: session.ts', () => {
  beforeEach(() => {
    clearSession();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    clearSession();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('ADMC-02 lưu access_token chỉ trong bộ nhớ, refresh_token và device_id trong sessionStorage, không dùng localStorage và xoá sạch khi clearSession', () => {
    saveSessionTokens({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      device_id: 'dev-1',
    });

    expect(getAccessToken()).toBe('acc-1');
    expect(getRefreshToken()).toBe('ref-1');
    expect(getDeviceId()).toBe('dev-1');

    const sessionValues = Array.from({ length: sessionStorage.length }, (_, idx) => {
      const key = sessionStorage.key(idx);
      return key ? sessionStorage.getItem(key) : null;
    });
    expect(sessionStorage.getItem('sw_admin_refresh_token')).toBe('ref-1');
    expect(sessionStorage.getItem('sw_admin_device_id')).toBe('dev-1');
    expect(sessionValues).toContain('ref-1');
    expect(sessionValues).toContain('dev-1');
    expect(sessionValues).not.toContain('acc-1');
    expect(localStorage.length).toBe(0);

    setAccessToken('acc-2');
    expect(getAccessToken()).toBe('acc-2');
    expect(sessionStorage.getItem('sw_admin_refresh_token')).toBe('ref-1');
    expect(localStorage.length).toBe(0);

    clearSession();

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getDeviceId()).toBeNull();
    expect(sessionStorage.getItem('sw_admin_refresh_token')).toBeNull();
    expect(sessionStorage.getItem('sw_admin_device_id')).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });
});

import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, refreshAccessToken, setSessionExpiredHandler } from '@/services/api/client';
import { getErrorCode } from '@/services/api/errors';
import {
  clearSession,
  getAccessToken,
  getDeviceId,
  getRefreshToken,
  saveSessionTokens,
  setAccessToken,
} from '@/services/api/session';
import { ADMIN_ME, apiError, createTokenPair } from '@/test/fixtures';
import { apiUrl, server } from '@/test/server';
import type { RefreshRequest } from '@/types/auth';

const INITIAL_DEVICE_ID = 'dev-1';
const REFRESH_STORAGE_KEY = 'sw_admin_refresh_token';
const DEVICE_STORAGE_KEY = 'sw_admin_device_id';

function seedActiveSession(accessToken = 'acc-old', refreshToken = 'ref-1'): void {
  saveSessionTokens({
    access_token: accessToken,
    refresh_token: refreshToken,
    device_id: INITIAL_DEVICE_ID,
  });
}

describe('ADMC-07 & ADMC-08: services/api/client.ts', () => {
  let onSessionExpired: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    onSessionExpired = vi.fn<() => void>();
    setSessionExpiredHandler(onSessionExpired);
  });

  afterEach(() => {
    setSessionExpiredHandler(() => undefined);
    clearSession();
  });

  it('ADMC-07 thực hiện single-flight refresh đúng 1 lần khi 2 request song song nhận 401 token_expired và retry cả 2 với Bearer mới', async () => {
    seedActiveSession('acc-old', 'ref-1');

    let refreshCount = 0;
    let meCalls = 0;
    let usersCalls = 0;
    const refreshBodies: RefreshRequest[] = [];
    const meAuthHeaders: Array<string | null> = [];
    const usersAuthHeaders: Array<string | null> = [];

    server.use(
      http.get(apiUrl('/auth/me'), ({ request }) => {
        meCalls += 1;
        const auth = request.headers.get('authorization');
        meAuthHeaders.push(auth);
        if (auth === 'Bearer acc-old') {
          return HttpResponse.json(apiError('token_expired', 'Access token đã hết hạn'), {
            status: 401,
          });
        }
        return HttpResponse.json(ADMIN_ME);
      }),
      http.get(apiUrl('/users'), ({ request }) => {
        usersCalls += 1;
        const auth = request.headers.get('authorization');
        usersAuthHeaders.push(auth);
        if (auth === 'Bearer acc-old') {
          return HttpResponse.json(apiError('token_expired', 'Access token đã hết hạn'), {
            status: 401,
          });
        }
        return HttpResponse.json({
          data: [{ id: ADMIN_ME.id, email: ADMIN_ME.email }],
          pagination: { next_cursor: null, has_more: false },
        });
      }),
      http.post(apiUrl('/auth/refresh'), async ({ request }) => {
        refreshCount += 1;
        const body = (await request.json()) as RefreshRequest;
        refreshBodies.push(body);
        return HttpResponse.json(
          createTokenPair({
            access_token: 'acc-new',
            refresh_token: 'ref-2',
            device_id: INITIAL_DEVICE_ID,
          }),
        );
      }),
    );

    const [meRes, usersRes] = await Promise.all([api.get('/auth/me'), api.get('/users')]);

    expect(meRes.status).toBe(200);
    expect(meRes.data).toEqual(ADMIN_ME);
    expect(usersRes.status).toBe(200);
    expect(usersRes.data.data).toEqual([{ id: ADMIN_ME.id, email: ADMIN_ME.email }]);

    expect(refreshCount).toBe(1);
    expect(refreshBodies).toEqual([{ refresh_token: 'ref-1' }]);

    expect(meCalls).toBe(2);
    expect(usersCalls).toBe(2);
    expect(meAuthHeaders).toEqual(['Bearer acc-old', 'Bearer acc-new']);
    expect(usersAuthHeaders).toEqual(['Bearer acc-old', 'Bearer acc-new']);

    expect(getAccessToken()).toBe('acc-new');
    expect(getRefreshToken()).toBe('ref-2');
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBe('ref-2');
    expect(getDeviceId()).toBe(INITIAL_DEVICE_ID);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('ADMC-08 (a) xoá phiên, gọi handler hết phiên đúng 1 lần và reject token_reused khi POST /auth/refresh trả 401 token_reused', async () => {
    seedActiveSession('acc-old', 'ref-1');
    let refreshCount = 0;

    server.use(
      http.get(apiUrl('/auth/me'), () => {
        return HttpResponse.json(apiError('token_expired', 'Access token đã hết hạn'), {
          status: 401,
        });
      }),
      http.post(apiUrl('/auth/refresh'), () => {
        refreshCount += 1;
        return HttpResponse.json(apiError('token_reused', 'Refresh token đã bị sử dụng lại'), {
          status: 401,
        });
      }),
    );

    let caughtError: unknown = null;
    try {
      await api.get('/auth/me');
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).not.toBeNull();
    expect(getErrorCode(caughtError)).toBe('token_reused');
    expect(refreshCount).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getDeviceId()).toBeNull();
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(DEVICE_STORAGE_KEY)).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('ADMC-08 (b) xoá phiên, gọi handler hết phiên đúng 1 lần và reject khi request nhận 401 token_invalid', async () => {
    seedActiveSession('acc-old', 'ref-1');

    server.use(
      http.get(apiUrl('/auth/me'), () => {
        return HttpResponse.json(apiError('token_invalid', 'Token không hợp lệ'), {
          status: 401,
        });
      }),
    );

    let caughtError: unknown = null;
    try {
      await api.get('/auth/me');
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).not.toBeNull();
    expect(getErrorCode(caughtError)).toBe('token_invalid');
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(DEVICE_STORAGE_KEY)).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('ADMC-08 (c) xoá phiên, gọi handler hết phiên đúng 1 lần và reject khi request nhận 403 account_disabled', async () => {
    seedActiveSession('acc-old', 'ref-1');

    server.use(
      http.get(apiUrl('/users'), () => {
        return HttpResponse.json(apiError('account_disabled', 'Tài khoản đã bị vô hiệu hoá'), {
          status: 403,
        });
      }),
    );

    let caughtError: unknown = null;
    try {
      await api.get('/users');
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).not.toBeNull();
    expect(getErrorCode(caughtError)).toBe('account_disabled');
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(DEVICE_STORAGE_KEY)).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('ADMC-08 (d) chỉ refresh và retry tối đa 1 lần khi request retry vẫn trả 401 token_expired', async () => {
    seedActiveSession('acc-old', 'ref-1');
    let refreshCount = 0;
    let meCalls = 0;

    server.use(
      http.get(apiUrl('/auth/me'), () => {
        meCalls += 1;
        return HttpResponse.json(apiError('token_expired', 'Access token đã hết hạn'), {
          status: 401,
        });
      }),
      http.post(apiUrl('/auth/refresh'), () => {
        refreshCount += 1;
        return HttpResponse.json(
          createTokenPair({
            access_token: 'acc-new',
            refresh_token: 'ref-2',
            device_id: INITIAL_DEVICE_ID,
          }),
        );
      }),
    );

    let caughtError: unknown = null;
    try {
      await api.get('/auth/me');
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).not.toBeNull();
    expect(getErrorCode(caughtError)).toBe('token_expired');
    expect(refreshCount).toBe(1);
    expect(meCalls).toBe(2);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('ADMC-08 không xoá phiên và không gọi handler khi nhận 403 permission_denied hoặc 403 account_disabled từ /auth/login', async () => {
    seedActiveSession('acc-old', 'ref-1');

    server.use(
      http.get(apiUrl('/users'), () => {
        return HttpResponse.json(apiError('permission_denied', 'Không có quyền'), {
          status: 403,
        });
      }),
      http.post(apiUrl('/auth/login'), () => {
        return HttpResponse.json(apiError('account_disabled', 'Tài khoản bị vô hiệu hoá'), {
          status: 403,
        });
      }),
    );

    let permError: unknown = null;
    try {
      await api.get('/users');
    } catch (err) {
      permError = err;
    }
    expect(getErrorCode(permError)).toBe('permission_denied');
    expect(getAccessToken()).toBe('acc-old');
    expect(getRefreshToken()).toBe('ref-1');
    expect(onSessionExpired).not.toHaveBeenCalled();

    let loginError: unknown = null;
    try {
      await api.post('/auth/login', {
        email: 'disabled@smartworkout.local',
        password: 'Demo@123',
        device: { platform: 'web', device_name: 'Admin web' },
      });
    } catch (err) {
      loginError = err;
    }
    expect(getErrorCode(loginError)).toBe('account_disabled');
    expect(getAccessToken()).toBe('acc-old');
    expect(getRefreshToken()).toBe('ref-1');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('ADMC-07 tự hydration gọi POST /auth/refresh đúng 1 lần trước khi gửi request khi access_token null và còn refresh_token', async () => {
    seedActiveSession('acc-old', 'ref-saved');
    setAccessToken(null);

    const callOrder: string[] = [];
    let refreshCount = 0;
    const meAuthHeaders: Array<string | null> = [];

    server.use(
      http.post(apiUrl('/auth/refresh'), async ({ request }) => {
        refreshCount += 1;
        callOrder.push('refresh');
        const body = (await request.json()) as RefreshRequest;
        expect(body).toEqual({ refresh_token: 'ref-saved' });
        return HttpResponse.json(
          createTokenPair({
            access_token: 'acc-fresh',
            refresh_token: 'ref-next',
            device_id: INITIAL_DEVICE_ID,
          }),
        );
      }),
      http.get(apiUrl('/auth/me'), ({ request }) => {
        callOrder.push('me');
        meAuthHeaders.push(request.headers.get('authorization'));
        return HttpResponse.json(ADMIN_ME);
      }),
    );

    const [firstRes, secondRes] = await Promise.all([api.get('/auth/me'), api.get('/auth/me')]);

    expect(firstRes.status).toBe(200);
    expect(secondRes.status).toBe(200);
    expect(refreshCount).toBe(1);
    expect(callOrder[0]).toBe('refresh');
    expect(meAuthHeaders).toEqual(['Bearer acc-fresh', 'Bearer acc-fresh']);
    expect(getAccessToken()).toBe('acc-fresh');
    expect(getRefreshToken()).toBe('ref-next');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('ADMC-08 xoá phiên, gọi handler đúng 1 lần và không gửi request gốc khi hydration refresh thất bại', async () => {
    seedActiveSession('acc-old', 'ref-expired');
    setAccessToken(null);

    let meCalls = 0;
    server.use(
      http.post(apiUrl('/auth/refresh'), () => {
        return HttpResponse.json(apiError('token_reused', 'Refresh token bị dùng lại'), {
          status: 401,
        });
      }),
      http.get(apiUrl('/auth/me'), () => {
        meCalls += 1;
        return HttpResponse.json(ADMIN_ME);
      }),
    );

    let caughtError: unknown = null;
    try {
      await api.get('/auth/me');
    } catch (err) {
      caughtError = err;
    }

    expect(getErrorCode(caughtError)).toBe('token_reused');
    expect(meCalls).toBe(0);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('ADMC-08 refreshAccessToken trực tiếp khi thiếu refresh_token sẽ gọi handler hết phiên đúng 1 lần và reject', async () => {
    clearSession();

    await expect(refreshAccessToken()).rejects.toThrow('missing_refresh_token');
    expect(getAccessToken()).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });
});

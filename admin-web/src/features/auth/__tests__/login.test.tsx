import { screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { Button } from 'antd';
import {
  getAccessToken,
  getDeviceId,
  getRefreshToken,
  saveSessionTokens,
} from '@/services/api/session';
import {
  ADMIN_ME,
  DEMO_ME,
  apiError,
  apiUrl,
  createLoginResponse,
  renderRouterWithProviders,
  server,
} from '@/test';
import type { LoginRequest, LogoutRequest } from '@/types/auth';
import { ME_QUERY_KEY, useLogout, useMe } from '../hooks';
import { getLoginErrorMessage, NotAdminError } from '../login-messages';
import { LoginPage } from '../pages/LoginPage';

const DEVICE_STORAGE_KEY = 'sw_admin_device_id';
const REFRESH_STORAGE_KEY = 'sw_admin_refresh_token';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderLoginRoute() {
  return renderRouterWithProviders(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/', element: <h1>Trang chủ</h1> },
    ],
    { initialEntries: ['/login'] },
  );
}

function createAxiosError(status: number, data: unknown): AxiosError {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: 'Error',
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
    data,
  });
}

describe('ADMC-03..06: Auth feature & LoginPage', () => {
  it('ADMC-03 đăng nhập thành công trim email, gửi đúng device, chặn bấm lặp và điều hướng rời /login', async () => {
    sessionStorage.setItem(DEVICE_STORAGE_KEY, 'dev-9');

    const deferredLogin = createDeferred<Response>();
    let loginCallCount = 0;
    let receivedLoginBody: LoginRequest | null = null;
    let meAuthHeader: string | null = null;

    const loginResponse = createLoginResponse(ADMIN_ME, {
      access_token: 'acc-admin-03',
      refresh_token: 'ref-admin-03',
      device_id: 'dev-9',
    });

    server.use(
      http.post(apiUrl('/auth/login'), async ({ request }) => {
        loginCallCount += 1;
        receivedLoginBody = (await request.json()) as LoginRequest;
        return deferredLogin.promise;
      }),
      http.get(apiUrl('/auth/me'), ({ request }) => {
        meAuthHeader = request.headers.get('authorization');
        return HttpResponse.json(ADMIN_ME);
      }),
    );

    const { router, queryClient, user } = renderLoginRoute();

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toBeInTheDocument();

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/mật khẩu/i);
    const submitButton = screen.getByRole('button', { name: 'Đăng nhập' });

    expect(emailInput).toHaveAttribute('type', 'email');
    expect(emailInput).toHaveAttribute('autocomplete', 'email');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');

    await user.type(emailInput, '  admin@smartworkout.local ');
    await user.type(passwordInput, 'Demo@123');

    await user.click(submitButton);
    await waitFor(() => {
      expect(submitButton).toBeDisabled();
    });

    // Bấm lần 2 khi request đang chờ: không được gửi thêm POST /auth/login.
    await user.click(submitButton);
    expect(loginCallCount).toBe(1);

    deferredLogin.resolve(HttpResponse.json(loginResponse));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Trang chủ' })).toBeInTheDocument();

    expect(loginCallCount).toBe(1);
    expect(receivedLoginBody).toEqual({
      email: 'admin@smartworkout.local',
      password: 'Demo@123',
      device: {
        device_id: 'dev-9',
        platform: 'web',
        device_name: 'Admin web',
      },
    });
    expect(meAuthHeader).toBe('Bearer acc-admin-03');
    expect(getAccessToken()).toBe('acc-admin-03');
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBe('ref-admin-03');
    expect(sessionStorage.getItem(DEVICE_STORAGE_KEY)).toBe('dev-9');
    expect(Object.values(sessionStorage)).not.toContain('acc-admin-03');
    expect(localStorage.length).toBe(0);
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toEqual(ADMIN_ME);
  });

  it('ADMC-04 tài khoản không có quyền quản trị sẽ tự đăng xuất, xoá phiên, ở lại /login và hiện alert', async () => {
    let logoutCallCount = 0;
    let receivedLogoutBody: LogoutRequest | null = null;
    let logoutAuthHeader: string | null = null;

    const demoLoginResponse = createLoginResponse(DEMO_ME, {
      access_token: 'acc-demo-04',
      refresh_token: 'ref-demo-04',
      device_id: 'dev-demo-04',
    });

    server.use(
      http.post(apiUrl('/auth/login'), () => HttpResponse.json(demoLoginResponse)),
      http.get(apiUrl('/auth/me'), () => HttpResponse.json(DEMO_ME)),
      http.post(apiUrl('/auth/logout'), async ({ request }) => {
        logoutCallCount += 1;
        logoutAuthHeader = request.headers.get('authorization');
        receivedLogoutBody = (await request.json()) as LogoutRequest;
        return HttpResponse.json({ is_revoked: true });
      }),
    );

    const { router, queryClient, user } = renderLoginRoute();

    await user.type(screen.getByLabelText(/email/i), 'demo@smartworkout.local');
    await user.type(screen.getByLabelText(/mật khẩu/i), 'Demo@123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Tài khoản không có quyền quản trị');

    expect(logoutCallCount).toBe(1);
    expect(receivedLogoutBody).toEqual({ refresh_token: 'ref-demo-04' });
    expect(logoutAuthHeader).toBe('Bearer acc-demo-04');
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getDeviceId()).toBeNull();
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(DEVICE_STORAGE_KEY)).toBeNull();
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('ADMC-05 hiển thị đúng thông báo theo từng error.code và lỗi mạng, giữ nguyên email và không lưu token', async () => {
    const cases = [
      {
        name: '401 invalid_credentials',
        handler: () =>
          HttpResponse.json(apiError('invalid_credentials', 'raw message ignored'), { status: 401 }),
        expected: 'Email hoặc mật khẩu không đúng',
      },
      {
        name: '423 account_locked với retry_after_seconds=840',
        handler: () =>
          HttpResponse.json(
            apiError('account_locked', 'raw message ignored', [
              { field: null, code: 'retry_after_seconds', message: '840' },
            ]),
            { status: 423 },
          ),
        expected: 'Tài khoản tạm khoá. Thử lại sau 14 phút.',
      },
      {
        name: '423 account_locked không có details',
        handler: () =>
          HttpResponse.json(apiError('account_locked', 'raw message ignored', []), { status: 423 }),
        expected: 'Tài khoản đã bị khoá. Vui lòng liên hệ quản trị viên.',
      },
      {
        name: '403 account_disabled',
        handler: () =>
          HttpResponse.json(apiError('account_disabled', 'raw message ignored'), { status: 403 }),
        expected: 'Tài khoản đã bị vô hiệu hoá. Vui lòng liên hệ quản trị viên.',
      },
      {
        name: '403 email_not_verified',
        handler: () =>
          HttpResponse.json(apiError('email_not_verified', 'raw message ignored'), { status: 403 }),
        expected: 'Email chưa được xác thực.',
      },
      {
        name: 'lỗi mạng',
        handler: () => HttpResponse.error(),
        expected: 'Không kết nối được máy chủ',
      },
    ];

    const { router, user } = renderLoginRoute();
    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/mật khẩu/i);
    const submitButton = screen.getByRole('button', { name: 'Đăng nhập' });

    await user.type(emailInput, 'admin@smartworkout.local');
    await user.type(passwordInput, 'Wrong@123');

    for (const testCase of cases) {
      server.use(http.post(apiUrl('/auth/login'), testCase.handler));

      await user.click(submitButton);

      const alert = await screen.findByRole('alert');
      expect(alert, testCase.name).toHaveTextContent(testCase.expected);
      expect(emailInput, testCase.name).toHaveValue('admin@smartworkout.local');
      expect(getAccessToken(), testCase.name).toBeNull();
      expect(getRefreshToken(), testCase.name).toBeNull();
      expect(sessionStorage.length, testCase.name).toBe(0);
      expect(router.state.location.pathname, testCase.name).toBe('/login');
    }
  });

  it('ADMC-06 (a) nút Đăng nhập không bị disabled trước và validate rỗng ở client không gọi API', async () => {
    let loginCallCount = 0;
    server.use(
      http.post(apiUrl('/auth/login'), () => {
        loginCallCount += 1;
        return HttpResponse.json(createLoginResponse(ADMIN_ME));
      }),
    );

    const { router, user } = renderLoginRoute();
    const submitButton = screen.getByRole('button', { name: 'Đăng nhập' });

    expect(submitButton).not.toBeDisabled();

    await user.click(submitButton);

    expect(await screen.findByText('Vui lòng nhập email')).toBeInTheDocument();
    expect(await screen.findByText('Vui lòng nhập mật khẩu')).toBeInTheDocument();
    expect(loginCallCount).toBe(0);
    expect(router.state.location.pathname).toBe('/login');
  });

  it('ADMC-06 (b) đổ lỗi 422 validation_error vào đúng ô Email và ở lại /login', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json(
          apiError('validation_error', 'Dữ liệu không hợp lệ', [
            { field: 'email', message: 'Email sai định dạng', code: 'value_error' },
          ]),
          { status: 422 },
        ),
      ),
    );

    const { router, user } = renderLoginRoute();
    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/mật khẩu/i);

    await user.type(emailInput, 'khong-hop-le@local');
    await user.type(passwordInput, 'Demo@123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Email sai định dạng')).toBeInTheDocument();
    expect(emailInput).toHaveValue('khong-hop-le@local');
    expect(router.state.location.pathname).toBe('/login');
    expect(getAccessToken()).toBeNull();
  });

  it('getLoginErrorMessage xử lý đúng NotAdminError, validation_error và mã lỗi dự phòng', () => {
    expect(getLoginErrorMessage(new NotAdminError())).toBe('Tài khoản không có quyền quản trị');
    expect(
      getLoginErrorMessage(
        createAxiosError(422, apiError('validation_error', 'Dữ liệu sai', [])),
      ),
    ).toBeNull();
    expect(
      getLoginErrorMessage(
        createAxiosError(
          423,
          apiError('account_locked', 'Khoá', [
            { field: null, code: 'retry_after_seconds', message: '61' },
          ]),
        ),
      ),
    ).toBe('Tài khoản tạm khoá. Thử lại sau 2 phút.');
    expect(
      getLoginErrorMessage(createAxiosError(500, apiError('internal_error', 'Lỗi máy chủ'))),
    ).toBe('Lỗi máy chủ');
  });

  it('useMe chỉ gọi /auth/me khi có phiên và useLogout luôn dọn phiên dù logout API lỗi mạng', async () => {
    let meCalls = 0;
    let logoutCalls = 0;
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        meCalls += 1;
        return HttpResponse.json(ADMIN_ME);
      }),
      http.post(apiUrl('/auth/logout'), () => {
        logoutCalls += 1;
        return HttpResponse.error();
      }),
    );

    function Harness() {
      const meQuery = useMe();
      const logoutMutation = useLogout();
      return (
        <div>
          <span>{meQuery.data ? meQuery.data.email : 'no-me'}</span>
          <Button onClick={() => logoutMutation.mutate()}>Đăng xuất</Button>
        </div>
      );
    }

    // Khi chưa có phiên: useMe không gọi /auth/me.
    const firstRender = renderRouterWithProviders(
      [
        { path: '/', element: <Harness /> },
        { path: '/login', element: <h1>Đăng nhập</h1> },
      ],
      { initialEntries: ['/'] },
    );
    expect(screen.getByText('no-me')).toBeInTheDocument();
    expect(meCalls).toBe(0);
    firstRender.unmount();

    // Khi có phiên: useMe gọi /auth/me; bấm Đăng xuất khi API lỗi mạng vẫn xoá phiên và về /login.
    saveSessionTokens({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      device_id: 'dev-1',
    });

    const { router, queryClient, user } = renderRouterWithProviders(
      [
        { path: '/', element: <Harness /> },
        { path: '/login', element: <h1>Đăng nhập</h1> },
      ],
      { initialEntries: ['/'] },
    );

    expect(await screen.findByText(ADMIN_ME.email)).toBeInTheDocument();
    expect(meCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(logoutCalls).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getDeviceId()).toBeNull();
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
  });
});

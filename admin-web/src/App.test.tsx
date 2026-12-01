import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { buildAppRoutes } from '@/app/router';
import { getAccessToken, getRefreshToken, saveSessionTokens } from '@/services/api/session';
import {
  ADMIN_ME,
  DEMO_ME,
  apiError,
  apiUrl,
  createTokenPair,
  renderRouterWithProviders,
  server,
} from '@/test';
import App from './App';

const REFRESH_STORAGE_KEY = 'sw_admin_refresh_token';

describe('App & ADMC-09: Hydration và guard phiên', () => {
  it('ADMC-09 (a) tải lại trang gọi refresh trước /auth/me, lưu token mới và render AdminLayout', async () => {
    sessionStorage.setItem(REFRESH_STORAGE_KEY, 'ref-saved');
    expect(getAccessToken()).toBeNull();

    const callOrder: string[] = [];
    let meAuthHeader: string | null = null;
    let receivedRefreshBody: unknown = null;

    server.use(
      http.post(apiUrl('/auth/refresh'), async ({ request }) => {
        callOrder.push('refresh');
        receivedRefreshBody = await request.json();
        return HttpResponse.json(
          createTokenPair({
            access_token: 'acc-fresh',
            refresh_token: 'ref-next',
            device_id: 'dev-hydrated',
          }),
        );
      }),
      http.get(apiUrl('/auth/me'), ({ request }) => {
        callOrder.push('me');
        meAuthHeader = request.headers.get('authorization');
        return HttpResponse.json(ADMIN_ME);
      }),
    );

    const { router } = renderRouterWithProviders(buildAppRoutes([]), {
      initialEntries: ['/'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bảng điều khiển quản trị' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Chưa có phân hệ nào được kích hoạt.')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(router.state.location.pathname).toBe('/');

    expect(callOrder).toEqual(['refresh', 'me']);
    expect(receivedRefreshBody).toEqual({ refresh_token: 'ref-saved' });
    expect(meAuthHeader).toBe('Bearer acc-fresh');
    expect(getAccessToken()).toBe('acc-fresh');
    expect(getRefreshToken()).toBe('ref-next');
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBe('ref-next');
  });

  it('ADMC-09 (b) tải lại trang khi refresh trả 401 token_expired sẽ xoá sessionStorage, không gọi /auth/me và về /login', async () => {
    sessionStorage.setItem(REFRESH_STORAGE_KEY, 'ref-saved');
    let meCallCount = 0;

    server.use(
      http.post(apiUrl('/auth/refresh'), () =>
        HttpResponse.json(apiError('token_expired', 'Refresh token hết hạn'), { status: 401 }),
      ),
      http.get(apiUrl('/auth/me'), () => {
        meCallCount += 1;
        return HttpResponse.json(ADMIN_ME);
      }),
    );

    const { router } = renderRouterWithProviders(buildAppRoutes([]), {
      initialEntries: ['/'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Đăng nhập quản trị' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(meCallCount).toBe(0);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('mở App khi chưa có phiên chuyển về /login và không gọi /auth/me', async () => {
    let meCallCount = 0;
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        meCallCount += 1;
        return HttpResponse.json(ADMIN_ME);
      }),
    );

    window.history.pushState({}, '', '/');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Đăng nhập quản trị' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(meCallCount).toBe(0);
  });

  it('mở /login khi đã đăng nhập hợp lệ tự chuyển về /', async () => {
    saveSessionTokens({
      access_token: 'acc-valid',
      refresh_token: 'ref-valid',
      device_id: 'dev-valid',
    });

    const { router } = renderRouterWithProviders(buildAppRoutes([]), {
      initialEntries: ['/login'],
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bảng điều khiển quản trị' }),
    ).toBeInTheDocument();
  });

  it('tài khoản không có quyền quản trị mở route bảo vệ bị xoá phiên và chuyển về /login', async () => {
    saveSessionTokens({
      access_token: 'acc-demo',
      refresh_token: 'ref-demo',
      device_id: 'dev-demo',
    });
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(DEMO_ME)));

    const { router } = renderRouterWithProviders(buildAppRoutes([]), {
      initialEntries: ['/'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Đăng nhập quản trị' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
});

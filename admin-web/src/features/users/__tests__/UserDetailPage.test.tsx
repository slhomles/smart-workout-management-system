/** Kiểm thử trang UserDetailPage: hiển thị hồ sơ, 404, 403, loading và lỗi (ADMU-11, ADMU-12). */
import { screen } from '@testing-library/react';
import dayjs from 'dayjs';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ADMIN_ME, apiError, renderRouterWithProviders, server } from '@/test';
import { UserDetailPage } from '../pages/UserDetailPage';
import {
  createUserDetailHandler,
  createUserFixture,
  DEMO_USER_ID,
  setupAuthenticatedSession,
} from './handlers';

function renderUserDetailPage(userId: string = DEMO_USER_ID) {
  return renderRouterWithProviders(
    [
      { path: '/users/:userId', element: <UserDetailPage /> },
      { path: '/users', element: <div>Danh sách người dùng</div> },
    ],
    { initialEntries: [`/users/${userId}`] },
  );
}

describe('UserDetailPage — hồ sơ chi tiết và trạng thái trang', () => {
  it('ADMU-11 hiển thị đúng h1 email, breadcrumb, hồ sơ, StatusTag và 3 checkbox vai trò', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const demoUser = createUserFixture({
      id: DEMO_USER_ID,
      email: 'demo@smartworkout.local',
      display_name: 'An',
      full_name: 'Nguyễn Văn An',
      locale: 'vi-VN',
      timezone: 'Asia/Ho_Chi_Minh',
      unit_system: 'metric',
      status: 'active',
      locked_until: null,
      email_verified_at: '2026-09-28T08:40:00Z',
      created_at: '2026-09-28T08:30:00Z',
      roles: ['user'],
    });
    server.use(createUserDetailHandler(demoUser));

    renderUserDetailPage(DEMO_USER_ID);

    const h1Headings = await screen.findAllByRole('heading', { level: 1 });
    expect(h1Headings).toHaveLength(1);
    expect(h1Headings[0]).toHaveTextContent('demo@smartworkout.local');

    const breadcrumbUsersLink = screen.getByRole('link', { name: 'Người dùng' });
    expect(breadcrumbUsersLink).toHaveAttribute('href', '/users');

    expect(screen.getByRole('heading', { level: 2, name: 'Hồ sơ' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Vai trò' })).toBeInTheDocument();

    expect(screen.getByText('An')).toBeInTheDocument();
    expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument();
    expect(screen.getByText('vi-VN')).toBeInTheDocument();
    expect(screen.getByText('Asia/Ho_Chi_Minh')).toBeInTheDocument();
    expect(screen.getByText('Đang hoạt động')).toBeInTheDocument();
    expect(
      screen.getByText(dayjs(demoUser.created_at).format('DD/MM/YYYY HH:mm')),
    ).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();

    const userCheckbox = screen.getByRole('checkbox', { name: 'Người dùng' });
    const editorCheckbox = screen.getByRole('checkbox', { name: 'Biên tập viên' });
    const adminCheckbox = screen.getByRole('checkbox', { name: 'Quản trị viên' });

    expect(userCheckbox).toBeChecked();
    expect(editorCheckbox).not.toBeChecked();
    expect(adminCheckbox).not.toBeChecked();
  });

  it('ADMU-12 hiển thị Không tìm thấy người dùng, link quay lại /users và ẩn khối Vai trò khi 404', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUserDetailHandler(() =>
        HttpResponse.json(apiError('user_not_found', 'User not found'), { status: 404 }),
      ),
    );

    renderUserDetailPage('5eed0000-0000-4000-8000-000000000099');

    expect(await screen.findByText('Không tìm thấy người dùng')).toBeInTheDocument();
    const backLink = screen.getByRole('link', { name: 'Quay lại danh sách' });
    expect(backLink).toHaveAttribute('href', '/users');

    expect(screen.queryByRole('heading', { level: 2, name: 'Vai trò' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Người dùng' })).toBeNull();
  });

  it('hiển thị trạng thái đang tải khi chờ GET /users/:userId', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    let resolvePending!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve;
    });

    server.use(
      createUserDetailHandler(async () => {
        await pendingPromise;
        return HttpResponse.json(createUserFixture());
      }),
    );

    const { container } = renderUserDetailPage(DEMO_USER_ID);

    const loadingIndicator =
      container.querySelector('[aria-busy="true"]') ?? container.querySelector('.ant-skeleton');
    expect(loadingIndicator).not.toBeNull();

    resolvePending();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'demo@smartworkout.local',
    );
  });

  it('hiển thị trang 403 khi GET /users/:userId trả permission_denied', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUserDetailHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Forbidden'), { status: 403 }),
      ),
    );

    renderUserDetailPage(DEMO_USER_ID);

    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('hiển thị ErrorState và gọi lại GET /users/:userId khi bấm Thử lại sau lỗi 500', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    let requestCount = 0;

    server.use(
      createUserDetailHandler(() => {
        requestCount += 1;
        if (requestCount === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi máy chủ'), { status: 500 });
        }
        return HttpResponse.json(createUserFixture());
      }),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const retryButton = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(requestCount).toBe(1);

    await user.click(retryButton);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'demo@smartworkout.local',
    );
    expect(requestCount).toBe(2);
  });
});

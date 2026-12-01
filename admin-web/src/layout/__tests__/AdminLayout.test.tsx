import {
  AuditOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  RobotOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { FeatureDef } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { PageHeader } from '@/components/common';
import { ME_QUERY_KEY } from '@/features/auth/hooks';
import {
  findSelectedMenuKey,
  getFirstAllowedPath,
  getRoleLabel,
} from '@/layout/menu-utils';
import { getAccessToken, getRefreshToken, saveSessionTokens } from '@/services/api/session';
import {
  ADMIN_ME,
  EDITOR_ME,
  apiUrl,
  createTestQueryClient,
  renderRouterWithProviders,
  server,
} from '@/test';
import type { LogoutRequest } from '@/types/auth';

function DummyPage({ title }: { title: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <p>Nội dung {title}</p>
    </div>
  );
}

function createAllSixFakeFeatures(): FeatureDef[] {
  return [
    {
      key: 'dashboard',
      permission: 'system_report:read',
      menu: {
        key: 'dashboard',
        label: 'Tổng quan',
        path: '/dashboard',
        icon: <DashboardOutlined aria-hidden="true" />,
        permission: 'system_report:read',
      },
      routes: [{ path: '/dashboard', element: <DummyPage title="Tổng quan" /> }],
    },
    {
      key: 'users',
      permission: 'user:read',
      menu: {
        key: 'users',
        label: 'Người dùng',
        path: '/users',
        icon: <TeamOutlined aria-hidden="true" />,
        permission: 'user:read',
      },
      routes: [{ path: '/users', element: <DummyPage title="Người dùng" /> }],
    },
    {
      key: 'exercises',
      permission: 'exercise:update',
      menu: {
        key: 'exercises',
        label: 'Bài tập',
        path: '/exercises',
        group: 'Danh mục',
        icon: <DatabaseOutlined aria-hidden="true" />,
        permission: 'exercise:update',
      },
      routes: [{ path: '/exercises', element: <DummyPage title="Bài tập" /> }],
    },
    {
      key: 'catalog-refs',
      menu: [
        {
          key: 'equipment',
          label: 'Thiết bị',
          path: '/equipment',
          group: 'Danh mục',
          icon: <DatabaseOutlined aria-hidden="true" />,
          permission: 'equipment:manage',
        },
        {
          key: 'muscle-groups',
          label: 'Nhóm cơ',
          path: '/muscle-groups',
          group: 'Danh mục',
          icon: <DatabaseOutlined aria-hidden="true" />,
          permission: 'muscle_group:manage',
        },
        {
          key: 'plan-templates',
          label: 'Giáo án mẫu',
          path: '/plan-templates',
          group: 'Danh mục',
          icon: <DatabaseOutlined aria-hidden="true" />,
          permission: 'plan_template:manage',
        },
      ],
      routes: [
        {
          path: '/equipment',
          permission: 'equipment:manage',
          element: <DummyPage title="Thiết bị" />,
        },
        {
          path: '/muscle-groups',
          permission: 'muscle_group:manage',
          element: <DummyPage title="Nhóm cơ" />,
        },
        {
          path: '/plan-templates',
          permission: 'plan_template:manage',
          element: <DummyPage title="Giáo án mẫu" />,
        },
      ],
    },
    {
      key: 'ai-monitor',
      permission: 'ai_job:read',
      menu: {
        key: 'ai-monitor',
        label: 'Giám sát AI',
        path: '/ai-jobs',
        icon: <RobotOutlined aria-hidden="true" />,
        permission: 'ai_job:read',
      },
      routes: [{ path: '/ai-jobs', element: <DummyPage title="Giám sát AI" /> }],
    },
    {
      key: 'audit-log',
      permission: 'audit_log:read',
      menu: {
        key: 'audit-log',
        label: 'Nhật ký',
        path: '/audit-logs',
        icon: <AuditOutlined aria-hidden="true" />,
        permission: 'audit_log:read',
      },
      routes: [{ path: '/audit-logs', element: <DummyPage title="Nhật ký" /> }],
    },
  ];
}

describe('ADMC-10, ADMC-11, ADMC-13: AdminLayout', () => {
  it('ADMC-10 (a) nút Đăng xuất nằm trong header tách khỏi nav, gọi /auth/logout và dọn sạch phiên khi 200', async () => {
    saveSessionTokens({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      device_id: 'dev-1',
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(ME_QUERY_KEY, ADMIN_ME);

    let receivedLogoutBody: LogoutRequest | null = null;
    server.use(
      http.post(apiUrl('/auth/logout'), async ({ request }) => {
        receivedLogoutBody = (await request.json()) as LogoutRequest;
        return HttpResponse.json({ is_revoked: true });
      }),
    );

    const { router, user } = renderRouterWithProviders(buildAppRoutes([]), {
      initialEntries: ['/'],
      queryClient,
    });

    await screen.findByRole('heading', { level: 1, name: 'Bảng điều khiển quản trị' });

    const nav = screen.getByRole('navigation');
    expect(within(nav).queryByRole('button', { name: 'Đăng xuất' })).toBeNull();

    const banner = screen.getByRole('banner');
    const logoutButton = within(banner).getByRole('button', { name: 'Đăng xuất' });

    await user.click(logoutButton);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(receivedLogoutBody).toEqual({ refresh_token: 'ref-1' });
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
  });

  it('ADMC-10 (b) bấm Đăng xuất khi POST /auth/logout lỗi mạng vẫn xoá phiên, xoá cache và về /login', async () => {
    saveSessionTokens({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      device_id: 'dev-1',
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(ME_QUERY_KEY, ADMIN_ME);

    let receivedLogoutBody: LogoutRequest | null = null;
    server.use(
      http.post(apiUrl('/auth/logout'), async ({ request }) => {
        receivedLogoutBody = (await request.json()) as LogoutRequest;
        return HttpResponse.error();
      }),
    );

    const { router, user } = renderRouterWithProviders(buildAppRoutes([]), {
      initialEntries: ['/'],
      queryClient,
    });

    await screen.findByRole('heading', { level: 1, name: 'Bảng điều khiển quản trị' });
    const banner = screen.getByRole('banner');
    await user.click(within(banner).getByRole('button', { name: 'Đăng xuất' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(receivedLogoutBody).toEqual({ refresh_token: 'ref-1' });
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
  });

  it('ADMC-11 lọc menu theo quyền của admin và editor, đồng thời chuyển hướng / tới mục đầu tiên được phép', async () => {
    const fakeFeatures = createAllSixFakeFeatures();

    // 1) Admin thấy đủ 6 phân hệ (gồm nhóm Danh mục có 4 mục con) và `/` → `/dashboard`.
    saveSessionTokens({
      access_token: 'acc-admin',
      refresh_token: 'ref-admin',
      device_id: 'dev-admin',
    });
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(ADMIN_ME)));

    const adminView = renderRouterWithProviders(buildAppRoutes(fakeFeatures), {
      initialEntries: ['/'],
    });

    await waitFor(() => {
      expect(adminView.router.state.location.pathname).toBe('/dashboard');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tổng quan' }),
    ).toBeInTheDocument();

    const adminNav = screen.getByRole('navigation');
    for (const label of [
      'Tổng quan',
      'Người dùng',
      'Danh mục',
      'Bài tập',
      'Thiết bị',
      'Nhóm cơ',
      'Giáo án mẫu',
      'Giám sát AI',
      'Nhật ký',
    ]) {
      expect(within(adminNav).getByText(label), `admin menu: ${label}`).toBeInTheDocument();
    }
    adminView.unmount();

    // 2) Editor chỉ thấy nhóm Danh mục (4 mục con), ẩn các mục admin, và `/` → `/exercises`.
    saveSessionTokens({
      access_token: 'acc-editor',
      refresh_token: 'ref-editor',
      device_id: 'dev-editor',
    });
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(EDITOR_ME)));

    const editorView = renderRouterWithProviders(buildAppRoutes(fakeFeatures), {
      initialEntries: ['/'],
    });

    await waitFor(() => {
      expect(editorView.router.state.location.pathname).toBe('/exercises');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bài tập' }),
    ).toBeInTheDocument();

    const editorNav = screen.getByRole('navigation');
    for (const visibleLabel of ['Danh mục', 'Bài tập', 'Thiết bị', 'Nhóm cơ', 'Giáo án mẫu']) {
      expect(within(editorNav).getByText(visibleLabel), `editor visible: ${visibleLabel}`).toBeInTheDocument();
    }
    for (const hiddenLabel of ['Tổng quan', 'Người dùng', 'Giám sát AI', 'Nhật ký']) {
      expect(within(editorNav).queryByText(hiddenLabel), `editor hidden: ${hiddenLabel}`).toBeNull();
    }
  });

  it('ADMC-13 trợ năng: liên kết bỏ qua, tên/vai trò, nút icon aria-label, đổi chế độ tối và focus h1 khi đổi route', async () => {
    const twoFeatures = createAllSixFakeFeatures().slice(0, 2);
    saveSessionTokens({
      access_token: 'acc-admin',
      refresh_token: 'ref-admin',
      device_id: 'dev-admin',
    });
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(ADMIN_ME)));

    const { router, user } = renderRouterWithProviders(buildAppRoutes(twoFeatures), {
      initialEntries: ['/dashboard'],
      initialThemeMode: 'light',
    });

    const firstHeading = await screen.findByRole('heading', { level: 1, name: 'Tổng quan' });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(firstHeading).toBeInTheDocument();

    // Liên kết bỏ qua trỏ tới #main-content của thẻ <main>.
    const skipLink = screen.getByRole('link', { name: 'Bỏ qua đến nội dung chính' });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');

    // Hiển thị tên "Admin" và vai trò "Quản trị viên".
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Admin')).toBeInTheDocument();
    expect(within(header).getByText('Quản trị viên')).toBeInTheDocument();

    // Nút thu gọn sidebar tìm qua aria-label và cập nhật nhãn khi bấm.
    const collapseButton = screen.getByRole('button', { name: 'Thu gọn thanh điều hướng' });
    await user.click(collapseButton);
    expect(
      screen.getByRole('button', { name: 'Mở rộng thanh điều hướng' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mở rộng thanh điều hướng' }));

    // Nút đổi chế độ tối tìm qua aria-label và cập nhật trạng thái/nhãn sau khi bấm.
    const darkModeButton = screen.getByRole('button', { name: 'Chuyển sang chế độ tối' });
    expect(darkModeButton).toHaveAttribute('aria-pressed', 'false');
    await user.click(darkModeButton);

    const lightModeButton = screen.getByRole('button', { name: 'Chuyển sang chế độ sáng' });
    expect(lightModeButton).toHaveAttribute('aria-pressed', 'true');

    // Chuyển từ route 1 (/dashboard) sang route 2 (/users) và kiểm tra focus vào h1 trang mới.
    const nav = screen.getByRole('navigation');
    await user.click(within(nav).getByText('Người dùng'));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/users');
    });
    const secondHeading = await screen.findByRole('heading', { level: 1, name: 'Người dùng' });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await waitFor(() => {
      expect(document.activeElement).toBe(secondHeading);
    });
  });

  it('menu-utils xử lý nhãn vai trò biên, prefix path và tập quyền rỗng', () => {
    expect(getRoleLabel(['admin'])).toBe('Quản trị viên');
    expect(getRoleLabel(['content_editor'])).toBe('Biên tập nội dung');
    expect(getRoleLabel(['user'])).toBe('Người dùng');
    expect(getRoleLabel(['custom_role'])).toBe('custom_role');
    expect(getRoleLabel([])).toBe('');

    const fakeFeatures = createAllSixFakeFeatures();
    expect(getFirstAllowedPath(fakeFeatures, [])).toBeNull();
    expect(getFirstAllowedPath([], ['user:read'])).toBeNull();

    const items = [
      {
        key: 'users',
        label: 'Người dùng',
        path: '/users',
        icon: null,
        permission: 'user:read',
      },
      {
        key: 'users-detail',
        label: 'Chi tiết',
        path: '/users/detail',
        icon: null,
        permission: 'user:read',
      },
    ];
    expect(findSelectedMenuKey(items, '/users/123')).toBe('/users');
    expect(findSelectedMenuKey(items, '/users/detail/edit')).toBe('/users/detail');
    expect(findSelectedMenuKey(items, '/other')).toBeNull();
  });
});

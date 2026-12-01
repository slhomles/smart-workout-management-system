import { DatabaseOutlined, TeamOutlined } from '@ant-design/icons';
import { screen, waitFor } from '@testing-library/react';
import { Button } from 'antd';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { FeatureDef } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { PageHeader, RequirePermission } from '@/components/common';
import { ME_QUERY_KEY } from '@/features/auth/hooks';
import { saveSessionTokens } from '@/services/api/session';
import {
  EDITOR_ME,
  apiUrl,
  createTestQueryClient,
  renderRouterWithProviders,
  renderWithProviders,
  server,
} from '@/test';

function createRouterTestFeatures(): FeatureDef[] {
  return [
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
      routes: [
        {
          path: '/users',
          element: <PageHeader title="Quản lý người dùng" />,
        },
      ],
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
      routes: [
        {
          path: '/exercises',
          element: <PageHeader title="Danh sách bài tập" />,
        },
      ],
    },
  ];
}

describe('ADMC-12: RequirePermission, /403 và /404', () => {
  it('ADMC-12 (a) và (c) RequirePermission hiển thị nội dung khi có quyền và ẩn hoàn toàn khi fallback={null}', () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(ME_QUERY_KEY, EDITOR_ME);

    renderWithProviders(
      <div>
        <RequirePermission permission="exercise:update">
          <p>Nội dung chỉnh sửa bài tập</p>
        </RequirePermission>
        <RequirePermission permission="user:delete" fallback={null}>
          <Button danger>Xoá</Button>
        </RequirePermission>
        <RequirePermission anyOf={['user:read', 'equipment:manage']}>
          <p>Nội dung anyOf hợp lệ</p>
        </RequirePermission>
      </div>,
      { queryClient },
    );

    expect(screen.getByText('Nội dung chỉnh sửa bài tập')).toBeInTheDocument();
    expect(screen.getByText('Nội dung anyOf hợp lệ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xoá' })).toBeNull();
  });

  it('ADMC-12 (b) editor mở thẳng /users hiện trang 403 đúng tiêu đề, thông báo và nút Về trang chủ', async () => {
    saveSessionTokens({
      access_token: 'acc-editor',
      refresh_token: 'ref-editor',
      device_id: 'dev-editor',
    });
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(EDITOR_ME)));

    const { router, user } = renderRouterWithProviders(
      buildAppRoutes(createRouterTestFeatures()),
      { initialEntries: ['/users'] },
    );

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Không có quyền truy cập',
    });
    expect(heading).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();

    const homeButton = screen.getByRole('button', { name: 'Về trang chủ' });
    await user.click(homeButton);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/exercises');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Danh sách bài tập' }),
    ).toBeInTheDocument();
  });

  it('ADMC-12 (d) mở route không tồn tại /duong-dan-la hiện trang 404 có đúng 1 h1 và nút Về trang chủ', async () => {
    saveSessionTokens({
      access_token: 'acc-editor',
      refresh_token: 'ref-editor',
      device_id: 'dev-editor',
    });
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(EDITOR_ME)));

    const { router, user } = renderRouterWithProviders(
      buildAppRoutes(createRouterTestFeatures()),
      { initialEntries: ['/duong-dan-la'] },
    );

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Không tìm thấy trang',
    });
    expect(heading).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Về trang chủ' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/exercises');
    });
  });
});

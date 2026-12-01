/** Kiểm thử đăng ký feature users, menu theo quyền và bảo vệ route (ADMU-01, ADMU-09). */
import { screen } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { features } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { getAllowedMenuItems } from '@/layout/menu-utils';
import { ADMIN_ME, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { usersFeature } from '../index';
import {
  createUserDetailHandler,
  createUserFixture,
  createUserPage,
  createUsersHandler,
  DEMO_USER_ID,
  setupAuthenticatedSession,
} from './handlers';

const EXERCISE_UPDATE_ONLY_ME = {
  ...EDITOR_ME,
  permissions: ['exercise:update'],
};

describe('usersFeature — khai báo registry, menu và phân quyền route', () => {
  it('ADMU-01 khai báo usersFeature đúng khoá, quyền, menu, route và có trong registry features', () => {
    expect(usersFeature.key).toBe('users');
    expect(usersFeature.permission).toBe('user:read');

    expect(Array.isArray(usersFeature.menu)).toBe(false);
    const menu = Array.isArray(usersFeature.menu) ? usersFeature.menu[0] : usersFeature.menu;
    expect(menu).toMatchObject({
      key: 'users',
      label: 'Người dùng',
      path: '/users',
      permission: 'user:read',
    });
    expect(menu.group).toBeUndefined();
    expect(menu.icon).toBeTruthy();

    const listRoute = usersFeature.routes.find((route) => route.path === '/users');
    expect(listRoute).toBeDefined();
    expect(listRoute?.permission).toBe('user:read');
    expect(listRoute?.element).toBeTruthy();

    const detailRoute = usersFeature.routes.find((route) => route.path === '/users/:userId');
    expect(detailRoute).toBeDefined();
    expect(detailRoute?.permission).toBe('user:read');
    expect(detailRoute?.element).toBeTruthy();

    expect(features).toContain(usersFeature);
  });

  it('ADMU-09 mở /users khi phiên chỉ có quyền exercise:update hiện 403 và không gọi GET /users', async () => {
    setupAuthenticatedSession(EXERCISE_UPDATE_ONLY_ME);
    const usersListSpy = vi.fn();
    server.use(
      createUsersHandler(() => {
        usersListSpy();
        return HttpResponse.json(createUserPage());
      }),
    );

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/users'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(usersListSpy).toHaveBeenCalledTimes(0);
  });

  it('mở /users/:userId khi thiếu quyền user:read hiện 403 và không gọi GET /users/:id', async () => {
    setupAuthenticatedSession(EXERCISE_UPDATE_ONLY_ME);
    const userDetailSpy = vi.fn();
    server.use(
      createUserDetailHandler(() => {
        userDetailSpy();
        return HttpResponse.json(createUserFixture());
      }),
    );

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: [`/users/${DEMO_USER_ID}`],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(userDetailSpy).toHaveBeenCalledTimes(0);
  });

  it('getAllowedMenuItems chỉ trả mục /users khi người dùng có quyền user:read', () => {
    const adminItems = getAllowedMenuItems([usersFeature], ADMIN_ME.permissions);
    expect(adminItems).toHaveLength(1);
    expect(adminItems.map((item) => item.path)).toContain('/users');

    const limitedItems = getAllowedMenuItems([usersFeature], EXERCISE_UPDATE_ONLY_ME.permissions);
    expect(limitedItems).toHaveLength(0);
    expect(limitedItems.map((item) => item.path)).not.toContain('/users');
  });
});

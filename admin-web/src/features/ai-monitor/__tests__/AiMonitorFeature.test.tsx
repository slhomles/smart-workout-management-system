/** Kiểm thử đăng ký feature ai-monitor, menu theo quyền và bảo vệ route (AIM-01, AIM-02, AIM-03). */
import { screen } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { features } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { getAllowedMenuItems } from '@/layout/menu-utils';
import { ADMIN_ME, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { aiMonitorFeature } from '../index';
import {
  createJobsHandler,
  createJobsPage,
  setupAuthenticatedSession,
} from './handlers';

describe('aiMonitorFeature — khai báo registry, menu và phân quyền route', () => {
  it('AIM-01 khai báo aiMonitorFeature đúng khoá, quyền, menu, route và có trong registry features', () => {
    expect(aiMonitorFeature.key).toBe('ai-monitor');
    expect(aiMonitorFeature.permission).toBe('ai_job:read');

    expect(Array.isArray(aiMonitorFeature.menu)).toBe(false);
    const menu = Array.isArray(aiMonitorFeature.menu)
      ? aiMonitorFeature.menu[0]
      : aiMonitorFeature.menu;
    expect(menu).toMatchObject({
      key: 'ai-monitor',
      label: 'Giám sát AI',
      path: '/ai-monitor',
      permission: 'ai_job:read',
    });
    expect(menu.group).toBeUndefined();
    expect(menu.icon).toBeTruthy();

    const monitorRoute = aiMonitorFeature.routes.find((route) => route.path === '/ai-monitor');
    expect(monitorRoute).toBeDefined();
    expect(monitorRoute?.permission).toBe('ai_job:read');
    expect(monitorRoute?.element).toBeTruthy();

    expect(features).toContain(aiMonitorFeature);
  });

  it('AIM-02 getAllowedMenuItems chỉ trả mục /ai-monitor khi người dùng có quyền ai_job:read', () => {
    const adminItems = getAllowedMenuItems([aiMonitorFeature], ADMIN_ME.permissions);
    expect(adminItems).toHaveLength(1);
    expect(adminItems.map((item) => item.path)).toContain('/ai-monitor');

    const editorItems = getAllowedMenuItems([aiMonitorFeature], EDITOR_ME.permissions);
    expect(editorItems).toHaveLength(0);
    expect(editorItems.map((item) => item.path)).not.toContain('/ai-monitor');
  });

  it('AIM-03 mở route /ai-monitor khi thiếu quyền hiện trang 403 và không gọi GET /ai/video-jobs', async () => {
    setupAuthenticatedSession(EDITOR_ME);
    const jobsSpy = vi.fn();
    server.use(
      createJobsHandler(() => {
        jobsSpy();
        return HttpResponse.json(createJobsPage());
      }),
    );

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/ai-monitor'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(jobsSpy).toHaveBeenCalledTimes(0);
  });
});

/** Kiểm thử đăng ký feature audit-log, menu theo quyền và bảo vệ route (ADAL-01, ADAL-02, ADAL-03). */
import { screen } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { features } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { getAllowedMenuItems } from '@/layout/menu-utils';
import { ADMIN_ME, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { auditLogFeature } from '../index';
import {
  createAuditLogPage,
  createAuditLogsHandler,
  setupAuthenticatedSession,
} from './handlers';

describe('auditLogFeature — khai báo registry, menu và phân quyền route', () => {
  it('ADAL-01 khai báo auditLogFeature đúng khoá, quyền, menu, route và có trong registry features', () => {
    expect(auditLogFeature.key).toBe('audit-log');
    expect(auditLogFeature.permission).toBe('audit_log:read');

    expect(Array.isArray(auditLogFeature.menu)).toBe(false);
    const menu = Array.isArray(auditLogFeature.menu)
      ? auditLogFeature.menu[0]
      : auditLogFeature.menu;
    expect(menu).toMatchObject({
      key: 'audit-log',
      label: 'Nhật ký',
      path: '/audit-logs',
      permission: 'audit_log:read',
    });
    expect(menu.group).toBeUndefined();
    expect(menu.icon).toBeTruthy();

    const auditRoute = auditLogFeature.routes.find((route) => route.path === '/audit-logs');
    expect(auditRoute).toBeDefined();
    expect(auditRoute?.permission).toBe('audit_log:read');
    expect(auditRoute?.element).toBeTruthy();

    expect(features).toContain(auditLogFeature);
  });

  it('ADAL-02 getAllowedMenuItems chỉ trả mục /audit-logs khi người dùng có quyền audit_log:read', () => {
    const adminItems = getAllowedMenuItems([auditLogFeature], ADMIN_ME.permissions);
    expect(adminItems).toHaveLength(1);
    expect(adminItems.map((item) => item.path)).toContain('/audit-logs');

    const editorItems = getAllowedMenuItems([auditLogFeature], EDITOR_ME.permissions);
    expect(editorItems).toHaveLength(0);
    expect(editorItems.map((item) => item.path)).not.toContain('/audit-logs');
  });

  it('ADAL-03 mở route /audit-logs khi thiếu quyền hiện trang 403 và không gọi GET /audit-logs', async () => {
    setupAuthenticatedSession(EDITOR_ME);
    const auditLogsSpy = vi.fn();
    server.use(
      createAuditLogsHandler(() => {
        auditLogsSpy();
        return HttpResponse.json(createAuditLogPage());
      }),
    );

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/audit-logs'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(auditLogsSpy).toHaveBeenCalledTimes(0);
  });
});

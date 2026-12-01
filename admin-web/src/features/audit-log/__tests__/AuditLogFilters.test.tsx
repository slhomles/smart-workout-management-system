/** Integration tests cho thanh bộ lọc AuditLogFilters và đồng bộ URL (ADAL-10 đến ADAL-14). */
import { cleanup, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_ME, renderRouterWithProviders, server } from '@/test';
import { AuditLogPage } from '../pages/AuditLogPage';
import {
  createAuditLogFixture,
  createAuditLogPage,
  createAuditLogsHandler,
  createUserOptionFixture,
  createUsersHandler,
  createUsersPage,
  setupAuthenticatedSession,
} from './handlers';

const ADMIN_ID = '5eed0000-0000-4000-8000-000000000001';

function renderAuditLogRoute(initialEntry = '/audit-logs') {
  return renderRouterWithProviders([{ path: '/audit-logs', element: <AuditLogPage /> }], {
    initialEntries: [initialEntry],
  });
}

describe('AuditLogPage — thanh bộ lọc đồng bộ URL (ADAL-10 đến ADAL-14)', () => {
  it('ADAL-10 đọc đủ bộ lọc từ URL, gửi đúng query API và hiển thị giá trị trên các ô lọc', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    server.use(
      createAuditLogsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createAuditLogPage([createAuditLogFixture()]));
      }),
    );

    renderAuditLogRoute(
      `/audit-logs?actor_user_id=${ADMIN_ID}&action=user.lock&resource_type=user&from=2026-11-01&to=2026-11-10`,
    );

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(1);
    });

    const params = new URL(requestedUrls[0]).searchParams;
    expect(params.get('actor_user_id')).toBe(ADMIN_ID);
    expect(params.get('action')).toBe('user.lock');
    expect(params.get('resource_type')).toBe('user');
    expect(params.get('from')).toBe('2026-11-01T00:00:00+07:00');
    expect(params.get('to')).toBe('2026-11-11T00:00:00+07:00');
    expect(params.get('limit')).toBe('20');
    expect(params.get('sort')).toBeNull();

    const actionSelect = screen.getByLabelText('Hành động').closest('.ant-select');
    expect(actionSelect).not.toBeNull();
    expect(actionSelect).toHaveTextContent('Khoá tài khoản');

    const resourceSelect = screen.getByLabelText('Loại tài nguyên').closest('.ant-select');
    expect(resourceSelect).not.toBeNull();
    expect(resourceSelect).toHaveTextContent('Người dùng');

    expect(screen.getByPlaceholderText('Từ ngày')).toHaveValue('01/11/2026');
    expect(screen.getByPlaceholderText('Đến ngày')).toHaveValue('10/11/2026');
  });

  it('ADAL-11 đổi bộ lọc khi đang ở trang 2 đưa về trang đầu không còn cursor và Xoá bộ lọc dọn sạch URL', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    const page1Row = createAuditLogFixture({ id: 123, action: 'user.lock' });
    const page2Row = createAuditLogFixture({ id: 124, action: 'exercise.publish' });
    const unlockRow = createAuditLogFixture({ id: 125, action: 'user.unlock' });

    server.use(
      createAuditLogsHandler(({ request }) => {
        requestedUrls.push(request.url);
        const searchParams = new URL(request.url).searchParams;
        if (searchParams.get('action') === 'user.unlock') {
          return HttpResponse.json(createAuditLogPage([unlockRow]));
        }
        if (searchParams.get('cursor') === 'c2') {
          return HttpResponse.json(
            createAuditLogPage([page2Row], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createAuditLogPage([page1Row], { next_cursor: 'c2', has_more: true }),
        );
      }),
    );

    const { router, user } = renderAuditLogRoute('/audit-logs');

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Trang sau/ }));

    expect(await screen.findByText('Xuất bản bài tập')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(2);
    expect(new URL(requestedUrls[1]).searchParams.get('cursor')).toBe('c2');

    const actionInput = screen.getByLabelText('Hành động');
    await user.click(actionInput);
    const unlockOption = await screen.findByText(/Mở khoá tài khoản/);
    await user.click(unlockOption);

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('action')).toBe('user.unlock');
    });

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
    });
    const filteredParams = new URL(requestedUrls[2]).searchParams;
    expect(filteredParams.get('action')).toBe('user.unlock');
    expect(filteredParams.get('cursor')).toBeNull();
    expect(filteredParams.get('sort')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('action')).toBeNull();
      expect(locationParams.get('actor_user_id')).toBeNull();
      expect(locationParams.get('resource_type')).toBeNull();
      expect(locationParams.get('from')).toBeNull();
      expect(locationParams.get('to')).toBeNull();
    });

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(4);
    });
    const clearedParams = new URL(requestedUrls[3]).searchParams;
    expect(clearedParams.get('action')).toBeNull();
    expect(clearedParams.get('actor_user_id')).toBeNull();
    expect(clearedParams.get('resource_type')).toBeNull();
    expect(clearedParams.get('from')).toBeNull();
    expect(clearedParams.get('to')).toBeNull();
    expect(clearedParams.get('cursor')).toBeNull();
  });

  it('ADAL-12 gõ từ khoá vào ô Người làm gọi GET /users có debounce và chọn cập nhật URL cùng request audit-logs', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const userRequestUrls: string[] = [];
    const auditLogRequestUrls: string[] = [];

    server.use(
      createUsersHandler(({ request }) => {
        userRequestUrls.push(request.url);
        return HttpResponse.json(
          createUsersPage([
            createUserOptionFixture(),
            createUserOptionFixture({
              id: '5eed0000-0000-4000-8000-000000000011',
              email: 'pending@smartworkout.local',
              display_name: null,
            }),
          ]),
        );
      }),
      createAuditLogsHandler(({ request }) => {
        auditLogRequestUrls.push(request.url);
        return HttpResponse.json(createAuditLogPage([createAuditLogFixture()]));
      }),
    );

    const { router, user } = renderAuditLogRoute('/audit-logs');

    const actorInput = await screen.findByLabelText('Người làm');
    await user.click(actorInput);
    await user.type(actorInput, 'adm');

    await waitFor(
      () => {
        expect(userRequestUrls.length).toBeGreaterThanOrEqual(1);
      },
      { timeout: 2000 },
    );

    const lastUserParams = new URL(userRequestUrls[userRequestUrls.length - 1]).searchParams;
    expect(lastUserParams.get('q')).toBe('adm');
    expect(lastUserParams.get('limit')).toBe('20');

    const adminOption = await screen.findByText('Admin (admin@smartworkout.local)', undefined, {
      timeout: 2000,
    });
    expect(screen.getByText('pending@smartworkout.local')).toBeInTheDocument();
    await user.click(adminOption);

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('actor_user_id')).toBe(ADMIN_ID);
    });

    await waitFor(() => {
      const hasFilteredAuditCall = auditLogRequestUrls.some(
        (url) => new URL(url).searchParams.get('actor_user_id') === ADMIN_ID,
      );
      expect(hasFilteredAuditCall).toBe(true);
    });
  });

  it('ADAL-13 ẩn ô Người làm và không gọi GET /users khi người dùng thiếu quyền user:read', async () => {
    const meWithoutUserRead = {
      ...ADMIN_ME,
      permissions: ADMIN_ME.permissions.filter((permission) => permission !== 'user:read'),
    };
    setupAuthenticatedSession(meWithoutUserRead);

    const usersSpy = vi.fn();
    server.use(
      createUsersHandler(() => {
        usersSpy();
        return HttpResponse.json(createUsersPage());
      }),
      createAuditLogsHandler(createAuditLogPage([createAuditLogFixture()])),
    );

    renderAuditLogRoute('/audit-logs');

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();
    expect(screen.queryByLabelText('Người làm')).toBeNull();
    expect(screen.getByLabelText('Hành động')).toBeInTheDocument();
    expect(screen.getByLabelText('Loại tài nguyên')).toBeInTheDocument();
    expect(screen.getByLabelText('Khoảng ngày')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeInTheDocument();
    expect(usersSpy).toHaveBeenCalledTimes(0);
  });

  it('ADAL-14 hiển thị Alert Khoảng ngày không hợp lệ và không gọi GET /audit-logs khi khoảng ngày trên URL sai', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const auditLogsSpy = vi.fn();

    server.use(
      createAuditLogsHandler(() => {
        auditLogsSpy();
        return HttpResponse.json(createAuditLogPage());
      }),
    );

    renderAuditLogRoute('/audit-logs?from=2026-11-10&to=2026-11-01');

    const reversedAlert = await screen.findByRole('alert');
    expect(reversedAlert).toHaveTextContent('Khoảng ngày không hợp lệ');
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeInTheDocument();
    expect(auditLogsSpy).toHaveBeenCalledTimes(0);

    cleanup();

    renderAuditLogRoute('/audit-logs?from=2026-13-01');

    const invalidDateAlert = await screen.findByRole('alert');
    expect(invalidDateAlert).toHaveTextContent('Khoảng ngày không hợp lệ');
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeInTheDocument();
    expect(auditLogsSpy).toHaveBeenCalledTimes(0);
  });
});

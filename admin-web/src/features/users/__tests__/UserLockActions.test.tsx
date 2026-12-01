/** Kiểm thử nút khoá và mở khoá tài khoản trên UserDetailPage (ADMU-17..ADMU-21). */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ADMIN_ME, apiError, apiUrl, renderRouterWithProviders, server } from '@/test';
import { UserDetailPage } from '../pages/UserDetailPage';
import {
  ADMIN_USER_ID,
  createLockUserHandler,
  createUnlockUserHandler,
  createUserDetailHandler,
  createUserFixture,
  DEMO_USER_ID,
  DISABLED_USER_ID,
  LOCKED_USER_ID,
  PENDING_USER_ID,
  setupAuthenticatedSession,
} from './handlers';

function renderUserDetailPage(userId: string = DEMO_USER_ID) {
  return renderRouterWithProviders(
    [{ path: '/users/:userId', element: <UserDetailPage /> }],
    { initialEntries: [`/users/${userId}`] },
  );
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('UserLockActions — khoá, mở khoá, chống bấm kép, lỗi 409 và phân quyền', () => {
  it('ADMU-17 hiện nút Khoá tài khoản màu danger, mở dialog chứa email + hậu quả, giữ focus và Esc đóng không gọi POST /lock', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    let lockCount = 0;

    server.use(
      createUserDetailHandler(
        createUserFixture({
          id: DEMO_USER_ID,
          email: 'demo@smartworkout.local',
          status: 'active',
        }),
      ),
      createLockUserHandler(() => {
        lockCount += 1;
        return HttpResponse.json(createUserFixture({ id: DEMO_USER_ID, status: 'locked' }));
      }),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const lockButton = await screen.findByRole('button', { name: 'Khoá tài khoản' });
    expect(lockButton).toHaveClass('ant-btn-dangerous');
    expect(lockButton).not.toHaveClass('ant-btn-primary');
    expect(screen.queryByRole('button', { name: 'Mở khoá' })).toBeNull();

    await user.click(lockButton);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('demo@smartworkout.local');
    expect(dialog).toHaveTextContent('đăng xuất khỏi mọi thiết bị');

    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(lockCount).toBe(0);
  });

  it('ADMU-18 bấm xác nhận khoá hai lần liên tiếp chỉ gửi đúng 1 POST /lock, hiện loading/disabled rồi đổi StatusTag và báo thành công', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const deferred = createDeferred<void>();
    const demoUser = createUserFixture({
      id: DEMO_USER_ID,
      email: 'demo@smartworkout.local',
      status: 'active',
    });
    let lockCount = 0;

    server.use(
      createUserDetailHandler(demoUser),
      createLockUserHandler(async () => {
        lockCount += 1;
        await deferred.promise;
        return HttpResponse.json(
          createUserFixture({
            ...demoUser,
            status: 'locked',
          }),
        );
      }),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const lockButton = await screen.findByRole('button', { name: 'Khoá tài khoản' });
    await user.click(lockButton);

    const dialog = await screen.findByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', { name: 'Xác nhận' });

    await user.click(confirmButton);

    await waitFor(() => {
      expect(confirmButton).toBeDisabled();
      expect(confirmButton).toHaveAttribute('aria-busy', 'true');
    });

    const forceClickUser = userEvent.setup({
      delay: null,
      pointerEventsCheck: PointerEventsCheckLevel.Never,
    });
    await forceClickUser.click(confirmButton);

    expect(lockCount).toBe(1);

    await act(async () => {
      deferred.resolve();
      await deferred.promise;
    });

    expect(await screen.findByText('Đã khoá tài khoản')).toBeInTheDocument();
    expect(await screen.findByText('Đã khoá')).toBeInTheDocument();
    expect(lockCount).toBe(1);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('ADMU-19 user locked chỉ hiện nút Mở khoá, xác nhận gọi POST /unlock 1 lần, đổi StatusTag và báo thành công', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const lockedUser = createUserFixture({
      id: LOCKED_USER_ID,
      email: 'locked@smartworkout.local',
      display_name: 'Sơn',
      status: 'locked',
      locked_until: '2026-12-01T18:00:00Z',
    });
    const unlockRequestedIds: string[] = [];

    server.use(
      createUserDetailHandler(lockedUser),
      createUnlockUserHandler(({ params }) => {
        unlockRequestedIds.push(String(params.userId));
        return HttpResponse.json(
          createUserFixture({
            ...lockedUser,
            status: 'active',
            locked_until: null,
          }),
        );
      }),
    );

    const { user } = renderUserDetailPage(LOCKED_USER_ID);

    const unlockButton = await screen.findByRole('button', { name: 'Mở khoá' });
    expect(unlockButton).toHaveClass('ant-btn-dangerous');
    expect(unlockButton).not.toHaveClass('ant-btn-primary');
    expect(screen.queryByRole('button', { name: 'Khoá tài khoản' })).toBeNull();

    await user.click(unlockButton);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('locked@smartworkout.local');
    expect(dialog).toHaveTextContent('đăng nhập lại được ngay');

    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));

    expect(await screen.findByText('Đã mở khoá tài khoản')).toBeInTheDocument();
    expect(await screen.findByText('Đang hoạt động')).toBeInTheDocument();
    expect(unlockRequestedIds).toEqual([LOCKED_USER_ID]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('ADMU-20 hiện Alert cố định, không hiện message.success và tải lại GET /users/:id khi POST /lock trả 409 conflict', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const demoUser = createUserFixture({
      id: DEMO_USER_ID,
      email: 'demo@smartworkout.local',
      status: 'active',
    });
    let detailFetchCount = 0;

    server.use(
      createUserDetailHandler(() => {
        detailFetchCount += 1;
        return HttpResponse.json(demoUser);
      }),
      createLockUserHandler(() =>
        HttpResponse.json(apiError('conflict', 'Cannot lock user'), { status: 409 }),
      ),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const lockButton = await screen.findByRole('button', { name: 'Khoá tài khoản' });
    expect(detailFetchCount).toBe(1);

    await user.click(lockButton);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Không thể khoá tài khoản này: chỉ khoá được tài khoản đang hoạt động, và bạn không thể tự khoá chính mình.',
    );
    expect(screen.queryByText('Đã khoá tài khoản')).toBeNull();

    await waitFor(() => {
      expect(detailFetchCount).toBe(2);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('ADMU-21 ẩn cả hai nút khoá/mở khoá khi thiếu user:lock, user disabled, pending_verification, hoặc tự xem chính mình (hiện thông báo tự khoá)', async () => {
    // (a) Phiên không có user:lock, user active
    const noLockAdmin = {
      ...ADMIN_ME,
      permissions: ADMIN_ME.permissions.filter((permission) => permission !== 'user:lock'),
    };
    let isMeLoaded = false;
    setupAuthenticatedSession(noLockAdmin);
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        isMeLoaded = true;
        return HttpResponse.json(noLockAdmin);
      }),
      createUserDetailHandler(
        createUserFixture({
          id: DEMO_USER_ID,
          email: 'demo@smartworkout.local',
          status: 'active',
        }),
      ),
    );

    const viewA = renderUserDetailPage(DEMO_USER_ID);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'demo@smartworkout.local',
    );
    await waitFor(() => {
      expect(isMeLoaded).toBe(true);
    });
    expect(screen.queryByRole('button', { name: 'Khoá tài khoản' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở khoá' })).toBeNull();
    expect(screen.queryByText('Bạn không thể tự khoá tài khoản của mình')).toBeNull();
    viewA.unmount();

    // (b) Phiên admin, user disabled
    isMeLoaded = false;
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        isMeLoaded = true;
        return HttpResponse.json(ADMIN_ME);
      }),
      createUserDetailHandler(
        createUserFixture({
          id: DISABLED_USER_ID,
          email: 'disabled@smartworkout.local',
          status: 'disabled',
        }),
      ),
    );

    const viewB = renderUserDetailPage(DISABLED_USER_ID);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'disabled@smartworkout.local',
    );
    await waitFor(() => {
      expect(isMeLoaded).toBe(true);
    });
    expect(screen.queryByRole('button', { name: 'Khoá tài khoản' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở khoá' })).toBeNull();
    expect(screen.queryByText('Bạn không thể tự khoá tài khoản của mình')).toBeNull();
    viewB.unmount();

    // (c) Phiên admin, user pending_verification
    isMeLoaded = false;
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        isMeLoaded = true;
        return HttpResponse.json(ADMIN_ME);
      }),
      createUserDetailHandler(
        createUserFixture({
          id: PENDING_USER_ID,
          email: 'pending@smartworkout.local',
          status: 'pending_verification',
        }),
      ),
    );

    const viewC = renderUserDetailPage(PENDING_USER_ID);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'pending@smartworkout.local',
    );
    await waitFor(() => {
      expect(isMeLoaded).toBe(true);
    });
    expect(screen.queryByRole('button', { name: 'Khoá tài khoản' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở khoá' })).toBeNull();
    expect(screen.queryByText('Bạn không thể tự khoá tài khoản của mình')).toBeNull();
    viewC.unmount();

    // (d) Phiên admin xem chính mình (…0001, active)
    isMeLoaded = false;
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        isMeLoaded = true;
        return HttpResponse.json(ADMIN_ME);
      }),
      createUserDetailHandler(
        createUserFixture({
          id: ADMIN_USER_ID,
          email: 'admin@smartworkout.local',
          status: 'active',
          roles: ['admin', 'user'],
        }),
      ),
    );

    renderUserDetailPage(ADMIN_USER_ID);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'admin@smartworkout.local',
    );
    await waitFor(() => {
      expect(isMeLoaded).toBe(true);
    });
    expect(screen.queryByRole('button', { name: 'Khoá tài khoản' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở khoá' })).toBeNull();
    expect(
      await screen.findByText('Bạn không thể tự khoá tài khoản của mình'),
    ).toBeInTheDocument();
  });

  it('hiện Alert cố định và tải lại GET /users/:id khi POST /unlock trả 409 conflict', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const lockedUser = createUserFixture({
      id: LOCKED_USER_ID,
      email: 'locked@smartworkout.local',
      status: 'locked',
    });
    let detailFetchCount = 0;

    server.use(
      createUserDetailHandler(() => {
        detailFetchCount += 1;
        return HttpResponse.json(lockedUser);
      }),
      createUnlockUserHandler(() =>
        HttpResponse.json(apiError('conflict', 'Cannot unlock user'), { status: 409 }),
      ),
    );

    const { user } = renderUserDetailPage(LOCKED_USER_ID);

    const unlockButton = await screen.findByRole('button', { name: 'Mở khoá' });
    expect(detailFetchCount).toBe(1);

    await user.click(unlockButton);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Không thể mở khoá tài khoản này: tài khoản đang bị vô hiệu hoặc chưa xác thực email.',
    );
    expect(screen.queryByText('Đã mở khoá tài khoản')).toBeNull();

    await waitFor(() => {
      expect(detailFetchCount).toBe(2);
    });
  });

  it('hiện Alert quyền từ chối khi POST /lock trả 403 permission_denied', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUserDetailHandler(
        createUserFixture({
          id: DEMO_USER_ID,
          email: 'demo@smartworkout.local',
          status: 'active',
        }),
      ),
      createLockUserHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Forbidden'), { status: 403 }),
      ),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const lockButton = await screen.findByRole('button', { name: 'Khoá tài khoản' });
    await user.click(lockButton);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn không có quyền thực hiện thao tác này');
    expect(screen.queryByText('Đã khoá tài khoản')).toBeNull();
  });
});

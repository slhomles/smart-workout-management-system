/** Kiểm thử bộ lọc trạng thái trên URL, phân trang cursor và lỗi 403 của UserListPage (ADMU-06, ADMU-07, ADMU-10). */
import { act, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_ME,
  apiError,
  renderRouterWithProviders,
  renderWithProviders,
  server,
} from '@/test';
import { UserListPage } from '../pages/UserListPage';
import {
  createUserFixture,
  createUserPage,
  createUsersHandler,
  DEMO_USER_ID,
  DISABLED_USER_ID,
  EDITOR_USER_ID,
  LOCKED_USER_ID,
  setupAuthenticatedSession,
} from './handlers';

function renderUserListRoute(initialEntry = '/users') {
  return renderRouterWithProviders([{ path: '/users', element: <UserListPage /> }], {
    initialEntries: [initialEntry],
  });
}

describe('UserListPage — bộ lọc trạng thái, phân trang cursor và lỗi 403', () => {
  it('ADMU-06 đọc status từ URL, chọn trạng thái mới cập nhật URL và đặt lại cursor về trang đầu', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    const lockedPage1User = createUserFixture({
      id: LOCKED_USER_ID,
      email: 'locked@smartworkout.local',
      status: 'locked',
      display_name: 'Người dùng bị khoá 1',
    });
    const lockedPage2User = createUserFixture({
      id: EDITOR_USER_ID,
      email: 'locked-2@smartworkout.local',
      status: 'locked',
      display_name: 'Người dùng bị khoá 2',
    });
    const disabledUser = createUserFixture({
      id: DISABLED_USER_ID,
      email: 'disabled@smartworkout.local',
      status: 'disabled',
      display_name: 'Người dùng vô hiệu',
    });

    server.use(
      createUsersHandler(({ request }) => {
        requestedUrls.push(request.url);
        const params = new URL(request.url).searchParams;
        if (params.get('status') === 'disabled') {
          return HttpResponse.json(
            createUserPage([disabledUser], { next_cursor: null, has_more: false }),
          );
        }
        if (params.get('cursor') === 'c2') {
          return HttpResponse.json(
            createUserPage([lockedPage2User], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createUserPage([lockedPage1User], { next_cursor: 'c2', has_more: true }),
        );
      }),
    );

    const { router, user } = renderUserListRoute('/users?status=locked');

    expect(await screen.findByText('locked@smartworkout.local')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);

    const initialParams = new URL(requestedUrls[0]).searchParams;
    expect(initialParams.get('status')).toBe('locked');
    expect(initialParams.get('limit')).toBe('20');
    expect(initialParams.has('cursor')).toBe(false);

    const statusSelect = screen.getByLabelText('Trạng thái').closest('.ant-select');
    expect(statusSelect).not.toBeNull();
    expect(statusSelect).toHaveTextContent('Đã khoá');

    // Chuyển sang trang 2 để xác minh đổi bộ lọc sẽ bỏ cursor và quay về trang đầu.
    await user.click(screen.getByRole('button', { name: /Trang sau/ }));
    expect(await screen.findByText('locked-2@smartworkout.local')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(2);
    expect(new URL(requestedUrls[1]).searchParams.get('cursor')).toBe('c2');
    expect(new URL(requestedUrls[1]).searchParams.get('status')).toBe('locked');

    await user.click(screen.getByLabelText('Trạng thái'));
    const disabledOption = await screen.findByTitle('Đã vô hiệu');
    await user.click(disabledOption);

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('status')).toBe('disabled');
    });

    expect(await screen.findByText('disabled@smartworkout.local')).toBeInTheDocument();
    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
    });

    const filteredParams = new URL(requestedUrls[2]).searchParams;
    expect(filteredParams.get('status')).toBe('disabled');
    expect(filteredParams.get('limit')).toBe('20');
    expect(filteredParams.has('cursor')).toBe(false);
    expect(screen.getByRole('button', { name: /Trang trước/ })).toBeDisabled();
  });

  it('ADMU-06 bỏ qua status không hợp lệ trên URL và xoá bộ lọc thì bỏ param status', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    server.use(
      createUsersHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createUserPage([createUserFixture({ id: DEMO_USER_ID })]));
      }),
    );

    const { container, router, user } = renderUserListRoute('/users?status=not_a_real_status');

    expect(await screen.findByText('demo@smartworkout.local')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
    const firstParams = new URL(requestedUrls[0]).searchParams;
    expect(firstParams.has('status')).toBe(false);
    expect(firstParams.get('limit')).toBe('20');

    await user.click(screen.getByLabelText('Trạng thái'));
    await user.click(await screen.findByTitle('Đang hoạt động'));

    await waitFor(() => {
      expect(new URLSearchParams(router.state.location.search).get('status')).toBe('active');
    });
    await waitFor(() => {
      expect(requestedUrls).toHaveLength(2);
    });
    expect(new URL(requestedUrls[1]).searchParams.get('status')).toBe('active');

    // Xoá chọn bộ lọc qua nút clear thì bỏ tham số status trên URL và request.
    const clearButton = container.querySelector('.ant-select-clear');
    expect(clearButton).not.toBeNull();
    await user.click(clearButton!);

    await waitFor(() => {
      expect(new URLSearchParams(router.state.location.search).has('status')).toBe(false);
    });
    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
    });
    expect(new URL(requestedUrls[2]).searchParams.has('status')).toBe(false);

    // Bấm quay lại trình duyệt vẫn giữ bộ lọc trước đó (không dùng replace).
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => {
      expect(new URLSearchParams(router.state.location.search).get('status')).toBe('active');
    });
  });

  it('ADMU-07 phân trang cursor Trang sau gửi cursor giữ status và Trang trước quay lại không có cursor', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    const page1User = createUserFixture({
      id: LOCKED_USER_ID,
      email: 'locked-page1@smartworkout.local',
      status: 'locked',
    });
    const page2User = createUserFixture({
      id: EDITOR_USER_ID,
      email: 'locked-page2@smartworkout.local',
      status: 'locked',
    });

    server.use(
      createUsersHandler(({ request }) => {
        requestedUrls.push(request.url);
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor === 'c2') {
          return HttpResponse.json(
            createUserPage([page2User], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createUserPage([page1User], { next_cursor: 'c2', has_more: true }),
        );
      }),
    );

    const { container, user } = renderUserListRoute('/users?status=locked');

    expect(await screen.findByText('locked-page1@smartworkout.local')).toBeInTheDocument();
    expect(container.querySelector(`tr[data-row-key="${LOCKED_USER_ID}"]`)).not.toBeNull();
    expect(requestedUrls).toHaveLength(1);

    const page1Params = new URL(requestedUrls[0]).searchParams;
    expect(page1Params.get('status')).toBe('locked');
    expect(page1Params.get('limit')).toBe('20');
    expect(page1Params.has('cursor')).toBe(false);

    const prevButton = screen.getByRole('button', { name: /Trang trước/ });
    const nextButton = screen.getByRole('button', { name: /Trang sau/ });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);

    expect(await screen.findByText('locked-page2@smartworkout.local')).toBeInTheDocument();
    expect(container.querySelector(`tr[data-row-key="${EDITOR_USER_ID}"]`)).not.toBeNull();
    expect(container.querySelector(`tr[data-row-key="${LOCKED_USER_ID}"]`)).toBeNull();
    expect(requestedUrls).toHaveLength(2);

    const page2Params = new URL(requestedUrls[1]).searchParams;
    expect(page2Params.get('cursor')).toBe('c2');
    expect(page2Params.get('status')).toBe('locked');
    expect(page2Params.get('limit')).toBe('20');
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    await user.click(prevButton);

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
      expect(prevButton).toBeDisabled();
      expect(nextButton).toBeEnabled();
    });
    expect(screen.getByText('locked-page1@smartworkout.local')).toBeInTheDocument();
    expect(screen.queryByText('locked-page2@smartworkout.local')).toBeNull();
    expect(container.querySelector(`tr[data-row-key="${LOCKED_USER_ID}"]`)).not.toBeNull();

    const backToPage1Params = new URL(requestedUrls[2]).searchParams;
    expect(backToPage1Params.get('status')).toBe('locked');
    expect(backToPage1Params.get('limit')).toBe('20');
    expect(backToPage1Params.has('cursor')).toBe(false);
  });

  it('ADMU-10 hiển thị ForbiddenPage và không hiện ErrorState Thử lại khi API trả 403 permission_denied', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUsersHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền user:read'), {
          status: 403,
        }),
      ),
    );

    const { container } = renderWithProviders(<UserListPage />, { route: '/users' });

    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('tr[data-row-key]')).toBeNull();
  });
});

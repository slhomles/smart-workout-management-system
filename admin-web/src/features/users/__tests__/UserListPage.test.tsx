/** Kiểm thử trang UserListPage: hiển thị dữ liệu, 4 trạng thái và điều hướng email (ADMU-02, 03, 04, 05, 08). */
import { screen, within } from '@testing-library/react';
import dayjs from 'dayjs';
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
  EDITOR_USER_ID,
  setupAuthenticatedSession,
} from './handlers';

describe('UserListPage — bảng danh sách, 4 trạng thái và điều hướng', () => {
  it('ADMU-02 hiển thị tiêu đề h1, đủ 5 cột, 2 user đúng nhãn/ngày tạo và không có tổng hay số trang', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    const demoUser = createUserFixture({
      id: DEMO_USER_ID,
      email: 'demo@smartworkout.local',
      status: 'active',
      display_name: 'An',
      roles: ['user'],
      created_at: '2026-09-28T08:30:00Z',
    });
    const editorUser = createUserFixture({
      id: EDITOR_USER_ID,
      email: 'editor@smartworkout.local',
      status: 'active',
      display_name: null,
      full_name: 'Biên tập viên',
      roles: ['content_editor', 'user'],
      created_at: '2026-09-20T14:15:00Z',
    });

    server.use(
      createUsersHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(
          createUserPage([demoUser, editorUser], { next_cursor: null, has_more: false }),
        );
      }),
    );

    const { container } = renderWithProviders(<UserListPage />, { route: '/users' });

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Người dùng');

    expect(await screen.findByText('demo@smartworkout.local')).toBeInTheDocument();

    expect(requestedUrls).toHaveLength(1);
    const firstUrl = new URL(requestedUrls[0]);
    expect(firstUrl.searchParams.get('limit')).toBe('20');
    expect(firstUrl.searchParams.has('status')).toBe(false);

    expect(screen.getByRole('columnheader', { name: 'Email' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tên hiển thị' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Vai trò' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Trạng thái' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ngày tạo' })).toBeInTheDocument();

    const demoRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${DEMO_USER_ID}"]`,
    );
    const editorRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${EDITOR_USER_ID}"]`,
    );
    expect(demoRow).not.toBeNull();
    expect(editorRow).not.toBeNull();

    expect(within(demoRow!).getByText('An')).toBeInTheDocument();
    expect(within(demoRow!).getByText('Đang hoạt động')).toBeInTheDocument();
    expect(within(demoRow!).getByText('Người dùng')).toBeInTheDocument();
    expect(
      within(demoRow!).getByText(dayjs(demoUser.created_at).format('DD/MM/YYYY HH:mm')),
    ).toBeInTheDocument();

    expect(within(editorRow!).getByText('—')).toBeInTheDocument();
    expect(within(editorRow!).getByText('Biên tập viên')).toBeInTheDocument();
    expect(within(editorRow!).getByText('Người dùng')).toBeInTheDocument();
    expect(within(editorRow!).getByText('Đang hoạt động')).toBeInTheDocument();
    expect(
      within(editorRow!).getByText(dayjs(editorUser.created_at).format('DD/MM/YYYY HH:mm')),
    ).toBeInTheDocument();

    expect(screen.queryByText(/Tổng/i)).toBeNull();
    expect(container.querySelector('.ant-pagination')).toBeNull();
  });

  it('ADMU-03 hiển thị trạng thái đang tải và chưa có dòng dữ liệu khi chờ response', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    let resolvePending!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve;
    });

    server.use(
      createUsersHandler(async () => {
        await pendingPromise;
        return HttpResponse.json(createUserPage());
      }),
    );

    const { container } = renderWithProviders(<UserListPage />, { route: '/users' });

    const loadingIndicator =
      container.querySelector('[aria-busy="true"]') ?? container.querySelector('.ant-spin');
    expect(loadingIndicator).not.toBeNull();
    expect(container.querySelector('tr[data-row-key]')).toBeNull();

    resolvePending();
    expect(await screen.findByText('demo@smartworkout.local')).toBeInTheDocument();
  });

  it('ADMU-04 hiển thị ErrorState khi lỗi 500 và gọi lại GET /users khi bấm Thử lại', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    let callCount = 0;

    server.use(
      createUsersHandler(() => {
        callCount += 1;
        if (callCount === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi máy chủ nội bộ'), {
            status: 500,
          });
        }
        return HttpResponse.json(createUserPage());
      }),
    );

    const { user } = renderWithProviders(<UserListPage />, { route: '/users' });

    const retryButton = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(callCount).toBe(1);

    await user.click(retryButton);

    expect(await screen.findByText('demo@smartworkout.local')).toBeInTheDocument();
    expect(callCount).toBe(2);
  });

  it('ADMU-05 hiển thị trạng thái rỗng Không có người dùng nào và không hiện ErrorState', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUsersHandler(
        createUserPage([], {
          next_cursor: null,
          has_more: false,
        }),
      ),
    );

    renderWithProviders(<UserListPage />, { route: '/users' });

    expect(await screen.findByText('Không có người dùng nào')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ADMU-08 bấm link email trong bảng điều hướng tới /users/:userId', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUsersHandler(
        createUserPage([
          createUserFixture({
            id: DEMO_USER_ID,
            email: 'demo@smartworkout.local',
          }),
        ]),
      ),
    );

    const { router, user } = renderRouterWithProviders(
      [
        { path: '/users', element: <UserListPage /> },
        { path: '/users/:userId', element: <div>Trang chi tiết người dùng</div> },
      ],
      { initialEntries: ['/users'] },
    );

    const emailLink = await screen.findByRole('link', { name: 'demo@smartworkout.local' });
    expect(emailLink).toHaveAttribute('href', `/users/${DEMO_USER_ID}`);

    await user.click(emailLink);

    expect(await screen.findByText('Trang chi tiết người dùng')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/users/${DEMO_USER_ID}`);
  });
});

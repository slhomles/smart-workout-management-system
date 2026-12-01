/** Kiểm thử trang AuditLogPage: hiển thị dữ liệu, trạng thái tải và trạng thái rỗng (ADAL-04, ADAL-05, ADAL-06). */
import { screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, server } from '@/test';
import { AuditLogPage } from '../pages/AuditLogPage';
import {
  createAuditLogFixture,
  createAuditLogPage,
  createAuditLogsHandler,
} from './handlers';

describe('AuditLogPage — trạng thái có dữ liệu, đang tải và rỗng', () => {
  it('ADAL-04 hiển thị tiêu đề h1, đủ 4 cột và hai dòng nhật ký đúng giờ Việt Nam', async () => {
    const requestedUrls: string[] = [];
    const row123 = createAuditLogFixture();
    const row124 = createAuditLogFixture({
      id: 124,
      actor: null,
      action: 'exercise.publish',
      resource_type: 'exercise',
      resource_id: '15',
      changes: {},
      created_at: '2026-11-30T09:45:00Z',
    });

    server.use(
      createAuditLogsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createAuditLogPage([row123, row124]));
      }),
    );

    const { container } = renderWithProviders(<AuditLogPage />, { route: '/audit-logs' });

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Nhật ký thao tác quản trị');

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();

    expect(requestedUrls).toHaveLength(1);
    const requestUrl = new URL(requestedUrls[0]);
    expect(requestUrl.searchParams.get('limit')).toBe('20');
    expect(requestUrl.searchParams.get('sort')).toBeNull();

    expect(screen.getByRole('columnheader', { name: 'Thời gian' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Người làm' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Hành động' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tài nguyên' })).toBeInTheDocument();

    const tr123 = container.querySelector<HTMLTableRowElement>('tr[data-row-key="123"]');
    const tr124 = container.querySelector<HTMLTableRowElement>('tr[data-row-key="124"]');
    expect(tr123).not.toBeNull();
    expect(tr124).not.toBeNull();

    expect(within(tr123!).getByText('30/11/2026 15:30')).toBeInTheDocument();
    expect(within(tr123!).getByText('Admin')).toBeInTheDocument();
    expect(within(tr123!).getByText('admin@smartworkout.local')).toBeInTheDocument();
    expect(within(tr123!).getByText('Khoá tài khoản')).toBeInTheDocument();
    expect(within(tr123!).getByText('Người dùng')).toBeInTheDocument();
    expect(
      within(tr123!).getByText('5eed0000-0000-4000-8000-000000000003'),
    ).toBeInTheDocument();

    expect(within(tr124!).getByText('Hệ thống')).toBeInTheDocument();
    expect(within(tr124!).getByText('Xuất bản bài tập')).toBeInTheDocument();
    expect(within(tr124!).getByText('Bài tập')).toBeInTheDocument();
    expect(within(tr124!).getByText('15')).toBeInTheDocument();
  });

  it('ADAL-05 hiển thị trạng thái tải và khoá nút Trang sau trong lúc chờ API', async () => {
    let resolveResponse!: () => void;
    const pendingGate = new Promise<void>((resolve) => {
      resolveResponse = resolve;
    });

    server.use(
      createAuditLogsHandler(async () => {
        await pendingGate;
        return HttpResponse.json(createAuditLogPage());
      }),
    );

    const { container } = renderWithProviders(<AuditLogPage />, { route: '/audit-logs' });

    const loadingIndicator =
      container.querySelector('.ant-spin') ?? container.querySelector('[aria-busy="true"]');
    expect(loadingIndicator).not.toBeNull();
    expect(screen.getByRole('button', { name: /Trang sau/ })).toBeDisabled();

    resolveResponse();
    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();
  });

  it('ADAL-06 hiển thị trạng thái rỗng, khoá nút Trang sau và không hiện tổng số trang', async () => {
    server.use(
      createAuditLogsHandler(
        createAuditLogPage([], {
          next_cursor: null,
          has_more: false,
        }),
      ),
    );

    const { container } = renderWithProviders(<AuditLogPage />, { route: '/audit-logs' });

    expect(await screen.findByText('Chưa có nhật ký nào')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trang sau/ })).toBeDisabled();
    expect(screen.queryByText(/Tổng/i)).toBeNull();
    expect(container.querySelector('.ant-pagination')).toBeNull();
  });
});

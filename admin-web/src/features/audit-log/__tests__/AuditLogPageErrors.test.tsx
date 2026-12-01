/** Kiểm thử trạng thái lỗi API, permission_denied, phân trang cursor và validation_error trên AuditLogPage (ADAL-07, ADAL-08, ADAL-09, ADAL-15). */
import { screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiError, renderWithProviders, server } from '@/test';
import { AuditLogPage } from '../pages/AuditLogPage';
import {
  createAuditLogFixture,
  createAuditLogPage,
  createAuditLogsHandler,
} from './handlers';

describe('AuditLogPage — trạng thái lỗi, permission_denied, phân trang cursor và validation_error', () => {
  it('ADAL-07 hiển thị ErrorState khi API trả 500 và tải lại dữ liệu khi bấm Thử lại', async () => {
    let requestCount = 0;

    server.use(
      createAuditLogsHandler(() => {
        requestCount += 1;
        if (requestCount === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi hệ thống nội bộ'), {
            status: 500,
          });
        }
        return HttpResponse.json(createAuditLogPage([createAuditLogFixture()]));
      }),
    );

    const { container, user } = renderWithProviders(<AuditLogPage />, {
      route: '/audit-logs',
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Lỗi hệ thống nội bộ');
    expect(requestCount).toBe(1);
    expect(screen.queryByRole('table')).toBeNull();

    const retryButton = within(alert).getByRole('button', { name: /Thử lại/ });
    expect(retryButton).toBeInTheDocument();

    await user.click(retryButton);

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();
    expect(requestCount).toBe(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('tr[data-row-key="123"]')).not.toBeNull();
  });

  it('ADAL-08 hiển thị thông báo 403 và không hiện bảng khi API trả permission_denied', async () => {
    server.use(
      createAuditLogsHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Không có quyền đọc nhật ký'), {
          status: 403,
        }),
      ),
    );

    const { container } = renderWithProviders(<AuditLogPage />, {
      route: '/audit-logs',
    });

    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Khoá tài khoản')).toBeNull();
    expect(container.querySelector('tr[data-row-key]')).toBeNull();
  });

  it('ADAL-09 phân trang cursor đúng với Trang sau, Trang trước và khoá Trang trước ở trang đầu', async () => {
    const requestedUrls: string[] = [];
    const page1Row = createAuditLogFixture({
      id: 123,
      action: 'user.lock',
      resource_type: 'user',
    });
    const page2Row = createAuditLogFixture({
      id: 200,
      action: 'exercise.publish',
      resource_type: 'exercise',
      resource_id: '15',
    });

    server.use(
      createAuditLogsHandler(({ request }) => {
        requestedUrls.push(request.url);
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor === 'c2') {
          return HttpResponse.json(
            createAuditLogPage([page2Row], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createAuditLogPage([page1Row], { next_cursor: 'c2', has_more: true }),
        );
      }),
    );

    const { container, user } = renderWithProviders(<AuditLogPage />, {
      route: '/audit-logs',
    });

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();
    expect(container.querySelector('tr[data-row-key="123"]')).not.toBeNull();
    expect(requestedUrls).toHaveLength(1);

    const firstParams = new URL(requestedUrls[0]).searchParams;
    expect(firstParams.get('cursor')).toBeNull();
    expect(firstParams.get('limit')).toBe('20');
    expect(firstParams.get('sort')).toBeNull();

    const prevButton = screen.getByRole('button', { name: /Trang trước/ });
    const nextButton = screen.getByRole('button', { name: /Trang sau/ });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);

    expect(await screen.findByText('Xuất bản bài tập')).toBeInTheDocument();
    expect(container.querySelector('tr[data-row-key="200"]')).not.toBeNull();
    expect(container.querySelector('tr[data-row-key="123"]')).toBeNull();
    expect(screen.queryByText('Khoá tài khoản')).toBeNull();
    expect(requestedUrls).toHaveLength(2);

    const secondParams = new URL(requestedUrls[1]).searchParams;
    expect(secondParams.get('cursor')).toBe('c2');
    expect(secondParams.get('limit')).toBe('20');
    expect(secondParams.get('sort')).toBeNull();
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    await user.click(prevButton);

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
      expect(prevButton).toBeDisabled();
      expect(nextButton).toBeEnabled();
    });
    expect(container.querySelector('tr[data-row-key="123"]')).not.toBeNull();
    expect(container.querySelector('tr[data-row-key="200"]')).toBeNull();
    expect(screen.getByText('Khoá tài khoản')).toBeInTheDocument();
    expect(screen.queryByText('Xuất bản bài tập')).toBeNull();

    const thirdParams = new URL(requestedUrls[2]).searchParams;
    expect(thirdParams.get('cursor')).toBeNull();
    expect(thirdParams.get('limit')).toBe('20');
    expect(thirdParams.get('sort')).toBeNull();
  });

  it('ADAL-15 hiển thị ErrorState và không hiện dữ liệu cũ khi server trả 422 validation_error', async () => {
    const requestedUrls: string[] = [];

    server.use(
      createAuditLogsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(
          apiError('validation_error', 'Tham số truy vấn không hợp lệ', [
            {
              field: 'actor_user_id',
              message: 'Giá trị không phải UUID hợp lệ',
              code: 'invalid_uuid',
            },
          ]),
          { status: 422 },
        );
      }),
    );

    const { container } = renderWithProviders(<AuditLogPage />, {
      route: '/audit-logs?actor_user_id=not-a-uuid',
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Tham số truy vấn không hợp lệ');
    expect(within(alert).getByRole('button', { name: /Thử lại/ })).toBeInTheDocument();

    expect(requestedUrls).toHaveLength(1);
    const params = new URL(requestedUrls[0]).searchParams;
    expect(params.get('actor_user_id')).toBe('not-a-uuid');
    expect(params.get('limit')).toBe('20');
    expect(params.get('sort')).toBeNull();

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Nhật ký thao tác quản trị');
    expect(screen.queryByRole('table')).toBeNull();
    expect(container.querySelector('tr[data-row-key]')).toBeNull();
  });
});

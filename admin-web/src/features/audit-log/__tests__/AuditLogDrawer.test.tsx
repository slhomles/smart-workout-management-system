/** Integration tests cho AuditLogDrawer và kiểm tra trợ năng trang nhật ký (ADAL-16, ADAL-17, ADAL-20). */
import { screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ADMIN_ME, renderRouterWithProviders, server } from '@/test';
import { AuditLogPage } from '../pages/AuditLogPage';
import {
  createAuditLogFixture,
  createAuditLogPage,
  createAuditLogsHandler,
  setupAuthenticatedSession,
} from './handlers';

function renderAuditLogRoute(initialEntry = '/audit-logs') {
  return renderRouterWithProviders([{ path: '/audit-logs', element: <AuditLogPage /> }], {
    initialEntries: [initialEntry],
  });
}

function getButtonAccessibleText(button: HTMLElement): string {
  return (button.getAttribute('aria-label') ?? button.textContent ?? '').trim();
}

describe('AuditLogDrawer và trợ năng (ADAL-16, ADAL-17, ADAL-20)', () => {
  it('ADAL-16 mở Drawer chi tiết từ dòng 123, hiển thị changes trước/sau và nhấn Escape đóng kèm trả focus', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    const row123 = createAuditLogFixture();
    const row124 = createAuditLogFixture({
      id: 124,
      actor: null,
      action: 'exercise.publish',
      resource_type: 'exercise',
      resource_id: '15',
      changes: {},
      ip_address: null,
      request_id: null,
      created_at: '2026-11-30T09:45:00Z',
    });

    server.use(
      createAuditLogsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createAuditLogPage([row123, row124]));
      }),
    );

    const { container, user } = renderAuditLogRoute('/audit-logs');

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);

    const tr123 = container.querySelector<HTMLTableRowElement>('tr[data-row-key="123"]');
    expect(tr123).not.toBeNull();
    const viewButton123 = within(tr123!).getByRole('button', { name: 'Xem chi tiết' });

    await user.click(viewButton123);

    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết nhật ký' });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Chi tiết nhật ký')).toBeInTheDocument();
    expect(within(dialog).getByText('30/11/2026 15:30')).toBeInTheDocument();
    expect(within(dialog).getByText('Admin')).toBeInTheDocument();
    expect(within(dialog).getByText('admin@smartworkout.local')).toBeInTheDocument();
    expect(within(dialog).getByText('Khoá tài khoản (user.lock)')).toBeInTheDocument();
    expect(within(dialog).getByText('Người dùng')).toBeInTheDocument();
    expect(
      within(dialog).getByText('5eed0000-0000-4000-8000-000000000003'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('req_audit001')).toBeInTheDocument();
    expect(within(dialog).getByText('127.0.0.1')).toBeInTheDocument();

    expect(within(dialog).getByRole('columnheader', { name: 'Trường' })).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'Trước' })).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'Sau' })).toBeInTheDocument();

    const statusCell = within(dialog).getByText('status');
    const statusRow = statusCell.closest('tr');
    expect(statusRow).not.toBeNull();
    const cells = within(statusRow!).getAllByRole('cell');
    expect(cells).toHaveLength(3);
    expect(cells[0]).toHaveTextContent('status');
    expect(cells[1]).toHaveTextContent('active');
    expect(cells[2]).toHaveTextContent('locked');

    // Mở drawer chỉ dùng dữ liệu đã tải trong trang, không gọi thêm API.
    expect(requestedUrls).toHaveLength(1);

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(viewButton123).toHaveFocus();

    // Kiểm tra dòng actor null và changes rỗng hiển thị "Hệ thống" và "Không có thay đổi".
    const tr124 = container.querySelector<HTMLTableRowElement>('tr[data-row-key="124"]');
    expect(tr124).not.toBeNull();
    await user.click(within(tr124!).getByRole('button', { name: 'Xem chi tiết' }));

    const dialog124 = await screen.findByRole('dialog', { name: 'Chi tiết nhật ký' });
    expect(within(dialog124).getByText('Hệ thống')).toBeInTheDocument();
    expect(within(dialog124).getByText('Không có thay đổi')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
  });

  it('ADAL-17 render nguyên văn chuỗi HTML nguy hiểm dạng text, không tạo thẻ img/b và format mảng dạng JSON', async () => {
    setupAuthenticatedSession(ADMIN_ME);

    const xssRow = createAuditLogFixture({
      id: 201,
      changes: {
        before: {
          note: '<img src=x onerror=alert(1)>',
        },
        after: {
          note: '<b>x</b>',
          roles: ['user', 'content_editor'],
        },
      },
    });

    server.use(createAuditLogsHandler(createAuditLogPage([xssRow])));

    const { container, user } = renderAuditLogRoute('/audit-logs');

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();

    const tr201 = container.querySelector<HTMLTableRowElement>('tr[data-row-key="201"]');
    expect(tr201).not.toBeNull();
    await user.click(within(tr201!).getByRole('button', { name: 'Xem chi tiết' }));

    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết nhật ký' });

    expect(within(dialog).getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(within(dialog).getByText('<b>x</b>')).toBeInTheDocument();
    expect(dialog.querySelector('img')).toBeNull();
    expect(dialog.querySelector('b')).toBeNull();

    const rolesRow = within(dialog).getByText('roles').closest('tr');
    expect(rolesRow).not.toBeNull();
    const rolesCells = within(rolesRow!).getAllByRole('cell');
    expect(rolesCells).toHaveLength(3);
    expect(rolesCells[1]).toHaveTextContent('—');
    expect(rolesCells[2].textContent ?? '').toMatch(/\[\s*"user",\s*"content_editor"\s*\]/);
  });

  it('ADAL-20 đảm bảo trợ năng: 1 heading cấp 1, đủ nhãn bộ lọc, nút Xem chi tiết và aria-label tiếng Việt cho nút chỉ có icon', async () => {
    setupAuthenticatedSession(ADMIN_ME);

    const row123 = createAuditLogFixture({ id: 123 });
    const row124 = createAuditLogFixture({
      id: 124,
      actor: null,
      action: 'exercise.publish',
      resource_type: 'exercise',
      resource_id: '15',
    });

    server.use(createAuditLogsHandler(createAuditLogPage([row123, row124])));

    const { container, user } = renderAuditLogRoute('/audit-logs');

    expect(await screen.findByText('Khoá tài khoản')).toBeInTheDocument();

    const h1Headings = screen.getAllByRole('heading', { level: 1 });
    expect(h1Headings).toHaveLength(1);
    expect(h1Headings[0]).toHaveTextContent('Nhật ký thao tác quản trị');

    expect(screen.getByLabelText('Người làm')).toBeInTheDocument();
    expect(screen.getByLabelText('Hành động')).toBeInTheDocument();
    expect(screen.getByLabelText('Loại tài nguyên')).toBeInTheDocument();
    expect(screen.getByLabelText('Khoảng ngày')).toBeInTheDocument();

    const viewButtons = screen.getAllByRole('button', { name: /Xem chi tiết/ });
    expect(viewButtons).toHaveLength(2);

    // Trang chỉ đọc không có nút type="primary".
    expect(container.querySelector('.ant-btn-primary')).toBeNull();

    const pageButtons = screen.getAllByRole('button');
    for (const button of pageButtons) {
      expect(getButtonAccessibleText(button).length).toBeGreaterThan(0);
    }

    await user.click(viewButtons[0]);

    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết nhật ký' });
    const closeButton = within(dialog).getByRole('button', { name: 'Đóng' });
    expect(closeButton).toHaveAttribute('aria-label', 'Đóng');
  });
});

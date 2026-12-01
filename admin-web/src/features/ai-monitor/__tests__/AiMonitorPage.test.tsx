/** Kiểm thử trang AiMonitorPage: hiển thị dữ liệu bảng và trạng thái đang tải (AIM-04, AIM-05). */
import { screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, server } from '@/test';
import { AiMonitorPage } from '../pages/AiMonitorPage';
import {
  createJobsHandler,
  createJobsPage,
  JOB_COMPLETED,
  JOB_FAILED,
} from './handlers';

describe('AiMonitorPage — hiển thị dữ liệu và trạng thái đang tải', () => {
  it('AIM-04 hiển thị tiêu đề h1, đủ 8 cột, gửi đúng tham số mặc định và hiện đúng hai dòng job theo giờ Việt Nam', async () => {
    const requestedUrls: string[] = [];

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(
          createJobsPage([JOB_FAILED, JOB_COMPLETED], {
            next_cursor: null,
            has_more: false,
          }),
        );
      }),
    );

    renderWithProviders(<AiMonitorPage />, { route: '/ai-monitor' });

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Giám sát AI');

    expect(await screen.findByText('8f0c2a4e…')).toBeInTheDocument();

    expect(requestedUrls).toHaveLength(1);
    const params = new URL(requestedUrls[0]).searchParams;
    expect(params.get('scope')).toBe('all');
    expect(params.get('limit')).toBe('20');
    expect(params.get('cursor')).toBeNull();
    expect(params.get('status')).toBeNull();
    expect(params.get('created_from')).toBeNull();
    expect(params.get('created_to')).toBeNull();
    expect(params.get('set_id')).toBeNull();

    const expectedColumns = [
      'Mã job',
      'Người dùng',
      'Trạng thái',
      'Số lần thử',
      'Lỗi',
      'Tạo lúc',
      'Kết thúc',
      'Thao tác',
    ];
    for (const columnTitle of expectedColumns) {
      expect(screen.getByRole('columnheader', { name: columnTitle })).toBeInTheDocument();
    }

    const failedRow = screen.getByText('8f0c2a4e…').closest('tr');
    const completedRow = screen.getByText('1a2b3c4d…').closest('tr');
    expect(failedRow).not.toBeNull();
    expect(completedRow).not.toBeNull();

    expect(within(failedRow!).getByText('8f0c2a4e…')).toBeInTheDocument();
    expect(within(failedRow!).getByText('5eed0000…')).toBeInTheDocument();
    expect(within(failedRow!).getByText('Thất bại')).toBeInTheDocument();
    expect(within(failedRow!).getByText('1/3')).toBeInTheDocument();
    expect(within(failedRow!).getByText('Không giải mã được video H.265')).toBeInTheDocument();
    expect(within(failedRow!).getAllByText('30/11/2026 15:00')).toHaveLength(2);

    expect(within(completedRow!).getByText('1a2b3c4d…')).toBeInTheDocument();
    expect(within(completedRow!).getByText('5eed0000…')).toBeInTheDocument();
    expect(within(completedRow!).getByText('Hoàn thành')).toBeInTheDocument();
    expect(within(completedRow!).getByText('1/3')).toBeInTheDocument();
    expect(within(completedRow!).getByText('—')).toBeInTheDocument();
    expect(within(completedRow!).getByText('30/11/2026 16:00')).toBeInTheDocument();
    expect(within(completedRow!).getByText('30/11/2026 16:10')).toBeInTheDocument();
  });

  it('AIM-05 hiển thị trạng thái tải và khoá nút Trang sau trong lúc chờ API', async () => {
    let resolveResponse!: () => void;
    const pendingGate = new Promise<void>((resolve) => {
      resolveResponse = resolve;
    });

    server.use(
      createJobsHandler(async () => {
        await pendingGate;
        return HttpResponse.json(createJobsPage([JOB_FAILED]));
      }),
    );

    const { container } = renderWithProviders(<AiMonitorPage />, { route: '/ai-monitor' });

    const loadingIndicator =
      container.querySelector('.ant-spin') ?? container.querySelector('[aria-busy="true"]');
    expect(loadingIndicator).not.toBeNull();
    expect(screen.getByRole('button', { name: /Trang sau/ })).toBeDisabled();

    resolveResponse();
    expect(await screen.findByText('Thất bại')).toBeInTheDocument();
  });
});

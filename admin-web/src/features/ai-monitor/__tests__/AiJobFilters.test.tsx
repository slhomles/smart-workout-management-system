/** Integration tests cho thanh lọc đồng bộ URL, ngày không hợp lệ và tooltip lỗi (AIM-10..13). */
import { screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAppRoutes } from '@/app/router';
import { ADMIN_ME, renderRouterWithProviders, server } from '@/test';
import { AUTO_REFRESH_INTERVAL_MS } from '../utils';
import {
  createJobsHandler,
  createJobsPage,
  JOB_FAILED,
  JOB_QUEUED,
  setupAuthenticatedSession,
} from './handlers';

const JOB_PROCESSING = {
  ...JOB_QUEUED,
  id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  status: 'processing' as const,
};

function renderAiMonitorRoute(initialEntry = '/ai-monitor') {
  return renderRouterWithProviders(buildAppRoutes(), {
    initialEntries: [initialEntry],
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AiMonitorPage — bộ lọc đồng bộ URL và tooltip lỗi (AIM-10..13)', () => {
  it('AIM-10 đọc bộ lọc từ URL, gửi đúng query API và hiển thị giá trị trên Trạng thái cùng Khoảng ngày tạo', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createJobsPage([JOB_FAILED]));
      }),
    );

    renderAiMonitorRoute('/ai-monitor?status=failed&from=2026-11-01&to=2026-11-10');

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(1);
    });

    const params = new URL(requestedUrls[0]).searchParams;
    expect(params.get('scope')).toBe('all');
    expect(params.get('limit')).toBe('20');
    expect(params.get('status')).toBe('failed');
    expect(params.get('created_from')).toBe('2026-11-01T00:00:00+07:00');
    expect(params.get('created_to')).toBe('2026-11-11T00:00:00+07:00');
    expect(params.get('cursor')).toBeNull();
    expect(params.get('set_id')).toBeNull();
    expect(params.get('sort')).toBeNull();

    const statusSelect = screen.getByLabelText('Trạng thái').closest('.ant-select');
    expect(statusSelect).not.toBeNull();
    expect(statusSelect).toHaveTextContent('Thất bại');

    expect(screen.getByLabelText('Khoảng ngày tạo')).toHaveValue('01/11/2026');
    expect(screen.getByPlaceholderText('Từ ngày')).toHaveValue('01/11/2026');
    expect(screen.getByPlaceholderText('Đến ngày')).toHaveValue('10/11/2026');
  });

  it('AIM-11 đổi trạng thái khi đang ở trang 2 cập nhật URL, bỏ cursor và Xoá bộ lọc dọn sạch URL cùng query', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        const searchParams = new URL(request.url).searchParams;
        if (searchParams.get('status') === 'processing') {
          return HttpResponse.json(createJobsPage([JOB_PROCESSING]));
        }
        if (searchParams.get('cursor') === 'c2') {
          return HttpResponse.json(
            createJobsPage([JOB_QUEUED], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createJobsPage([JOB_FAILED], { next_cursor: 'c2', has_more: true }),
        );
      }),
    );

    const { router, user } = renderAiMonitorRoute('/ai-monitor?from=2026-11-01&to=2026-11-10');

    expect(await screen.findByText('8f0c2a4e…')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Trang sau/ }));

    expect(await screen.findByText('c41d7e2a…')).toBeInTheDocument();
    expect(new URL(requestedUrls[requestedUrls.length - 1]).searchParams.get('cursor')).toBe('c2');

    await user.click(screen.getByLabelText('Trạng thái'));
    const processingOption = await screen.findByText('Đang xử lý');
    await user.click(processingOption);

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('status')).toBe('processing');
    });

    await waitFor(() => {
      const lastParams = new URL(requestedUrls[requestedUrls.length - 1]).searchParams;
      expect(lastParams.get('status')).toBe('processing');
    });

    const filteredParams = new URL(requestedUrls[requestedUrls.length - 1]).searchParams;
    expect(filteredParams.get('scope')).toBe('all');
    expect(filteredParams.get('limit')).toBe('20');
    expect(filteredParams.get('status')).toBe('processing');
    expect(filteredParams.get('cursor')).toBeNull();

    const countBeforeClear = requestedUrls.length;
    await user.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('status')).toBeNull();
      expect(locationParams.get('from')).toBeNull();
      expect(locationParams.get('to')).toBeNull();
    });

    await waitFor(() => {
      expect(requestedUrls.length).toBeGreaterThan(countBeforeClear);
    });

    const clearedParams = new URL(requestedUrls[requestedUrls.length - 1]).searchParams;
    expect(clearedParams.get('scope')).toBe('all');
    expect(clearedParams.get('limit')).toBe('20');
    expect(clearedParams.get('status')).toBeNull();
    expect(clearedParams.get('created_from')).toBeNull();
    expect(clearedParams.get('created_to')).toBeNull();
    expect(clearedParams.get('cursor')).toBeNull();
    expect(Array.from(clearedParams.keys()).sort()).toEqual(['limit', 'scope']);
  });

  it('AIM-12 (a) hiển thị Alert Khoảng ngày không hợp lệ, không gọi API và không tự làm mới khi from > to', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAuthenticatedSession(ADMIN_ME);
    const jobsSpy = vi.fn();

    server.use(
      createJobsHandler(() => {
        jobsSpy();
        return HttpResponse.json(createJobsPage());
      }),
    );

    renderAiMonitorRoute('/ai-monitor?from=2026-11-10&to=2026-11-01');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Khoảng ngày không hợp lệ');
    expect(screen.getByLabelText('Trạng thái')).toBeInTheDocument();
    expect(screen.getByLabelText('Khoảng ngày tạo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeInTheDocument();
    expect(jobsSpy).toHaveBeenCalledTimes(0);

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS + 1_000);
    expect(jobsSpy).toHaveBeenCalledTimes(0);
  });

  it('AIM-12 (b) hiển thị Alert Khoảng ngày không hợp lệ, không gọi API và không tự làm mới khi ngày sai định dạng', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAuthenticatedSession(ADMIN_ME);
    const jobsSpy = vi.fn();

    server.use(
      createJobsHandler(() => {
        jobsSpy();
        return HttpResponse.json(createJobsPage());
      }),
    );

    renderAiMonitorRoute('/ai-monitor?from=2026-13-01');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Khoảng ngày không hợp lệ');
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeInTheDocument();
    expect(jobsSpy).toHaveBeenCalledTimes(0);

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS + 1_000);
    expect(jobsSpy).toHaveBeenCalledTimes(0);
  });

  it('AIM-12 (c) bỏ qua trạng thái lạ trên URL, không gửi status lên API và ô Trạng thái hiện Tất cả trạng thái', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const requestedUrls: string[] = [];

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createJobsPage([JOB_FAILED]));
      }),
    );

    renderAiMonitorRoute('/ai-monitor?status=done');

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(1);
    });

    const params = new URL(requestedUrls[0]).searchParams;
    expect(params.get('scope')).toBe('all');
    expect(params.get('limit')).toBe('20');
    expect(params.get('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    const statusSelect = screen.getByLabelText('Trạng thái').closest('.ant-select');
    expect(statusSelect).not.toBeNull();
    expect(statusSelect).toHaveTextContent('Tất cả trạng thái');
  });

  it('AIM-13 rút gọn error_message dài 150 ký tự còn 60 ký tự kèm dấu ba chấm và hiện đủ trong tooltip khi hover hoặc focus bằng Tab', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const longError = 'E'.repeat(150);
    const expectedPreview = `${'E'.repeat(60)}…`;

    server.use(
      createJobsHandler(
        createJobsPage([{ ...JOB_FAILED, error_message: longError }]),
      ),
    );

    const { user } = renderAiMonitorRoute('/ai-monitor');

    const previewEl = await screen.findByText(expectedPreview);
    const errorCell = previewEl.closest('td');
    expect(errorCell).not.toBeNull();
    expect(errorCell?.textContent).toBe(expectedPreview);
    expect(errorCell?.textContent).not.toContain(longError);

    await user.hover(previewEl);
    const hoverTooltip = await screen.findByRole('tooltip');
    expect(hoverTooltip).toHaveTextContent(longError);

    await user.unhover(previewEl);
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).toBeNull();
    });

    const userIdCellText = screen.getByText('5eed0000…');
    userIdCellText.focus();
    await user.tab();
    expect(previewEl).toHaveFocus();

    const focusTooltip = await screen.findByRole('tooltip');
    expect(focusTooltip).toHaveTextContent(longError);
  });
});

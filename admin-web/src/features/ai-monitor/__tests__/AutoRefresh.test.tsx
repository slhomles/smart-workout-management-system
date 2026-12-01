/** Integration tests cho tự làm mới 30 giây và nút tạm dừng/tiếp tục (AIM-14, AIM-15). */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

function renderAiMonitorRoute(initialEntry = '/ai-monitor') {
  return renderRouterWithProviders(buildAppRoutes(), {
    initialEntries: [initialEntry],
  });
}

function createFakeTimerUser() {
  return userEvent.setup({
    delay: null,
    advanceTimers: vi.advanceTimersByTime,
  });
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AiMonitorPage — tự làm mới 30 giây và nút tạm dừng/tiếp tục (AIM-14, AIM-15)', () => {
  it('AIM-14 tự làm mới mỗi 30 giây, tăng đếm 1 → 2 → 3 và giữ nguyên dữ liệu cũ không hiện trạng thái tải lúc refetch nền', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAuthenticatedSession(ADMIN_ME);

    const requestedUrls: string[] = [];
    const secondFetchGate = createDeferred();

    server.use(
      createJobsHandler(async ({ request }) => {
        requestedUrls.push(request.url);
        if (requestedUrls.length === 2) {
          await secondFetchGate.promise;
        }
        return HttpResponse.json(createJobsPage([JOB_FAILED]));
      }),
    );

    const { container } = renderAiMonitorRoute('/ai-monitor');

    expect(await screen.findByText('8f0c2a4e…')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
    expect(screen.getByText('Tự làm mới mỗi 30 giây')).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS);

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(2);
    });

    // Trong lúc refetch nền đang chờ, dữ liệu cũ vẫn hiển thị và bảng không bật trạng thái tải.
    expect(screen.getByText('8f0c2a4e…')).toBeInTheDocument();
    expect(screen.getByText('Không giải mã được video H.265')).toBeInTheDocument();
    expect(container.querySelector('.ant-spin-spinning')).toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();

    secondFetchGate.resolve();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS);

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
    });
  });

  it('AIM-14 giữ nguyên tham số lọc và cursor hiện tại ở mọi request tự làm mới', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAuthenticatedSession(ADMIN_ME);

    const requestedUrls: string[] = [];
    const user = createFakeTimerUser();

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        const searchParams = new URL(request.url).searchParams;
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

    renderAiMonitorRoute('/ai-monitor?status=failed&from=2026-11-01&to=2026-11-10');

    expect(await screen.findByText('8f0c2a4e…')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Trang sau/ }));

    expect(await screen.findByText('c41d7e2a…')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS);
    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
    });

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS);
    await waitFor(() => {
      expect(requestedUrls).toHaveLength(4);
    });

    const autoRefreshRequests = requestedUrls.slice(2);
    expect(autoRefreshRequests).toHaveLength(2);
    for (const url of autoRefreshRequests) {
      const params = new URL(url).searchParams;
      expect(params.get('scope')).toBe('all');
      expect(params.get('limit')).toBe('20');
      expect(params.get('status')).toBe('failed');
      expect(params.get('created_from')).toBe('2026-11-01T00:00:00+07:00');
      expect(params.get('created_to')).toBe('2026-11-11T00:00:00+07:00');
      expect(params.get('cursor')).toBe('c2');
    }
  });

  it('AIM-15 bấm Tạm dừng tự làm mới dừng gọi API trong 90 giây và bấm Tiếp tục tự làm mới khôi phục chu kỳ 30 giây', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAuthenticatedSession(ADMIN_ME);

    const requestedUrls: string[] = [];
    const user = createFakeTimerUser();

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createJobsPage([JOB_FAILED]));
      }),
    );

    renderAiMonitorRoute('/ai-monitor');

    expect(await screen.findByText('8f0c2a4e…')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);

    const pauseButton = screen.getByRole('button', { name: 'Tạm dừng tự làm mới' });
    expect(pauseButton).toHaveAttribute('aria-pressed', 'false');
    expect(pauseButton).not.toHaveClass('ant-btn-primary');
    expect(screen.getByText('Tự làm mới mỗi 30 giây')).toBeInTheDocument();

    await user.click(pauseButton);

    const resumeButton = screen.getByRole('button', { name: 'Tiếp tục tự làm mới' });
    expect(resumeButton).toHaveAttribute('aria-pressed', 'true');
    expect(resumeButton).not.toHaveClass('ant-btn-primary');
    expect(screen.getByText('Đã tạm dừng tự làm mới')).toBeInTheDocument();
    expect(screen.queryByText('Tự làm mới mỗi 30 giây')).toBeNull();

    const countAfterPause = requestedUrls.length;
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS * 3);
    expect(requestedUrls).toHaveLength(countAfterPause);

    await user.click(resumeButton);

    const resumedPauseButton = screen.getByRole('button', { name: 'Tạm dừng tự làm mới' });
    expect(resumedPauseButton).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Tự làm mới mỗi 30 giây')).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_INTERVAL_MS);

    await waitFor(() => {
      expect(requestedUrls.length).toBeGreaterThanOrEqual(countAfterPause + 1);
    });
  });
});

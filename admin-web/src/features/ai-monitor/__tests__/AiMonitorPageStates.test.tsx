/** Kiểm thử trạng thái rỗng, lỗi + thử lại, 403, phân trang cursor và quyền riêng tư của AiMonitorPage (AIM-06..09, AIM-19). */
import { screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAppRoutes } from '@/app/router';
import {
  ADMIN_ME,
  apiError,
  renderRouterWithProviders,
  renderWithProviders,
  server,
} from '@/test';
import { AiMonitorPage } from '../pages/AiMonitorPage';
import {
  createJobsHandler,
  createJobsPage,
  JOB_COMPLETED,
  JOB_FAILED,
  JOB_QUEUED,
  setupAuthenticatedSession,
} from './handlers';

const ALLOWED_PRIVACY_REQUESTS = new Set([
  'GET /api/v1/auth/me',
  'GET /api/v1/ai/video-jobs',
]);

function assertDefaultQueryParams(urlString: string, expectedCursor: string | null) {
  const params = new URL(urlString).searchParams;
  expect(params.get('scope')).toBe('all');
  expect(params.get('limit')).toBe('20');
  expect(params.get('cursor')).toBe(expectedCursor);
  expect(params.get('set_id')).toBeNull();
  expect(params.get('sort')).toBeNull();
}

function getActiveSpinner(container: HTMLElement): Element | null {
  return container.querySelector('.ant-spin-spinning') ?? container.querySelector('[aria-busy="true"]');
}

afterEach(() => {
  server.events.removeAllListeners();
});

describe('AiMonitorPage — trạng thái rỗng, lỗi, 403, phân trang cursor và quyền riêng tư', () => {
  it('AIM-06 hiển thị trạng thái rỗng, khoá cả hai nút phân trang và không hiện tổng số hay số trang', async () => {
    const requestedUrls: string[] = [];

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(createJobsPage([], { next_cursor: null, has_more: false }));
      }),
    );

    const { container } = renderWithProviders(<AiMonitorPage />, { route: '/ai-monitor' });

    expect(await screen.findByText('Chưa có job video nào')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trang trước/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Trang sau/ })).toBeDisabled();
    expect(screen.queryByText(/Tổng/i)).toBeNull();
    expect(screen.queryByText(/Trang\s+\d+/i)).toBeNull();
    expect(container.querySelector('.ant-pagination')).toBeNull();

    expect(requestedUrls).toHaveLength(1);
    assertDefaultQueryParams(requestedUrls[0], null);
  });

  it('AIM-07 hiển thị ErrorState khi API trả 500, giữ trạng thái tải khi thử lại và hiện bảng khi thành công', async () => {
    let requestCount = 0;
    let resolveRetry!: () => void;
    const retryGate = new Promise<void>((resolve) => {
      resolveRetry = resolve;
    });

    server.use(
      createJobsHandler(async () => {
        requestCount += 1;
        if (requestCount === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi hệ thống nội bộ'), {
            status: 500,
          });
        }
        await retryGate;
        return HttpResponse.json(createJobsPage([JOB_FAILED]));
      }),
    );

    const { container, user } = renderWithProviders(<AiMonitorPage />, { route: '/ai-monitor' });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Lỗi hệ thống nội bộ');
    expect(requestCount).toBe(1);
    expect(screen.queryByRole('table')).toBeNull();

    await user.click(within(alert).getByRole('button', { name: /Thử lại/ }));

    await waitFor(() => {
      expect(requestCount).toBe(2);
    });
    expect(getActiveSpinner(container)).not.toBeNull();

    resolveRetry();

    expect(await screen.findByText('Thất bại')).toBeInTheDocument();
    expect(screen.getByText('8f0c2a4e…')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getActiveSpinner(container)).toBeNull();
  });

  it('AIM-08 hiển thị thông báo 403 và không hiện bảng dữ liệu khi API trả permission_denied', async () => {
    server.use(
      createJobsHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền đọc hàng đợi AI'), {
          status: 403,
        }),
      ),
    );

    const { container } = renderWithProviders(<AiMonitorPage />, { route: '/ai-monitor' });

    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Mã job' })).toBeNull();
    expect(container.querySelector('tr[data-row-key]')).toBeNull();
  });

  it('AIM-09 phân trang cursor đúng chiều Trang sau và Trang trước với đúng tham số request', async () => {
    const requestedUrls: string[] = [];

    server.use(
      createJobsHandler(({ request }) => {
        requestedUrls.push(request.url);
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor === 'c2') {
          return HttpResponse.json(
            createJobsPage([JOB_QUEUED], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createJobsPage([JOB_FAILED], { next_cursor: 'c2', has_more: true }),
        );
      }),
    );

    const { user } = renderWithProviders(<AiMonitorPage />, { route: '/ai-monitor' });

    expect(await screen.findByText('Thất bại')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
    assertDefaultQueryParams(requestedUrls[0], null);

    const prevButton = screen.getByRole('button', { name: /Trang trước/ });
    const nextButton = screen.getByRole('button', { name: /Trang sau/ });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);

    expect(await screen.findByText('Đang chờ')).toBeInTheDocument();
    expect(screen.queryByText('Thất bại')).toBeNull();
    expect(requestedUrls).toHaveLength(2);
    assertDefaultQueryParams(requestedUrls[1], 'c2');
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    await user.click(prevButton);

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
      expect(screen.getByText('Thất bại')).toBeInTheDocument();
      expect(screen.queryByText('Đang chờ')).toBeNull();
    });
    assertDefaultQueryParams(requestedUrls[2], null);
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();
  });

  it('AIM-19 không render phần tử media hay liên kết video và chỉ gọi GET /auth/me và GET /ai/video-jobs', async () => {
    const recordedRequests: string[] = [];
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createJobsHandler(
        createJobsPage([JOB_FAILED, JOB_COMPLETED], { next_cursor: null, has_more: false }),
      ),
    );
    server.events.on('request:start', ({ request }) => {
      recordedRequests.push(`${request.method} ${new URL(request.url).pathname}`);
    });

    const { container } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/ai-monitor'],
    });

    expect(await screen.findByText('8f0c2a4e…')).toBeInTheDocument();
    expect(screen.getByText('1a2b3c4d…')).toBeInTheDocument();

    expect(container.querySelectorAll('video, audio, img, iframe, source')).toHaveLength(0);
    expect(container.querySelectorAll('a[href*="/media"]')).toHaveLength(0);
    expect(container.querySelectorAll('a[href*="video"]')).toHaveLength(0);
    expect(container.querySelectorAll('a[href*="/source-video"], a[href*="/result"]')).toHaveLength(
      0,
    );

    expect(recordedRequests).toContain('GET /api/v1/auth/me');
    expect(recordedRequests).toContain('GET /api/v1/ai/video-jobs');
    for (const req of recordedRequests) {
      expect(ALLOWED_PRIVACY_REQUESTS.has(req)).toBe(true);
      expect(req).not.toMatch(/\/media\/|\/source-video|\/result/);
    }
  });
});

/** Integration tests cho xử lý lỗi API theo error.code, trợ năng và prefers-reduced-motion (ADMD-12, ADMD-13). */
import { renderHook, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STATUS_META } from '@/components/common';
import { apiError, renderWithProviders, server } from '@/test';
import { usePrefersReducedMotion } from '../hooks';
import { DashboardPage } from '../pages/DashboardPage';
import { REDUCED_MOTION_QUERY, getPrefersReducedMotion } from '../utils';
import { createSystemSummaryFixture, createSystemSummaryHandler } from './handlers';
import { mockRechartsContainerSize, renderDashboardRoute } from './test-utils';

const USER_STATUS_KEYS = ['active', 'pending_verification', 'locked', 'disabled'] as const;
const JOB_STATUS_KEYS = ['queued', 'processing', 'completed', 'failed', 'cancelled'] as const;

describe('DashboardPage — xử lý lỗi API theo error.code (ADMD-12)', () => {
  beforeEach(() => {
    mockRechartsContainerSize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ADMD-12 (a) hiện ErrorState khi nhận 500 internal_error và gọi lại thành công khi bấm Thử lại', async () => {
    let requestCount = 0;
    const fixture = createSystemSummaryFixture();

    server.use(
      createSystemSummaryHandler(() => {
        requestCount += 1;
        if (requestCount === 1) {
          return HttpResponse.json(
            apiError('internal_error', 'Hệ thống tạm thời gặp sự cố'),
            { status: 500 },
          );
        }
        return HttpResponse.json(fixture);
      }),
    );

    const { user } = renderDashboardRoute('/dashboard');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Hệ thống tạm thời gặp sự cố');
    expect(requestCount).toBe(1);

    const retryButton = within(alert).getByRole('button', { name: /Thử lại/i });
    await user.click(retryButton);

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(within(kpiRegion).getByText('42')).toBeInTheDocument();
    expect(requestCount).toBe(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ADMD-12 (b) hiện thông báo không có quyền khi API trả 403 permission_denied', async () => {
    server.use(
      createSystemSummaryHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền truy cập'), { status: 403 }),
      ),
    );

    renderDashboardRoute('/dashboard');

    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
  });

  it('ADMD-12 (c) hiện cảnh báo role="alert" chứa chi tiết lỗi khi API trả 422 validation_error và không crash', async () => {
    server.use(
      createSystemSummaryHandler(() =>
        HttpResponse.json(
          apiError('validation_error', 'Dữ liệu truy vấn không hợp lệ', [
            { field: 'from', message: 'Khoảng ngày tối đa 90 ngày', code: 'value_error' },
          ]),
          { status: 422 },
        ),
      ),
    );

    renderDashboardRoute('/dashboard');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Khoảng ngày tối đa 90 ngày');
    expect(screen.getByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument();
    expect(
      within(alert).getByRole('button', { name: 'Đặt lại 30 ngày gần nhất' }),
    ).toBeInTheDocument();
  });
});

describe('DashboardPage — trợ năng kiểm bằng máy và prefers-reduced-motion (ADMD-13)', () => {
  beforeEach(() => {
    mockRechartsContainerSize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ADMD-13 (a) có đúng một h1 "Tổng quan" và tiêu đề hai khối biểu đồ là h2', async () => {
    server.use(createSystemSummaryHandler(createSystemSummaryFixture()));

    renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });

    const h1Headings = screen.getAllByRole('heading', { level: 1 });
    expect(h1Headings).toHaveLength(1);
    expect(h1Headings[0]).toHaveTextContent('Tổng quan');

    const h2Headings = screen.getAllByRole('heading', { level: 2 });
    const h2Names = h2Headings.map((el) => el.textContent?.trim());
    expect(h2Names).toEqual(['Buổi tập hoàn thành theo ngày', 'Lượt dùng AI theo ngày']);
  });

  it('ADMD-13 (b) nút làm mới tìm được qua aria-label, gửi lại request và khoá bấm lặp khi đang tải', async () => {
    let requestCount = 0;
    let resolveRefetch!: () => void;
    const refetchGate = new Promise<void>((resolve) => {
      resolveRefetch = resolve;
    });

    const initialFixture = createSystemSummaryFixture({
      workouts: { completed_sessions_total: 42, total_volume_kg: 12500.5 },
    });
    const refreshedFixture = createSystemSummaryFixture({
      workouts: { completed_sessions_total: 55, total_volume_kg: 16800 },
    });

    server.use(
      createSystemSummaryHandler(async () => {
        requestCount += 1;
        if (requestCount === 1) {
          return HttpResponse.json(initialFixture);
        }
        await refetchGate;
        return HttpResponse.json(refreshedFixture);
      }),
    );

    const { user } = renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(within(kpiRegion).getByText('42')).toBeInTheDocument();
    expect(requestCount).toBe(1);

    const refreshButton = screen.getByRole('button', { name: 'Làm mới dữ liệu' });
    expect(refreshButton).toBeEnabled();

    await user.click(refreshButton);

    await waitFor(() => {
      expect(refreshButton).toBeDisabled();
      expect(requestCount).toBe(2);
    });

    // Nút đang tải bị khoá nên thao tác bấm lặp không gửi thêm request.
    await user.click(refreshButton);
    expect(requestCount).toBe(2);

    resolveRefetch();

    await waitFor(() => {
      expect(refreshButton).toBeEnabled();
    });
    expect(await within(kpiRegion).findByText('55')).toBeInTheDocument();
    expect(requestCount).toBe(2);
  });

  it('ADMD-13 (c) mọi StatusTag user và job video đều hiển thị nhãn tiếng Việt, không lộ mã tiếng Anh', async () => {
    server.use(createSystemSummaryHandler(createSystemSummaryFixture()));

    renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });

    for (const status of [...USER_STATUS_KEYS, ...JOB_STATUS_KEYS]) {
      const vietnameseLabel = STATUS_META[status].label;
      expect(within(kpiRegion).getByText(new RegExp(`^${vietnameseLabel}:\\s*\\d+`))).toBeInTheDocument();
    }

    const visibleText = kpiRegion.textContent ?? '';
    for (const rawCode of [...USER_STATUS_KEYS, ...JOB_STATUS_KEYS]) {
      expect(visibleText).not.toMatch(new RegExp(`\\b${rawCode}\\b`));
    }
  });

  it('ADMD-13 (d) nhận diện prefers-reduced-motion: reduce để tắt hoạt ảnh cho Recharts', async () => {
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === REDUCED_MOTION_QUERY,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    expect(getPrefersReducedMotion()).toBe(true);
    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(true);

    server.use(createSystemSummaryHandler(createSystemSummaryFixture()));
    const { container } = renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    await screen.findByRole('heading', { level: 2, name: 'Buổi tập hoàn thành theo ngày' });
    expect(matchMediaSpy).toHaveBeenCalledWith(REDUCED_MOTION_QUERY);
    expect(container.querySelectorAll('.recharts-wrapper')).toHaveLength(2);
  });
});

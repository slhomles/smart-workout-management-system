/** Integration tests cho bộ lọc khoảng ngày, đồng bộ URL và kiểm tra biên (ADMD-07, ADMD-08, ADMD-09). */
import { screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test';
import { createSystemSummaryFixture, createSystemSummaryHandler } from './handlers';
import { mockRechartsContainerSize, renderDashboardRoute } from './test-utils';

describe('DashboardPage — bộ lọc khoảng ngày, đồng bộ URL và kiểm tra biên', () => {
  beforeEach(() => {
    mockRechartsContainerSize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ADMD-07 đọc bộ lọc from/to từ URL query string, gửi đúng request và hiển thị trên RangePicker', async () => {
    const requestedUrls: string[] = [];
    const fixture = createSystemSummaryFixture({
      start_date: '2026-10-01',
      end_date: '2026-10-15',
    });

    server.use(
      createSystemSummaryHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(fixture);
      }),
    );

    renderDashboardRoute('/dashboard?from=2026-10-01&to=2026-10-15');

    await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });

    expect(requestedUrls).toHaveLength(1);
    const params = new URL(requestedUrls[0]).searchParams;
    expect(params.get('from')).toBe('2026-10-01');
    expect(params.get('to')).toBe('2026-10-15');

    const startInput = screen.getByPlaceholderText('Từ ngày');
    const endInput = screen.getByPlaceholderText('Đến ngày');
    expect(startInput).toHaveValue('01/10/2026');
    expect(endInput).toHaveValue('15/10/2026');
  });

  it('ADMD-08 đổi khoảng ngày trên RangePicker cập nhật URL/số liệu và xoá bộ lọc quay về mặc định', async () => {
    const requestedUrls: string[] = [];
    const defaultFixture = createSystemSummaryFixture({
      workouts: { completed_sessions_total: 42, total_volume_kg: 12500.5 },
    });
    const novemberFixture = createSystemSummaryFixture({
      start_date: '2026-11-01',
      end_date: '2026-11-10',
      workouts: { completed_sessions_total: 99, total_volume_kg: 31200 },
    });

    server.use(
      createSystemSummaryHandler(({ request }) => {
        requestedUrls.push(request.url);
        const searchParams = new URL(request.url).searchParams;
        if (searchParams.get('from') === '2026-11-01' && searchParams.get('to') === '2026-11-10') {
          return HttpResponse.json(novemberFixture);
        }
        return HttpResponse.json(defaultFixture);
      }),
    );

    const { container, router, user } = renderDashboardRoute('/dashboard');

    const initialKpi = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(within(initialKpi).getByText('42')).toBeInTheDocument();
    expect(within(initialKpi).getByText(/12\.500,5 kg/)).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
    expect(new URL(requestedUrls[0]).searchParams.get('from')).toBeNull();
    expect(new URL(requestedUrls[0]).searchParams.get('to')).toBeNull();

    const startInput = screen.getByPlaceholderText('Từ ngày');
    const endInput = screen.getByPlaceholderText('Đến ngày');
    await user.click(startInput);
    await user.type(startInput, '01/11/2026{Enter}');
    await user.type(endInput, '10/11/2026{Enter}');

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('from')).toBe('2026-11-01');
      expect(locationParams.get('to')).toBe('2026-11-10');
    });

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(2);
    });
    const filteredParams = new URL(requestedUrls[1]).searchParams;
    expect(filteredParams.get('from')).toBe('2026-11-01');
    expect(filteredParams.get('to')).toBe('2026-11-10');

    const updatedKpi = screen.getByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(await within(updatedKpi).findByText('99')).toBeInTheDocument();
    expect(within(updatedKpi).getByText(/31\.200 kg/)).toBeInTheDocument();

    const pickerWrapper = container.querySelector('.ant-picker');
    expect(pickerWrapper).not.toBeNull();
    await user.hover(pickerWrapper as HTMLElement);
    const clearButton = container.querySelector('.ant-picker-clear');
    expect(clearButton).not.toBeNull();
    await user.click(clearButton as HTMLElement);

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('from')).toBeNull();
      expect(locationParams.get('to')).toBeNull();
    });

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
    });
    const resetParams = new URL(requestedUrls[2]).searchParams;
    expect(resetParams.get('from')).toBeNull();
    expect(resetParams.get('to')).toBeNull();

    const restoredKpi = screen.getByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(await within(restoredKpi).findByText('42')).toBeInTheDocument();
  });

  it('ADMD-09 (a) chặn khoảng 91 ngày, không gọi API và bấm đặt lại tải dữ liệu mặc định', async () => {
    const requestedUrls: string[] = [];
    const summarySpy = vi.fn();

    server.use(
      createSystemSummaryHandler(({ request }) => {
        summarySpy();
        requestedUrls.push(request.url);
        return HttpResponse.json(createSystemSummaryFixture());
      }),
    );

    const { router, user } = renderDashboardRoute('/dashboard?from=2026-01-01&to=2026-04-01');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('90 ngày');
    expect(summarySpy).toHaveBeenCalledTimes(0);

    await user.click(screen.getByRole('button', { name: 'Đặt lại 30 ngày gần nhất' }));

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('from')).toBeNull();
      expect(locationParams.get('to')).toBeNull();
    });

    await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(summarySpy).toHaveBeenCalledTimes(1);
    const resetParams = new URL(requestedUrls[0]).searchParams;
    expect(resetParams.get('from')).toBeNull();
    expect(resetParams.get('to')).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Buổi tập hoàn thành theo ngày' }),
    ).toBeInTheDocument();
  });

  it('ADMD-09 (b) chặn khoảng ngày có from > to, không gọi API và bấm đặt lại tải dữ liệu mặc định', async () => {
    const requestedUrls: string[] = [];
    const summarySpy = vi.fn();

    server.use(
      createSystemSummaryHandler(({ request }) => {
        summarySpy();
        requestedUrls.push(request.url);
        return HttpResponse.json(createSystemSummaryFixture());
      }),
    );

    const { router, user } = renderDashboardRoute('/dashboard?from=2026-03-10&to=2026-03-01');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc');
    expect(summarySpy).toHaveBeenCalledTimes(0);

    await user.click(screen.getByRole('button', { name: 'Đặt lại 30 ngày gần nhất' }));

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('from')).toBeNull();
      expect(locationParams.get('to')).toBeNull();
    });

    await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(summarySpy).toHaveBeenCalledTimes(1);
    const resetParams = new URL(requestedUrls[0]).searchParams;
    expect(resetParams.get('from')).toBeNull();
    expect(resetParams.get('to')).toBeNull();
  });
});

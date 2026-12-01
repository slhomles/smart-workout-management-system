/** Integration tests cho DashboardPage và registry/RBAC (ADMD-03, ADMD-04, ADMD-05, ADMD-06, ADMD-10, ADMD-11). */
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAppRoutes } from '@/app/router';
import { saveSessionTokens } from '@/services/api/session';
import {
  ADMIN_ME,
  EDITOR_ME,
  apiUrl,
  renderRouterWithProviders,
  renderWithProviders,
  server,
} from '@/test';
import type { MeResponse } from '@/types/auth';
import { dashboardFeature } from '../index';
import { DashboardPage } from '../pages/DashboardPage';
import { buildAiUsageChartSummary, buildWorkoutChartSummary } from '../utils';
import {
  createEmptySystemSummaryFixture,
  createSystemSummaryFixture,
  createSystemSummaryHandler,
} from './handlers';

describe('DashboardPage — tải dữ liệu, KPI, biểu đồ và trạng thái', () => {
  beforeEach(() => {
    // jsdom không tính layout nên clientWidth/clientHeight = 0; vì setup.ts gắn ResizeObserverStub,
    // Recharts v3 sẽ đo lại 0 và ghi đè initialDimension trừ khi container có kích thước dương.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('recharts-responsive-container') ? 640 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('recharts-responsive-container') ? 300 : 0;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ADMD-05 tải mặc định không gửi from/to và hiển thị đầy đủ 4 nhóm thẻ KPI', async () => {
    const requestedUrls: string[] = [];
    const fixture = createSystemSummaryFixture();
    server.use(
      createSystemSummaryHandler(({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(fixture);
      }),
    );

    renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    expect(screen.getByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument();
    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });

    expect(requestedUrls).toHaveLength(1);
    const requestUrl = new URL(requestedUrls[0]);
    expect(requestUrl.searchParams.get('from')).toBeNull();
    expect(requestUrl.searchParams.get('to')).toBeNull();

    expect(screen.getByText(/Múi giờ thống kê:\s*UTC/i)).toBeInTheDocument();

    expect(within(kpiRegion).getByText('Người dùng')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('15')).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/\+2 mới/i)).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Hoạt động: 12')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Chờ xác thực: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Đã khoá: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Vô hiệu hoá: 1')).toBeInTheDocument();

    expect(within(kpiRegion).getByText('Buổi tập hoàn thành')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('42')).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/12\.500,5 kg/)).toBeInTheDocument();

    expect(within(kpiRegion).getByText('Lượt dùng AI')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('18')).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/Phân tích tư thế:\s*8/)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/Quét thiết bị:\s*6/)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/Job video:\s*4/)).toBeInTheDocument();

    expect(within(kpiRegion).getByText('Job video lỗi')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Đang chờ: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Đang xử lý: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Hoàn thành: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Thất bại: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Đã huỷ: 0')).toBeInTheDocument();
  });

  it('ADMD-06 hiển thị đủ 2 biểu đồ Recharts kèm tiêu đề h2, trục, chú thích và tóm tắt bằng chữ', async () => {
    const fixture = createSystemSummaryFixture();
    server.use(createSystemSummaryHandler(fixture));

    const { container } = renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Buổi tập hoàn thành theo ngày' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Lượt dùng AI theo ngày' }),
    ).toBeInTheDocument();

    expect(screen.getAllByText('Ngày (UTC)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Buổi tập')).toBeInTheDocument();
    expect(screen.getByText('Lượt')).toBeInTheDocument();

    const workoutChartSection = screen.getByRole('region', {
      name: 'Buổi tập hoàn thành theo ngày',
    });
    expect(within(workoutChartSection).getByText('Buổi tập hoàn thành')).toBeInTheDocument();
    expect(
      within(workoutChartSection).getByText(buildWorkoutChartSummary(fixture)),
    ).toBeInTheDocument();

    const aiChartSection = screen.getByRole('region', {
      name: 'Lượt dùng AI theo ngày',
    });
    expect(within(aiChartSection).getByText('Phân tích tư thế')).toBeInTheDocument();
    expect(within(aiChartSection).getByText('Quét thiết bị')).toBeInTheDocument();
    expect(within(aiChartSection).getByText('Job video')).toBeInTheDocument();
    expect(within(aiChartSection).getByText(buildAiUsageChartSummary(fixture))).toBeInTheDocument();

    expect(container.querySelectorAll('.recharts-wrapper').length).toBe(2);
  });

  it('ADMD-10 hiển thị Skeleton khi đang tải và thay bằng dữ liệu thật sau khi hoàn tất', async () => {
    const fixture = createSystemSummaryFixture();
    let resolveResponse!: () => void;
    const pendingGate = new Promise<void>((resolve) => {
      resolveResponse = resolve;
    });

    server.use(
      createSystemSummaryHandler(async () => {
        await pendingGate;
        return HttpResponse.json(fixture);
      }),
    );

    const { container } = renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    expect(container.querySelectorAll('.ant-skeleton').length).toBeGreaterThanOrEqual(6);
    expect(screen.queryByText(/Chưa có dữ liệu/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    resolveResponse();

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(within(kpiRegion).getByText(/12\.500,5 kg/)).toBeInTheDocument();
    await waitFor(() => {
      expect(container.querySelectorAll('.ant-skeleton')).toHaveLength(0);
    });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Buổi tập hoàn thành theo ngày' }),
    ).toBeInTheDocument();
  });

  it('ADMD-11 giữ ảnh chụp user trên KPI và hiển thị trạng thái rỗng ở cả hai biểu đồ khi daily toàn 0', async () => {
    const emptyFixture = createEmptySystemSummaryFixture();
    server.use(createSystemSummaryHandler(emptyFixture));

    const { container } = renderWithProviders(<DashboardPage />, { route: '/dashboard' });

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' });
    expect(within(kpiRegion).getByText('15')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Hoạt động: 12')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Chờ xác thực: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Đã khoá: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('Vô hiệu hoá: 1')).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/0 kg/)).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Buổi tập hoàn thành theo ngày' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Lượt dùng AI theo ngày' }),
    ).toBeInTheDocument();

    const emptyDescriptions = screen.getAllByText(/Chưa có dữ liệu.*khoảng ngày khác/i);
    expect(emptyDescriptions).toHaveLength(2);
    expect(container.querySelectorAll('.recharts-wrapper')).toHaveLength(0);
  });
});

function setupAuthenticatedSession(persona: MeResponse) {
  saveSessionTokens({
    access_token: `acc-${persona.id}`,
    refresh_token: `ref-${persona.id}`,
    device_id: `dev-${persona.id}`,
  });
  server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(persona)));
}

describe('Dashboard feature registry, sidebar và phân quyền route', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('recharts-responsive-container') ? 640 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('recharts-responsive-container') ? 300 : 0;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ADMD-03 (a) với ADMIN_ME: sidebar có mục "Tổng quan", / tự chuyển tới /dashboard và hiển thị h1 "Tổng quan"', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(createSystemSummaryHandler(createSystemSummaryFixture()));

    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tổng quan' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/dashboard');
    });

    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(sidebar).getByText('Tổng quan')).toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' }),
    ).toBeInTheDocument();
  });

  it('ADMD-03 (b) với EDITOR_ME: sidebar không hiển thị mục "Tổng quan" khi truy cập /', async () => {
    setupAuthenticatedSession(EDITOR_ME);
    server.use(createSystemSummaryHandler(createSystemSummaryFixture()));

    const { router } = renderRouterWithProviders(buildAppRoutes([dashboardFeature]), {
      initialEntries: ['/'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bảng điều khiển quản trị' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');

    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(sidebar).queryByText('Tổng quan')).toBeNull();
    expect(screen.queryByText('Tổng quan')).toBeNull();
  });

  it('ADMD-04 với EDITOR_ME: mở thẳng /dashboard hiển thị trang 403 và không gọi /reports/system-summary', async () => {
    setupAuthenticatedSession(EDITOR_ME);
    const summarySpy = vi.fn();
    server.use(
      createSystemSummaryHandler(() => {
        summarySpy();
        return HttpResponse.json(createSystemSummaryFixture());
      }),
    );

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/dashboard'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(summarySpy).toHaveBeenCalledTimes(0);
  });
});

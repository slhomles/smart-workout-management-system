/** Helper dùng chung cho các bộ test tích hợp của DashboardPage. */
import { vi } from 'vitest';
import { renderRouterWithProviders } from '@/test';
import { DashboardPage } from '../pages/DashboardPage';

/** Giả lập kích thước dương cho ResponsiveContainer của Recharts v3 trong jsdom. */
export function mockRechartsContainerSize() {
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
}

export function renderDashboardRoute(initialEntry = '/dashboard') {
  return renderRouterWithProviders([{ path: '/dashboard', element: <DashboardPage /> }], {
    initialEntries: [initialEntry],
  });
}

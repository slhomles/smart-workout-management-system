/** Định nghĩa feature Tổng quan (dashboard) cho registry admin-web (admin-web-standards.md §2, §4.1). */
import { DashboardOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import type { FeatureDef } from '@/app/features';
import { DashboardPage } from './pages/DashboardPage';

const SYSTEM_REPORT_READ_PERMISSION = 'system_report:read';

export const dashboardFeature: FeatureDef = {
  key: 'dashboard',
  permission: SYSTEM_REPORT_READ_PERMISSION,
  menu: {
    key: 'dashboard',
    label: 'Tổng quan',
    path: '/dashboard',
    icon: createElement(DashboardOutlined, { 'aria-hidden': true }),
    permission: SYSTEM_REPORT_READ_PERMISSION,
  },
  routes: [
    {
      path: '/dashboard',
      element: createElement(DashboardPage),
      permission: SYSTEM_REPORT_READ_PERMISSION,
    },
  ],
};

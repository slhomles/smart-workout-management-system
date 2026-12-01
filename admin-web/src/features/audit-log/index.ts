/** Định nghĩa feature Nhật ký (audit-log) cho registry admin-web (admin-web-standards.md §2, §4.1). */
import { AuditOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import type { FeatureDef } from '@/app/features';
import { AuditLogPage } from './pages/AuditLogPage';

const AUDIT_LOG_READ_PERMISSION = 'audit_log:read';

export const auditLogFeature: FeatureDef = {
  key: 'audit-log',
  permission: AUDIT_LOG_READ_PERMISSION,
  menu: {
    key: 'audit-log',
    label: 'Nhật ký',
    path: '/audit-logs',
    icon: createElement(AuditOutlined, { 'aria-hidden': true }),
    permission: AUDIT_LOG_READ_PERMISSION,
  },
  routes: [
    {
      path: '/audit-logs',
      element: createElement(AuditLogPage),
      permission: AUDIT_LOG_READ_PERMISSION,
    },
  ],
};

/** Hàm gọi API nhật ký thao tác quản trị và tìm người dùng qua Axios client chung. */
import { api } from '@/services/api/client';
import type { Page } from '@/types/api';
import type { AuditLog, AuditLogListParams, AuditUserOption } from './types';
import { AUDIT_LOG_PAGE_LIMIT } from './utils';

export async function listAuditLogs(params: AuditLogListParams): Promise<Page<AuditLog>> {
  const res = await api.get<Page<AuditLog>>('/audit-logs', { params });
  return res.data;
}

export async function searchUsers(q: string): Promise<Page<AuditUserOption>> {
  const res = await api.get<Page<AuditUserOption>>('/users', {
    params: {
      q: q.trim(),
      limit: AUDIT_LOG_PAGE_LIMIT,
    },
  });
  return res.data;
}

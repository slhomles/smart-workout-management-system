/** Hooks TanStack Query cho danh sách nhật ký thao tác và gợi ý người dùng. */
import { useQuery } from '@tanstack/react-query';
import type { Page } from '@/types/api';
import { listAuditLogs, searchUsers } from './api';
import type { AuditLog, AuditLogFilters, AuditUserOption } from './types';
import { toApiParams } from './utils';

export const AUDIT_LOGS_QUERY_KEY = ['audit-log', 'list'] as const;
export const AUDIT_USER_OPTIONS_QUERY_KEY = ['audit-log', 'user-options'] as const;

type QueryEnableOption = {
  enabled?: boolean;
};

export function useAuditLogs(
  filters: AuditLogFilters,
  cursor: string | null,
  options?: QueryEnableOption,
) {
  const params = toApiParams(filters, cursor);
  return useQuery<Page<AuditLog>>({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, params],
    queryFn: () => listAuditLogs(params),
    enabled: options?.enabled ?? true,
  });
}

export function useUserOptions(q: string, options?: QueryEnableOption) {
  const normalizedQuery = q.trim();
  return useQuery<Page<AuditUserOption>>({
    queryKey: [...AUDIT_USER_OPTIONS_QUERY_KEY, normalizedQuery],
    queryFn: () => searchUsers(normalizedQuery),
    enabled: options?.enabled ?? true,
  });
}

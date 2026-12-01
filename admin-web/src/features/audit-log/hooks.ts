/** Hooks TanStack Query cho danh sách nhật ký thao tác và gợi ý người dùng. */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { Page } from '@/types/api';
import { listAuditLogs, searchUsers } from './api';
import type { AuditLog, AuditLogFilters, AuditUserOption } from './types';
import { toApiParams } from './utils';

export const AUDIT_LOGS_QUERY_KEY = ['audit-log', 'list'] as const;
export const AUDIT_USER_OPTIONS_QUERY_KEY = ['audit-log', 'user-options'] as const;
export const USER_SEARCH_DEBOUNCE_MS = 300;

type QueryEnableOption = {
  enabled?: boolean;
};

export function useDebouncedValue(value: string, delayMs = USER_SEARCH_DEBOUNCE_MS): string {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [value, delayMs]);

  return debouncedValue;
}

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
  const debouncedQuery = useDebouncedValue(q.trim(), USER_SEARCH_DEBOUNCE_MS);
  const isEnabled = (options?.enabled ?? true) && debouncedQuery.length > 0;
  return useQuery<Page<AuditUserOption>>({
    queryKey: [...AUDIT_USER_OPTIONS_QUERY_KEY, debouncedQuery],
    queryFn: () => searchUsers(debouncedQuery),
    enabled: isEnabled,
  });
}

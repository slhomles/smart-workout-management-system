/** Hàm gọi API thống kê hệ thống qua Axios client dùng chung (admin-web-standards.md §3). */
import { api } from '@/services/api/client';
import type { SystemSummaryParams, SystemSummaryResponse } from './types';

export async function fetchSystemSummary(
  params: SystemSummaryParams = {},
): Promise<SystemSummaryResponse> {
  const query: SystemSummaryParams = {};
  if (params.from) {
    query.from = params.from;
  }
  if (params.to) {
    query.to = params.to;
  }
  const res = await api.get<SystemSummaryResponse>('/reports/system-summary', {
    params: query,
  });
  return res.data;
}

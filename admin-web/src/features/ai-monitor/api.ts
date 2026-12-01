/** Hàm gọi API danh sách job video quản trị và chạy lại job lỗi qua Axios client chung. */
import { api } from '@/services/api/client';
import type { Page } from '@/types/api';
import type { AdminVideoJob, AdminVideoJobListParams } from './types';

export async function listAdminVideoJobs(
  params: AdminVideoJobListParams,
): Promise<Page<AdminVideoJob>> {
  const res = await api.get<Page<AdminVideoJob>>('/ai/video-jobs', { params });
  return res.data;
}

export async function retryVideoJob(jobId: string): Promise<AdminVideoJob> {
  const res = await api.post<AdminVideoJob>(
    `/ai/video-jobs/${encodeURIComponent(jobId)}/retry`,
  );
  return res.data;
}

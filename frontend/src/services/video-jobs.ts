/**
 * Service job phân tích video `/ai/video-jobs` (spec fe-video-analysis §2.3; `06-ai-contracts.md` §3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 */
import type { Page } from '@/types/page';
import type { CreateVideoJobRequest, ListVideoJobsParams, VideoJob } from '@/types/video-jobs';

import { api } from './api/client';

const VIDEO_JOBS = '/ai/video-jobs';

export async function listVideoJobs(params: ListVideoJobsParams): Promise<Page<VideoJob>> {
  const res = await api.get<Page<VideoJob>>(VIDEO_JOBS, { params });
  return res.data;
}

/** Server trả 202: job mới ở trạng thái `queued`, worker xử lý bất đồng bộ. */
export async function createVideoJob(body: CreateVideoJobRequest): Promise<VideoJob> {
  const res = await api.post<VideoJob>(VIDEO_JOBS, body);
  return res.data;
}

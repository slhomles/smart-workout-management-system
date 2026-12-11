/** Hook lấy chi tiết job phân tích video `GET /ai/video-jobs/{jobId}` (tempo, rep_events, posture_issues). */
import { skipToken, useQuery } from '@tanstack/react-query';

import { getVideoJobDetail } from '@/services/video-jobs';

export function videoJobDetailQueryKey(jobId: string) {
  return ['video-job-detail', jobId] as const;
}

export function useVideoJobDetail(jobId: string, enabled: boolean) {
  return useQuery({
    queryKey: videoJobDetailQueryKey(jobId),
    queryFn: enabled ? () => getVideoJobDetail(jobId) : skipToken,
    enabled,
    staleTime: 60_000,
  });
}

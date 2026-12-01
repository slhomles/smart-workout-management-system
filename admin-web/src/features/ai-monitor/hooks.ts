/** Hooks TanStack Query cho danh sách job phân tích video và thao tác chạy lại job lỗi. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Page } from '@/types/api';
import { listAdminVideoJobs, retryVideoJob } from './api';
import type { AdminVideoJob, AiJobFilters } from './types';
import { AUTO_REFRESH_INTERVAL_MS, toApiParams } from './utils';

export const AI_VIDEO_JOBS_QUERY_KEY = ['ai-monitor', 'video-jobs'] as const;

type QueryEnableOption = {
  enabled?: boolean;
};

export function useAdminVideoJobs(
  filters: AiJobFilters,
  cursor: string | null,
  isAutoRefresh: boolean,
  options?: QueryEnableOption,
) {
  const params = toApiParams(filters, cursor);
  return useQuery<Page<AdminVideoJob>>({
    queryKey: [...AI_VIDEO_JOBS_QUERY_KEY, params],
    queryFn: () => listAdminVideoJobs(params),
    refetchInterval: isAutoRefresh ? AUTO_REFRESH_INTERVAL_MS : false,
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
  });
}

export function useRetryVideoJob() {
  const queryClient = useQueryClient();

  const invalidateVideoJobs = useCallback(
    () => queryClient.invalidateQueries({ queryKey: AI_VIDEO_JOBS_QUERY_KEY }),
    [queryClient],
  );

  const mutation = useMutation<AdminVideoJob, unknown, string>({
    mutationFn: retryVideoJob,
    onSuccess: () => {
      void invalidateVideoJobs();
    },
  });

  return {
    ...mutation,
    invalidateVideoJobs,
  };
}

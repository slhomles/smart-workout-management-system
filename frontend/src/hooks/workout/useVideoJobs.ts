/**
 * Các lần phân tích video của một hiệp `GET /ai/video-jobs?set_id=` (spec fe-video-analysis §2.2 ý 5, ý 7; §2.3 "Hook"),
 * phân trang cursor bằng `useInfiniteQuery` (Claude_api_respone.md §5; frontend-standards §3).
 * Tự tải lại theo chu kỳ khi còn job chờ (`videoJobsRefetchInterval`, spec §6 ý 4); job vừa `completed` thì
 * invalidate buổi tập, vì backend đã ghi đè `reps`/`source = 'ai_video'` của hiệp (set-rep-tempo SRT-16).
 */
import { type InfiniteData, skipToken, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { WORKOUT_SESSIONS_QUERY_KEY } from '@/hooks/workout/useStartPlanDay';
import { newlyCompletedIds, videoJobsRefetchInterval } from '@/screens/workout/video/video-job-format';
import { listVideoJobs, uploadVideoJob } from '@/services/video-jobs';
import type { Page } from '@/types/page';
import type { ListVideoJobsParams, UploadVideoJobInput, VideoJob } from '@/types/video-jobs';

export const VIDEO_JOBS_PAGE_SIZE = 20;
export const MY_VIDEO_JOBS_QUERY_KEY = ['video-jobs', 'my'] as const;

export function videoJobsQueryKey(setId: number | null) {
  return ['video-jobs', setId] as const;
}

/** Trang đầu không gửi `cursor`; cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo. */
function videoJobsParams(setId: number | undefined, cursor: string | undefined): ListVideoJobsParams {
  const params: ListVideoJobsParams = { limit: VIDEO_JOBS_PAGE_SIZE };
  if (setId !== undefined) params.set_id = setId;
  if (cursor) params.cursor = cursor;
  return params;
}

function nextVideoJobsCursor(page: Page<VideoJob>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

/** Mọi job của các trang đã tải, giữ đúng thứ tự server trả. */
export function videoJobsOf(data: InfiniteData<Page<VideoJob>> | undefined): VideoJob[] {
  return data?.pages.flatMap((page) => page.data) ?? [];
}

/**
 * So job của lần dữ liệu trước và lần này; có job vừa `completed` thì invalidate `['workout-sessions']` một lần
 * cho mỗi lần dữ liệu đổi. Lần dữ liệu đầu (chưa có lần trước) không invalidate.
 */
function useInvalidateSessionsOnCompleted(data: InfiniteData<Page<VideoJob>> | undefined): void {
  const queryClient = useQueryClient();
  const previousJobsRef = useRef<VideoJob[] | undefined>(undefined);
  useEffect(() => {
    if (data === undefined) return;
    const jobs = videoJobsOf(data);
    if (newlyCompletedIds(previousJobsRef.current, jobs).length > 0) {
      void queryClient.invalidateQueries({ queryKey: WORKOUT_SESSIONS_QUERY_KEY });
    }
    previousJobsRef.current = jobs;
  }, [data, queryClient]);
}

/** `setId = null` (tham số sai hoặc chưa có quyền `ai:use`) thì không gọi API. */
export function useVideoJobs(setId: number | null) {
  const query = useInfiniteQuery({
    queryKey: videoJobsQueryKey(setId),
    // `skipToken` để kiểu của `setId` trong queryFn là `number`, không cần ép kiểu.
    queryFn: setId === null ? skipToken : ({ pageParam }) => listVideoJobs(videoJobsParams(setId, pageParam)),
    enabled: setId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextVideoJobsCursor,
    refetchInterval: (current) => videoJobsRefetchInterval(videoJobsOf(current.state.data)),
  });
  useInvalidateSessionsOnCompleted(query.data);
  return query;
}

/** Toàn bộ lịch sử job phân tích video của chính user (màn phím tắt `/video-analysis`), tự poll khi còn job chờ. */
export function useMyVideoJobs(enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: MY_VIDEO_JOBS_QUERY_KEY,
    queryFn: enabled ? ({ pageParam }) => listVideoJobs(videoJobsParams(undefined, pageParam)) : skipToken,
    enabled,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextVideoJobsCursor,
    refetchInterval: (current) => videoJobsRefetchInterval(videoJobsOf(current.state.data)),
  });
  useInvalidateSessionsOnCompleted(query.data);
  return query;
}

/** Mutation tải video lên và tự làm mới danh sách job + buổi tập ngay khi server nhận `queued`. */
export function useUploadVideoJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UploadVideoJobInput) => uploadVideoJob(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['video-jobs'] });
      void queryClient.invalidateQueries({ queryKey: WORKOUT_SESSIONS_QUERY_KEY });
    },
  });
}

export type VideoJobsQuery = ReturnType<typeof useVideoJobs>;

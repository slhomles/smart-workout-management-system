/**
 * Các lần phân tích video theo hiệp (`GET /ai/video-jobs?set_id=`) hoặc theo bài tập (`?exercise_id=`),
 * phân trang cursor bằng `useInfiniteQuery` (Claude_api_respone.md §5; frontend-standards §3).
 * Tự tải lại mỗi 5 giây khi còn job chờ (`videoJobsRefetchInterval`); job vừa `completed` thì
 * invalidate buổi tập vì backend đã ghi đè `reps`/`source = 'ai_video'` của hiệp.
 */
import { type InfiniteData, skipToken, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { WORKOUT_SESSIONS_QUERY_KEY } from '@/hooks/workout/useStartPlanDay';
import { newlyCompletedIds, videoJobsRefetchInterval } from '@/screens/workout/video/video-job-format';
import { listVideoJobs } from '@/services/video-jobs';
import type { Page } from '@/types/page';
import type { ListVideoJobsParams, VideoJob } from '@/types/video-jobs';

export const VIDEO_JOBS_PAGE_SIZE = 20;

export function videoJobsQueryKey(setId: number | null) {
  return ['video-jobs', setId] as const;
}

export function exerciseVideoJobsQueryKey(exerciseId: number | null) {
  return ['video-jobs', 'exercise', exerciseId] as const;
}

/** Trang đầu không gửi `cursor`; cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo. */
function videoJobsParams(setId: number, cursor: string | undefined): ListVideoJobsParams {
  const params = { set_id: setId, limit: VIDEO_JOBS_PAGE_SIZE };
  return cursor ? { ...params, cursor } : params;
}

function exerciseVideoJobsParams(exerciseId: number, cursor: string | undefined): ListVideoJobsParams {
  const params = { exercise_id: exerciseId, limit: VIDEO_JOBS_PAGE_SIZE };
  return cursor ? { ...params, cursor } : params;
}

function nextVideoJobsCursor(page: Page<VideoJob>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

/** Mọi job của các trang đã tải, giữ đúng thứ tự server trả. */
export function videoJobsOf(data: InfiniteData<Page<VideoJob>> | undefined): VideoJob[] {
  return data?.pages.flatMap((page) => page.data) ?? [];
}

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
    queryFn: setId === null ? skipToken : ({ pageParam }) => listVideoJobs(videoJobsParams(setId, pageParam)),
    enabled: setId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextVideoJobsCursor,
    refetchInterval: (current) => videoJobsRefetchInterval(videoJobsOf(current.state.data)),
  });
  useInvalidateSessionsOnCompleted(query.data);
  return query;
}

/** Danh sách job phân tích video của một bài tập (dùng từ màn AI Chỉnh tư thế). */
export function useExerciseVideoJobs(exerciseId: number | null) {
  const query = useInfiniteQuery({
    queryKey: exerciseVideoJobsQueryKey(exerciseId),
    queryFn:
      exerciseId === null
        ? skipToken
        : ({ pageParam }) => listVideoJobs(exerciseVideoJobsParams(exerciseId, pageParam)),
    enabled: exerciseId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextVideoJobsCursor,
    refetchInterval: (current) => videoJobsRefetchInterval(videoJobsOf(current.state.data)),
  });
  useInvalidateSessionsOnCompleted(query.data);
  return query;
}

export type VideoJobsQuery = ReturnType<typeof useVideoJobs>;

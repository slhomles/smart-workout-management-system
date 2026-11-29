/**
 * Các lần phân tích video của một hiệp `GET /ai/video-jobs?set_id=` (spec fe-video-analysis §2.2 ý 5, ý 7; §2.3 "Hook"),
 * phân trang cursor bằng `useInfiniteQuery` (Claude_api_respone.md §5; frontend-standards §3).
 * Tự tải lại theo chu kỳ khi còn job chờ (`videoJobsRefetchInterval`, spec §6 ý 4).
 */
import { type InfiniteData, skipToken, useInfiniteQuery } from '@tanstack/react-query';

import { videoJobsRefetchInterval } from '@/screens/workout/video/video-job-format';
import { listVideoJobs } from '@/services/video-jobs';
import type { Page } from '@/types/page';
import type { ListVideoJobsParams, VideoJob } from '@/types/video-jobs';

export const VIDEO_JOBS_PAGE_SIZE = 20;

export function videoJobsQueryKey(setId: number | null) {
  return ['video-jobs', setId] as const;
}

/** Trang đầu không gửi `cursor`; cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo. */
function videoJobsParams(setId: number, cursor: string | undefined): ListVideoJobsParams {
  const params = { set_id: setId, limit: VIDEO_JOBS_PAGE_SIZE };
  return cursor ? { ...params, cursor } : params;
}

function nextVideoJobsCursor(page: Page<VideoJob>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

/** Mọi job của các trang đã tải, giữ đúng thứ tự server trả. */
export function videoJobsOf(data: InfiniteData<Page<VideoJob>> | undefined): VideoJob[] {
  return data?.pages.flatMap((page) => page.data) ?? [];
}

/** `setId = null` (tham số sai hoặc chưa có quyền `ai:use`) thì không gọi API. */
export function useVideoJobs(setId: number | null) {
  return useInfiniteQuery({
    queryKey: videoJobsQueryKey(setId),
    // `skipToken` để kiểu của `setId` trong queryFn là `number`, không cần ép kiểu.
    queryFn: setId === null ? skipToken : ({ pageParam }) => listVideoJobs(videoJobsParams(setId, pageParam)),
    enabled: setId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextVideoJobsCursor,
    refetchInterval: (query) => videoJobsRefetchInterval(videoJobsOf(query.state.data)),
  });
}

export type VideoJobsQuery = ReturnType<typeof useVideoJobs>;

/**
 * Lịch sử buổi tập `GET /workout-sessions`, lọc theo trạng thái, phân trang cursor bằng `useInfiniteQuery`
 * (spec fe-workout-history §2.3; Claude_api_respone.md §5; frontend-standards §3).
 */
import { useInfiniteQuery } from '@tanstack/react-query';

import { listSessions } from '@/services/workout';
import type { Page } from '@/types/page';
import type { ListSessionsParams, SessionStatus, WorkoutSessionSummary } from '@/types/workout';

import { WORKOUT_SESSIONS_QUERY_KEY } from './useStartPlanDay';

export const SESSION_HISTORY_PAGE_SIZE = 20;

/** Dưới tiền tố `['workout-sessions']`: kết thúc buổi invalidate tiền tố đó là danh sách tự tải lại. */
export function sessionHistoryQueryKey(status: SessionStatus | null) {
  return [...WORKOUT_SESSIONS_QUERY_KEY, 'history', status ?? 'all'] as const;
}

/** Trang đầu không gửi `cursor`; "Tất cả" không gửi `status`. Cursor lấy nguyên từ `next_cursor`. */
function historyParams(status: SessionStatus | null, cursor: string | undefined): ListSessionsParams {
  const params: ListSessionsParams = { limit: SESSION_HISTORY_PAGE_SIZE };
  if (status) params.status = status;
  if (cursor) params.cursor = cursor;
  return params;
}

function nextHistoryCursor(page: Page<WorkoutSessionSummary>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

export function useSessionHistory(status: SessionStatus | null) {
  return useInfiniteQuery({
    queryKey: sessionHistoryQueryKey(status),
    queryFn: ({ pageParam }) => listSessions(historyParams(status, pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextHistoryCursor,
  });
}

export type SessionHistoryQuery = ReturnType<typeof useSessionHistory>;

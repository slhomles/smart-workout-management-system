/**
 * Tìm bài tập `GET /exercises`, phân trang cursor bằng `useInfiniteQuery` (spec fe-exercise-wiki §2.2
 * "Tham số tìm kiếm", §2.3; Claude_api_respone.md §5; frontend-standards §3).
 */
import { useInfiniteQuery } from '@tanstack/react-query';

import { searchExercises } from '@/services/exercise-wiki';
import type { ExerciseSearchParams, ExerciseSummary } from '@/types/exercise-wiki';
import type { Page } from '@/types/page';

/** Cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo. */
function nextSearchCursor(page: Page<ExerciseSummary>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

/** `params` đã chuẩn hoá bởi `buildSearchParams`, nên cùng bộ lọc dùng chung cache (spec §6 ý 11). */
export function useExerciseSearch(params: ExerciseSearchParams) {
  return useInfiniteQuery({
    queryKey: ['exercises', 'search', params],
    // Trang sau giữ nguyên bộ lọc, chỉ thêm `cursor`; trang đầu gửi đúng `params`.
    queryFn: ({ pageParam }) => searchExercises(pageParam === undefined ? params : { ...params, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextSearchCursor,
  });
}

export type ExerciseSearchQuery = ReturnType<typeof useExerciseSearch>;

/**
 * Bài thay thế `GET /exercises/{id_or_slug}/alternatives`, phân trang cursor bằng `useInfiniteQuery`
 * (spec fe-exercise-wiki §2.2 "Màn chi tiết" ý 7, §2.3; Claude_api_respone.md §5; frontend-standards §3).
 */
import { useInfiniteQuery } from '@tanstack/react-query';

import { buildAlternativesParams } from '@/screens/exercise-wiki/wiki-utils';
import { listAlternatives } from '@/services/exercise-wiki';
import type { ExerciseAlternative } from '@/types/exercise-wiki';
import type { Page } from '@/types/page';

/** Cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo. */
function nextAlternativesCursor(page: Page<ExerciseAlternative>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

/** `busyIds`: `equipment_id` đang bận; sắp tăng dần để cùng tập thiết bị dùng chung cache. */
export function useAlternatives(slug: string, busyIds: number[]) {
  const sortedBusyIds = [...busyIds].sort((a, b) => a - b);
  return useInfiniteQuery({
    queryKey: ['exercises', 'alternatives', slug, sortedBusyIds],
    queryFn: ({ pageParam }) => listAlternatives(slug, buildAlternativesParams(sortedBusyIds, pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextAlternativesCursor,
  });
}

export type AlternativesQuery = ReturnType<typeof useAlternatives>;

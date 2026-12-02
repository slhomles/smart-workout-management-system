/**
 * Hook tải toàn bộ danh mục bài tập hỗ trợ AI (spec fe-ai-trainer-hub §2.3):
 * tự động phân trang `GET /api/v1/exercises` tối đa `MAX_AI_CATALOG_PAGES` trang và lọc bài có luật AI.
 */
import { useQuery } from '@tanstack/react-query';

import {
  AI_CATALOG_PAGE_LIMIT,
  MAX_AI_CATALOG_PAGES,
  toAiHubItems,
  type AiHubExerciseItem,
} from '@/screens/ai-trainer/hub-logic';
import { searchExercises } from '@/services/exercise-wiki';
import type { ExerciseSearchParams, ExerciseSummary } from '@/types/exercise-wiki';

async function fetchAiCatalog(): Promise<AiHubExerciseItem[]> {
  const allExercises: ExerciseSummary[] = [];
  let cursor: string | undefined;

  for (let pageIndex = 0; pageIndex < MAX_AI_CATALOG_PAGES; pageIndex += 1) {
    const params: ExerciseSearchParams =
      cursor === undefined
        ? { limit: AI_CATALOG_PAGE_LIMIT }
        : { limit: AI_CATALOG_PAGE_LIMIT, cursor };
    const response = await searchExercises(params);
    allExercises.push(...response.data);
    if (!response.pagination.has_more || response.pagination.next_cursor === null) {
      break;
    }
    cursor = response.pagination.next_cursor;
  }

  return toAiHubItems(allExercises);
}

/** Chỉ tải danh mục bài tập AI khi `enabled` là `true` (đã qua cổng quyền). */
export function useAiTrainerCatalog(enabled: boolean) {
  return useQuery({
    queryKey: ['ai-trainer', 'catalog'],
    queryFn: fetchAiCatalog,
    enabled,
  });
}

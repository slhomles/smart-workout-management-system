/**
 * Bài thay thế của một bài trong chi tiết giáo án `GET /exercises/{id}/alternatives` (spec fe-workout §2.2
 * "Chi tiết giáo án", §2.3 "Hook"). Chỉ gọi khi khung đổi bài đang mở.
 */
import { useQuery } from '@tanstack/react-query';

import { listExerciseAlternatives } from '@/services/workout';

// Khung đổi bài chỉ hiện vài gợi ý ngay dưới bài, không phân trang (spec §2.2 "Chi tiết giáo án").
const ALTERNATIVES_LIMIT = 5;

export function alternativesQueryKey(exerciseId: number) {
  return ['exercises', exerciseId, 'alternatives'] as const;
}

export function useAlternatives(exerciseId: number, isOpen: boolean) {
  return useQuery({
    queryKey: alternativesQueryKey(exerciseId),
    queryFn: () => listExerciseAlternatives(exerciseId, { limit: ALTERNATIVES_LIMIT }),
    enabled: isOpen,
  });
}

export type AlternativesQuery = ReturnType<typeof useAlternatives>;

/**
 * Chi tiết kỹ thuật một bài tập `GET /exercises/{id_or_slug}` (spec fe-exercise-wiki §2.2 "Màn chi tiết", §2.3).
 * `slug` lấy thẳng từ route và truyền nguyên làm `id_or_slug` (backend nhận cả id lẫn slug).
 */
import { useQuery } from '@tanstack/react-query';

import { getExercise } from '@/services/exercise-wiki';

export function useExerciseDetail(slug: string) {
  return useQuery({
    queryKey: ['exercises', 'detail', slug],
    queryFn: () => getExercise(slug),
  });
}

export type ExerciseDetailQuery = ReturnType<typeof useExerciseDetail>;

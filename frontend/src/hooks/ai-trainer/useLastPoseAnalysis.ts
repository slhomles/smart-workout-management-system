/**
 * Lần phân tích tư thế gần nhất của một bài, chạy trên điện thoại (spec fe-ai-trainer §2.2 "intro", §2.3).
 * Chỉ gọi khi đã biết `exerciseId` và user có `ai:use` (doc 04 §7 ý 7: dựa vào `me.permissions`).
 */
import { useQuery } from '@tanstack/react-query';

import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { listPoseAnalyses } from '@/services/ai-trainer';
import type { Me } from '@/types/auth';

const AI_USE_PERMISSION = 'ai:use';

export function useLastPoseAnalysis(exerciseId: number | undefined) {
  // Chỉ đọc cache `['auth','me']` mà cổng quyền của `AiTrainerScreen` đã tải. `enabled: false` để intro
  // không gọi lại `/auth/me` khi mount (observer `useMe` mới sẽ refetch khi dữ liệu đã cũ).
  const { data: me } = useQuery<Me>({ queryKey: ME_QUERY_KEY, enabled: false });
  const canUseAi = hasPermission(me, AI_USE_PERMISSION);
  return useQuery({
    queryKey: ['ai', 'pose-analyses', exerciseId],
    queryFn: () => listPoseAnalyses({ exercise_id: exerciseId, mode: 'realtime_edge', limit: 1 }),
    enabled: exerciseId !== undefined && canUseAi,
  });
}

/**
 * Lần phân tích tư thế gần nhất của một bài, chạy trên điện thoại (spec fe-ai-trainer §2.2 "intro", §2.3).
 * Chỉ gọi khi đã biết `exerciseId` và user có `ai:use` (doc 04 §7 ý 7: dựa vào `me.permissions`).
 */
import { useQuery } from '@tanstack/react-query';

import { useMe } from '@/hooks/auth/useMe';
import { listPoseAnalyses } from '@/services/ai-trainer';

const AI_USE_PERMISSION = 'ai:use';

export function useLastPoseAnalysis(exerciseId: number | undefined) {
  const { data: me } = useMe();
  const canUseAi = me?.permissions.includes(AI_USE_PERMISSION) ?? false;
  return useQuery({
    queryKey: ['ai', 'pose-analyses', exerciseId],
    queryFn: () => listPoseAnalyses({ exercise_id: exerciseId, mode: 'realtime_edge', limit: 1 }),
    enabled: exerciseId !== undefined && canUseAi,
  });
}

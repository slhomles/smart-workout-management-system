/**
 * Phân tích tư thế mới nhất của một hiệp (spec fe-session-pose-review §2.2). Key nằm dưới tiền tố
 * `['ai', 'pose-analyses']` mà `useSaveAiSet` đã invalidate, nên lưu phân tích mới thì tự tải lại.
 */
import { useQuery } from '@tanstack/react-query';

import { listPoseAnalyses } from '@/services/ai-trainer';

async function latestForSet(setId: number) {
  const page = await listPoseAnalyses({ set_id: setId, limit: 1 });
  return page.data[0] ?? null;
}

export function useSetPoseAnalysis(setId: number) {
  return useQuery({
    queryKey: ['ai', 'pose-analyses', 'set', setId],
    queryFn: () => latestForSet(setId),
  });
}

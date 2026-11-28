/**
 * Trạng thái phục hồi nhóm cơ `GET /recovery/muscle-groups` (spec fe-workout §2.2 "Trang chủ" ý 6, §2.3 "Hook").
 * Cùng query key với hook của `fe-dashboard` nên hai tab dùng chung cache.
 */
import { useQuery } from '@tanstack/react-query';

import { listMuscleRecovery } from '@/services/workout';

export const MUSCLE_RECOVERY_QUERY_KEY = ['recovery', 'muscle-groups'] as const;

// Giới hạn tối đa của API; số nhóm cơ (18) ít hơn 100 nên một trang là đủ.
const RECOVERY_PAGE_SIZE = 100;

export function useMuscleRecovery() {
  return useQuery({
    queryKey: MUSCLE_RECOVERY_QUERY_KEY,
    queryFn: () => listMuscleRecovery({ limit: RECOVERY_PAGE_SIZE }),
  });
}

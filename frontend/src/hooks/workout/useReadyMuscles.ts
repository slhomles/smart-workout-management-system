/**
 * Nhóm cơ đang sẵn sàng `GET /recovery/muscle-groups?recovery_status=ready` cho khung cảnh báo phục hồi khi xếp
 * lịch (spec fe-workout §2.2 "Xếp lịch", §2.3 "Hook"). Chỉ bật khi khung đang hiện để không gọi API thừa.
 */
import { useQuery } from '@tanstack/react-query';

import { listMuscleRecovery } from '@/services/workout';

import { MUSCLE_RECOVERY_QUERY_KEY } from './useMuscleRecovery';

/** Nằm dưới tiền tố `['recovery']`: dự đoán phục hồi xong thì invalidate tiền tố đó là danh sách tự cập nhật. */
export const READY_MUSCLES_QUERY_KEY = [...MUSCLE_RECOVERY_QUERY_KEY, 'ready'] as const;

// Giới hạn tối đa của API; số nhóm cơ (18) ít hơn 100 nên một trang là đủ.
const RECOVERY_PAGE_SIZE = 100;

export function useReadyMuscles(isEnabled: boolean) {
  return useQuery({
    queryKey: READY_MUSCLES_QUERY_KEY,
    queryFn: () => listMuscleRecovery({ recovery_status: 'ready', limit: RECOVERY_PAGE_SIZE }),
    enabled: isEnabled,
  });
}

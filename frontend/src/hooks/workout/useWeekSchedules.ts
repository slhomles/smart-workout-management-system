/** Lịch tập trong một tuần `GET /scheduled-workouts` (spec fe-workout §2.2 "Trang chủ" ý 2, 3; §2.3 "Hook"). */
import { useQuery } from '@tanstack/react-query';

import { listSchedules } from '@/services/workout';

/** Tiền tố chung: invalidate `['scheduled-workouts']` tải lại mọi tuần đã xem. */
export const SCHEDULES_QUERY_KEY = ['scheduled-workouts'] as const;

// Giới hạn tối đa của API; một tuần không có tới 100 lịch nên một trang là đủ.
const SCHEDULES_PAGE_SIZE = 100;

/** `from`, `to` là ngày `yyyy-mm-dd` theo giờ máy (`weekRange`). */
export function useWeekSchedules(from: string, to: string) {
  return useQuery({
    queryKey: [...SCHEDULES_QUERY_KEY, from, to],
    queryFn: () => listSchedules({ from, to, limit: SCHEDULES_PAGE_SIZE }),
  });
}

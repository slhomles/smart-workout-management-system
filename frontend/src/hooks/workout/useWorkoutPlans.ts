/** Giáo án của tôi `GET /workout-plans` (spec fe-workout §2.2 "Trang chủ" ý 4, §2.3 "Hook"). */
import { useQuery } from '@tanstack/react-query';

import { listWorkoutPlans } from '@/services/workout';

export const WORKOUT_PLANS_QUERY_KEY = ['workout-plans'] as const;

// Giới hạn tối đa của API; backend chưa có `GET /workout-plans/{id}` nên chi tiết giáo án cũng đọc từ danh
// sách này (spec §6 ý 4). Một người dùng có ít hơn 100 giáo án nên một trang là đủ.
const PLANS_PAGE_SIZE = 100;

export function useWorkoutPlans() {
  return useQuery({
    queryKey: WORKOUT_PLANS_QUERY_KEY,
    queryFn: () => listWorkoutPlans({ limit: PLANS_PAGE_SIZE }),
  });
}

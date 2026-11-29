import { useWeekSchedules } from '@/hooks/workout/useWeekSchedules';
import { weekRange } from '@/screens/workout/workout-format';

/** Lịch tuần này (Thứ Hai → Chủ nhật theo giờ máy), dùng chung cho "Mục tiêu tuần" và "Hôm nay" (spec §2.2 ý 2, 3). */
export function useThisWeekSchedules() {
  const { from, to } = weekRange(new Date());
  return useWeekSchedules(from, to);
}

// Số liệu của một buổi cho hai `StatCard` (màn tổng kết, chi tiết buổi trong lịch sử; spec fe-workout §2.2
// "Tổng kết", fe-workout-history §2.3). KHÔNG có `est_calories_kcal` (fe-workout §6 ý 12).
import type { Stat } from '@/components/common';
import type { UnitSystem } from '@/types/auth';
import type { WorkoutSessionSummary } from '@/types/workout';
import { formatNumber } from '@/utils/format';
import { formatWeight } from '@/utils/units';

type StatsInput = Pick<WorkoutSessionSummary, 'duration_minutes' | 'total_volume_kg' | 'completed_set_count' | 'total_reps'>;

// Hai thẻ hai cột: bốn số liệu trong một thẻ ba cột (StatCard) sẽ tràn với khối lượng dạng "3.174,7 lb".
export function sessionStats(session: StatsInput, unit: UnitSystem | null): [Stat[], Stat[]] {
  return [
    [
      { icon: 'time-outline', value: `${formatNumber(session.duration_minutes ?? 0, 0)} phút`, label: 'Thời lượng' },
      { icon: 'barbell-outline', value: formatWeight(session.total_volume_kg, unit), label: 'Khối lượng' },
    ],
    [
      { icon: 'layers-outline', value: `${session.completed_set_count} hiệp`, label: 'Số hiệp' },
      { icon: 'repeat-outline', value: `${session.total_reps} rep`, label: 'Tổng số rep' },
    ],
  ];
}

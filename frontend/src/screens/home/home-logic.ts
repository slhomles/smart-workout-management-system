/**
 * Hàm thuần của trang chủ tab Tập luyện (spec fe-workout §2.2 "Trang chủ"). Ngày so bằng chuỗi `yyyy-mm-dd`
 * theo giờ máy (`todayKey`), không dùng `toISOString()` (spec §2.2 "Ngày giờ").
 */
import type { HeroStat } from '@/components/common';
import type { MuscleRecoveryStatus, PlanTemplate, ScheduledWorkout, WorkoutPlan } from '@/types/workout';

export type WeekProgress = { done: number; planned: number; doneDates: string[] };

/** "Đã tập {done}/{planned} buổi theo lịch"; ngày đã tập tô trên `WeekStrip` (spec §2.2 ý 2, §6 ý 11). */
export function weekProgress(schedules: ScheduledWorkout[]): WeekProgress {
  const completed = schedules.filter((item) => item.is_completed);
  return {
    done: completed.length,
    planned: schedules.filter((item) => item.status === 'planned').length,
    doneDates: completed.map((item) => item.scheduled_date),
  };
}

/** Lịch `planned` của ngày `today` (spec §2.2 ý 3). */
export function todaySchedules(schedules: ScheduledWorkout[], today: string): ScheduledWorkout[] {
  return schedules.filter((item) => item.scheduled_date === today && item.status === 'planned');
}

/** "Giáo án của tôi" bỏ giáo án `archived` (spec §2.2 ý 4). */
export function visiblePlans(plans: WorkoutPlan[]): WorkoutPlan[] {
  return plans.filter((plan) => plan.status !== 'archived');
}

/** "{số buổi} buổi • {duration_weeks} tuần", bỏ vế tuần khi `duration_weeks` null (spec §2.2 ý 4). */
export function planMeta(plan: WorkoutPlan): string {
  const days = `${plan.days.length} buổi`;
  return plan.duration_weeks == null ? days : `${days} • ${plan.duration_weeks} tuần`;
}

/** Thông số trên `HeroCard` của giáo án mẫu (spec §2.2 ý 5); không có số tuần thì bỏ ô đó. */
export function templateStats(template: PlanTemplate): HeroStat[] {
  const sessions: HeroStat = { icon: 'barbell', value: `${template.day_count} buổi`, label: 'Mỗi chu kỳ' };
  if (template.duration_weeks == null) return [sessions];
  return [{ icon: 'calendar', value: `${template.duration_weeks} tuần`, label: 'Thời lượng' }, sessions];
}

/** Nhóm cơ chưa sẵn sàng, mệt nhất (`recovery_pct` nhỏ nhất) lên đầu (spec §2.2 ý 6). */
export function pendingRecovery(items: MuscleRecoveryStatus[]): MuscleRecoveryStatus[] {
  return items.filter((item) => item.recovery_status !== 'ready').sort((a, b) => a.recovery_pct - b.recovery_pct);
}

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, EmptyState, GradientButton, SectionHeader } from '@/components/common';
import { useWorkoutPlans } from '@/hooks/workout/useWorkoutPlans';
import { todayKey } from '@/screens/workout/workout-format';
import { spacing, useTheme } from '@/styles/theme';
import type { ScheduledWorkout } from '@/types/workout';

import { todaySchedules } from './home-logic';
import { QueryStates } from './QueryStates';
import { SectionCard } from './SectionCard';
import { useThisWeekSchedules } from './useThisWeekSchedules';

const FREE_SESSION = 'Buổi tự do';

type CardProps = { schedule: ScheduledWorkout; canOpenPlan: boolean };

function TodayCard({ schedule, canOpenPlan }: CardProps) {
  const theme = useTheme();
  const day = schedule.plan_day;
  return (
    <SectionCard>
      <AppText variant="itemTitle">{schedule.title ?? day?.name ?? FREE_SESSION}</AppText>
      <AppText variant="meta" color={theme.textMuted}>
        {day?.plan_name ?? FREE_SESSION}
      </AppText>
      {schedule.is_completed && (
        <AppText variant="label" color={theme.primary}>
          Đã hoàn thành
        </AppText>
      )}
      {schedule.recovery_warning_ack_at !== null && (
        <AppText variant="meta" color={theme.flame}>
          Đã xác nhận tập dù nhóm cơ chưa hồi phục
        </AppText>
      )}
      {canOpenPlan && day && (
        <GradientButton
          label="Xem buổi tập"
          onPress={() => router.push('/workout/plans/' + day.plan_id + '?day=' + day.id)}
        />
      )}
    </SectionCard>
  );
}

type ListProps = { schedules: ScheduledWorkout[]; myPlanIds: Set<string> };

function TodayList({ schedules, myPlanIds }: ListProps) {
  if (schedules.length === 0) return <EmptyState title="Hôm nay chưa có lịch tập" icon="calendar-outline" />;
  return (
    <View style={styles.list}>
      {schedules.map((item) => (
        <TodayCard key={item.id} schedule={item} canOpenPlan={myPlanIds.has(item.plan_day?.plan_id ?? '')} />
      ))}
    </View>
  );
}

/** "Hôm nay": lịch `planned` của hôm nay theo giờ máy (spec §2.2 ý 3). */
export function TodayScheduleSection() {
  const schedules = useThisWeekSchedules();
  // Chỉ mở được buổi của giáo án có trong `GET /workout-plans` (màn chi tiết đọc từ danh sách này, spec §6 ý 4);
  // lịch xếp thẳng từ giáo án mẫu, hoặc khi danh sách chưa tải xong hay lỗi, thì không có nút. Gọi hook ở đây
  // (mount cùng lúc với "Giáo án của tôi") để không có observer mới mount sau khi query lỗi và tự gọi lại API.
  const plans = useWorkoutPlans();
  const myPlanIds = new Set((plans.data?.data ?? []).map((plan) => plan.id));
  return (
    <View testID="today-section">
      <SectionHeader title="Hôm nay" />
      <QueryStates query={schedules}>
        {(page) => <TodayList schedules={todaySchedules(page.data, todayKey(new Date()))} myPlanIds={myPlanIds} />}
      </QueryStates>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
});

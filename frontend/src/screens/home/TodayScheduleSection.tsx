import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, EmptyState, SectionHeader } from '@/components/common';
import { useWorkoutPlans } from '@/hooks/workout/useWorkoutPlans';
import { todayKey } from '@/screens/workout/workout-format';
import { fonts, opacity, radius, sizes, spacing, useTheme, type Palette } from '@/styles/theme';
import type { ScheduledWorkout } from '@/types/workout';

import { todaySchedules } from './home-logic';
import { QueryStates } from './QueryStates';
import { SectionCard } from './SectionCard';
import { useThisWeekSchedules } from './useThisWeekSchedules';

const FREE_SESSION = 'Buổi tự do';

type StatusProps = { schedule: ScheduledWorkout; theme: Palette };
type CardProps = { schedule: ScheduledWorkout; canOpenPlan: boolean };
type ListProps = { schedules: ScheduledWorkout[]; myPlanIds: Set<string> };

function ScheduleStatus({ schedule, theme }: StatusProps) {
  const hasWarning = schedule.recovery_warning_ack_at !== null;
  if (!schedule.is_completed && !hasWarning) return null;
  return (
    <View style={styles.statusList}>
      {schedule.is_completed ? (
        <View style={[styles.donePill, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
          <Ionicons name="checkmark-circle" size={14} color={theme.accentSuccess} accessible={false} importantForAccessibility="no" />
          <AppText variant="label" color={theme.text}>
            Đã hoàn thành
          </AppText>
        </View>
      ) : null}
      {hasWarning ? (
        <View style={styles.warningRow}>
          <Ionicons name="warning-outline" size={14} color={theme.flame} accessible={false} importantForAccessibility="no" />
          <AppText variant="meta" color={theme.flame} style={styles.warningText}>
            Đã xác nhận tập dù nhóm cơ chưa hồi phục
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function TodayCard({ schedule, canOpenPlan }: CardProps) {
  const theme = useTheme();
  const day = schedule.plan_day;
  return (
    <SectionCard>
      <View style={styles.topRow}>
        <View style={styles.info}>
          <AppText variant="itemTitle" numberOfLines={2} style={styles.title}>
            {schedule.title ?? day?.name ?? FREE_SESSION}
          </AppText>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={13} color={theme.textMuted} accessible={false} importantForAccessibility="no" />
            <AppText variant="meta" color={theme.textMuted} numberOfLines={1} style={styles.metaText}>
              {day?.plan_name ?? FREE_SESSION}
            </AppText>
          </View>
        </View>
        {canOpenPlan && day ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xem buổi tập"
            onPress={() => router.push('/workout/plans/' + day.plan_id + '?day=' + day.id)}
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: theme.primary, opacity: pressed ? opacity.pressed : 1 },
            ]}
          >
            <AppText variant="meta" color={theme.onPrimary} style={styles.actionText}>
              Xem buổi tập
            </AppText>
            <Ionicons name="arrow-forward" size={16} color={theme.onPrimary} accessible={false} importantForAccessibility="no" />
          </Pressable>
        ) : null}
      </View>
      <ScheduleStatus schedule={schedule} theme={theme} />
    </SectionCard>
  );
}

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

/** "Hôm nay": lịch `planned` của hôm nay theo giờ máy (spec §2.2 ý 3), phong cách gọn `03-skulpt-overview.jpg`. */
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
  list: { gap: spacing.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  info: { flex: 1, gap: spacing.xs },
  title: { fontFamily: fonts.bold },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  metaText: { flexShrink: 1 },
  action: {
    minHeight: sizes.touch,
    borderRadius: radius.icon,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  actionText: { fontFamily: fonts.semibold },
  statusList: { gap: spacing.xs },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  warningRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  warningText: { flex: 1 },
});

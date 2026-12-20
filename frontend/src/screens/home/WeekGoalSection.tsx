import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, buildWeek, SectionHeader, WeekStrip } from '@/components/common';
import { useTheme } from '@/styles/theme';
import type { ScheduledWorkout } from '@/types/workout';

import { weekProgress } from './home-logic';
import { QueryStates } from './QueryStates';
import { SectionCard } from './SectionCard';
import { useThisWeekSchedules } from './useThisWeekSchedules';

function WeekGoal({ schedules }: { schedules: ScheduledWorkout[] }) {
  const theme = useTheme();
  const progress = weekProgress(schedules);
  return (
    <>
      <WeekStrip days={buildWeek(new Date(), progress.doneDates)} />
      <AppText variant="meta" color={theme.textMuted}>
        {`Đã tập ${progress.done}/${progress.planned} buổi theo lịch`}
      </AppText>
    </>
  );
}

function openHistory(): void {
  router.push('/workout/history');
}

/**
 * "Mục tiêu tuần": thẻ `surface` chứa `WeekStrip` (ảnh mẫu 01; spec §2.2 ý 2). Link "Lịch sử ›" ở header mở danh sách
 * buổi đã tập (spec fe-ai-free-save §2.2); `HomeSections` đã chặn khi thiếu `workout:manage_own`.
 */
export function WeekGoalSection() {
  const schedules = useThisWeekSchedules();
  return (
    <View testID="week-goal-section">
      <SectionHeader title="Mục tiêu tuần" onMore={openHistory} moreLabel="Lịch sử" />
      <SectionCard>
        <QueryStates query={schedules}>{(page) => <WeekGoal schedules={page.data} />}</QueryStates>
      </SectionCard>
    </View>
  );
}

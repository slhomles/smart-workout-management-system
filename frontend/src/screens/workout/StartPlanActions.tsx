// Nút "Bắt đầu", thông điệp lỗi khi bắt đầu và nút "Xếp lịch" của chi tiết giáo án
// (spec fe-workout §2.2 "Chi tiết giáo án", "`startPlanDay`", §2.4).
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { useInProgressSession } from '@/hooks/workout/useInProgressSession';
import { useStartPlanDay } from '@/hooks/workout/useStartPlanDay';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorCode } from '@/services/api/errors';
import { spacing, useTheme } from '@/styles/theme';
import type { PlanDay } from '@/types/workout';

import type { ExerciseSwaps } from './start-plan-day';
import { OutlineButton } from './WorkoutButtons';

// Mã đã đăng ký ở Claude_api_respone.md §10.3; thông điệp theo spec §2.4.
const SESSION_ALREADY_IN_PROGRESS = 'session_already_in_progress';
const START_ERROR_MESSAGES = {
  [SESSION_ALREADY_IN_PROGRESS]: 'Bạn đang có một buổi tập chưa kết thúc',
  exercise_not_found: 'Một bài tập trong giáo án không còn dùng được',
};

/** Chỉ mount khi server báo đã có buổi dở, nên không gọi thêm API trong luồng bình thường. */
function ResumeSessionButton() {
  const sessions = useInProgressSession();
  const sessionId = sessions.data?.data[0]?.id;
  if (!sessionId) return null;
  return <OutlineButton label="Tiếp tục buổi dở" onPress={() => router.push('/workout/session/' + sessionId)} />;
}

function StartPlanError({ error }: { error: unknown }) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      <AppText color={theme.flame}>{screenErrorMessage(error, START_ERROR_MESSAGES)}</AppText>
      {getErrorCode(error) === SESSION_ALREADY_IN_PROGRESS && <ResumeSessionButton />}
    </View>
  );
}

type Props = { planId: string; day: PlanDay; swaps: ExerciseSwaps };

export function StartPlanActions({ planId, day, swaps }: Props) {
  const { start, isPending, error } = useStartPlanDay();
  const openSchedule = () =>
    router.push({ pathname: '/workout/schedule', params: { plan_day_id: day.id, day_name: day.name } });
  return (
    <View style={styles.group}>
      <GradientButton label="Bắt đầu" loading={isPending} onPress={() => start({ planId, day, swaps })} />
      {error != null && <StartPlanError error={error} />}
      <OutlineButton label="Xếp lịch" onPress={openSchedule} />
    </View>
  );
}

const styles = StyleSheet.create({ group: { gap: spacing.md } });

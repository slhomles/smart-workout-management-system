// Chi tiết một buổi trong lịch sử `/workout/history/{id}` (spec fe-workout-history §2.1, §2.3 "Chi tiết").
// Chỉ đọc: KHÔNG gọi lại dự đoán phục hồi (sẽ ghi đè dự đoán đã lưu của buổi cũ, spec §6 ý 2), KHÔNG hiện kcal.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SectionHeader,
  StatCard,
} from '@/components/common';
import { useWorkoutSession } from '@/hooks/workout/useWorkoutSession';
import { AccountHeader } from '@/screens/profile/AccountHeader';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorCode } from '@/services/api/errors';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { SessionExercise, WorkoutSession } from '@/types/workout';
import { formatNumber } from '@/utils/format';

import { sessionStats } from './session-stats';
import { WorkoutAccess } from './WorkoutAccess';
import { formatSessionDateTime, formatSetValue, SESSION_STATUS_LABELS } from './workout-format';

// Mã đã đăng ký ở Claude_api_respone.md §10.3.
const WORKOUT_SESSION_NOT_FOUND = 'workout_session_not_found';

type ExerciseProps ={ item: SessionExercise; unit: UnitSystem | null };

function ExerciseBlock({ item, unit }: ExerciseProps) {
  const theme = useTheme();
  const sets = [...item.sets].sort((a, b) => a.set_no - b.set_no);
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <AppText variant="itemTitle">{item.exercise.name}</AppText>
      {sets.length === 0 ? (
        <AppText color={theme.textMuted}>Chưa ghi hiệp nào</AppText>
      ) : (
        sets.map((set) => <AppText key={set.id}>{`Hiệp ${set.set_no}: ${formatSetValue(set, unit)}`}</AppText>)
      )}
    </View>
  );
}

function SessionNotes({ session }: { session: WorkoutSession }) {
  if (session.session_rpe == null && session.notes == null) return null;
  return (
    <View style={styles.group}>
      {session.session_rpe != null && <AppText>{`RPE cả buổi: ${formatNumber(session.session_rpe)}`}</AppText>}
      {session.notes != null && <AppText>{`Ghi chú: ${session.notes}`}</AppText>}
    </View>
  );
}

function DetailContent({ session, unit }: { session: WorkoutSession; unit: UnitSystem | null }) {
  const theme = useTheme();
  const [loadStats, countStats] = sessionStats(session, unit);
  const exercises = [...session.exercises].sort((a, b) => a.order_no - b.order_no);
  const statusLine = `${SESSION_STATUS_LABELS[session.status]} • ${formatSessionDateTime(session.started_at)}`;
  return (
    <>
      <View style={styles.group}>
        <AppText variant="title">{session.name ?? 'Buổi tập'}</AppText>
        <AppText variant="meta" color={theme.textMuted}>
          {statusLine}
        </AppText>
        <StatCard stats={loadStats} />
        <StatCard stats={countStats} />
        <SessionNotes session={session} />
      </View>
      <View style={styles.group}>
        <SectionHeader title="Bài tập" />
        {exercises.map((item) => (
          <ExerciseBlock key={item.id} item={item} unit={unit} />
        ))}
      </View>
    </>
  );
}

function SessionDetail({ id, unit }: { id: string; unit: UnitSystem | null }) {
  const session = useWorkoutSession(id);
  const isInProgress = session.data?.status === 'in_progress';

  useEffect(() => {
    // Buổi chưa kết thúc thì mở màn đang tập (spec §2.3 "Chi tiết").
    if (isInProgress) router.replace('/workout/session/' + id);
  }, [isInProgress, id]);

  if (session.data === undefined) {
    const hasFailed = session.isError && !session.isFetching;
    if (!hasFailed) return <LoadingState />;
    // Header đã có "Quay lại" nên 404 không cần nút "Về trang chủ" như màn tổng kết.
    if (getErrorCode(session.error) === WORKOUT_SESSION_NOT_FOUND) {
      return <EmptyState title="Không tìm thấy buổi tập" icon="search-outline" />;
    }
    return <ErrorState message={screenErrorMessage(session.error)} onRetry={() => void session.refetch()} />;
  }
  if (isInProgress) return <LoadingState />;
  return <DetailContent session={session.data} unit={unit} />;
}

export default function SessionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen header={<AccountHeader title="Chi tiết buổi tập" />}>
      <WorkoutAccess>{(me) => <SessionDetail id={id} unit={me.unit_system} />}</WorkoutAccess>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  card: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.card },
});

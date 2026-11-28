// Tổng kết buổi tập `/workout/summary/{id}` (spec fe-workout §2.1, §2.2 "Tổng kết", §2.4; thẻ số liệu theo ảnh
// mẫu 11). KHÔNG hiện `est_calories_kcal` (spec §6 ý 12). Buổi `completed` tự gọi dự đoán phục hồi một lần.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, LoadingState, Screen, ScreenHeader, StatCard, type Stat } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import { usePredictRecovery } from '@/hooks/workout/usePredictRecovery';
import { useWorkoutSession } from '@/hooks/workout/useWorkoutSession';
import { spacing } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { WorkoutSession } from '@/types/workout';
import { formatNumber } from '@/utils/format';
import { formatWeight } from '@/utils/units';

import { RecoveryPredictions } from './RecoveryPredictions';
import { GoHomeButton, SessionQueryStatus } from './SessionStatusViews';

type ContentProps = { session: WorkoutSession; unit: UnitSystem | null };

// Hai thẻ hai cột: bốn số liệu trong một thẻ ba cột (StatCard) sẽ tràn với khối lượng dạng "3.174,7 lb".
function summaryStats(session: WorkoutSession, unit: UnitSystem | null): [Stat[], Stat[]] {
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

function SummaryContent({ session, unit }: ContentProps) {
  const isAbandoned = session.status === 'abandoned';
  const prediction = usePredictRecovery(session.id, session.status === 'completed');
  const [loadStats, countStats] = summaryStats(session, unit);
  // Buổi huỷ không có gì "hoàn thành": tiêu đề báo huỷ, bỏ mục phục hồi (spec §2.4 "Buổi tập đã huỷ").
  const header = <ScreenHeader title={isAbandoned ? 'Buổi tập đã huỷ' : 'Hoàn thành!'} />;
  return (
    <Screen header={header}>
      <View style={styles.group}>
        <AppText variant="title">{session.name}</AppText>
        <StatCard stats={loadStats} />
        <StatCard stats={countStats} />
      </View>
      {!isAbandoned && <RecoveryPredictions data={prediction.data} isError={prediction.isError} onRetry={prediction.retry} />}
      <GoHomeButton />
    </Screen>
  );
}

export default function WorkoutSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useWorkoutSession(id);
  // Đơn vị hiển thị khối lượng lấy từ `/auth/me` (spec §6 ý 8).
  const me = useMe();
  const isInProgress = session.data?.status === 'in_progress';

  useEffect(() => {
    // Buổi chưa kết thúc thì về màn đang tập, không dự đoán phục hồi (spec §2.2 "Tổng kết").
    if (isInProgress) router.replace('/workout/session/' + id);
  }, [isInProgress, id]);

  if (session.data === undefined) return <SessionQueryStatus query={session} />;
  if (me.data === undefined) return <SessionQueryStatus query={me} />;
  if (isInProgress) return <Screen><LoadingState /></Screen>;
  return <SummaryContent session={session.data} unit={me.data.unit_system} />;
}

const styles = StyleSheet.create({ group: { gap: spacing.md } });

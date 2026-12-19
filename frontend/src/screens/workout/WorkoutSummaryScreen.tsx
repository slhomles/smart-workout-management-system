// Tổng kết buổi tập `/workout/summary/{id}` (spec fe-workout §2.1, §2.2 "Tổng kết", §2.4; thẻ số liệu theo ảnh
// mẫu 11). KHÔNG hiện `est_calories_kcal` (spec §6 ý 12). Buổi `completed` tự gọi dự đoán phục hồi một lần.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, LoadingState, Screen, ScreenHeader, StatCard } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import { usePredictRecovery } from '@/hooks/workout/usePredictRecovery';
import { useWorkoutSession } from '@/hooks/workout/useWorkoutSession';
import { spacing } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { WorkoutSession } from '@/types/workout';

import { RecoveryPredictions } from './RecoveryPredictions';
import { sessionStats } from './session-stats';
import { GoHomeButton, SessionQueryStatus } from './SessionStatusViews';
import { OutlineButton } from './WorkoutButtons';

type ContentProps = { session: WorkoutSession; unit: UnitSystem | null };

// Lối vào lịch sử ngay sau khi tập xong (spec fe-workout-history §2.2 ý 2).
const openHistory = () => router.push('/workout/history');

function SummaryContent({ session, unit }: ContentProps) {
  const isAbandoned = session.status === 'abandoned';
  const prediction = usePredictRecovery(session.id, session.status === 'completed');
  const [loadStats, countStats] = sessionStats(session, unit);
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
      <View style={styles.group}>
        <GoHomeButton />
        <OutlineButton label="Xem lịch sử buổi tập" onPress={openHistory} />
      </View>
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

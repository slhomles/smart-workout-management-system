// Mục "Phục hồi cơ" của màn tổng kết: kết quả `POST …/predict-recovery` (spec fe-workout §2.2 "Tổng kết", §2.4,
// §6 ý 10). Lỗi dự đoán không chặn phần tổng kết, chỉ hiện thông điệp riêng kèm "Thử lại".
import { StyleSheet, View } from 'react-native';

import { AppText, EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { PredictRecoveryResponse, RecoveryPrediction } from '@/types/workout';

import { hoursUntil } from './workout-format';

type Props = { data: PredictRecoveryResponse | undefined; isError: boolean; onRetry: () => void };

/** Số giờ tính tại lúc hiển thị, không phụ thuộc múi giờ máy (spec §6 ý 10). */
function predictionLine(prediction: RecoveryPrediction, now: Date): string {
  const hours = hoursUntil(prediction.recovered_at, now);
  if (hours === 0) return `${prediction.muscle_name}: đã hồi phục`;
  return `${prediction.muscle_name}: hồi phục sau khoảng ${hours} giờ`;
}

function PredictionList({ predictions }: { predictions: RecoveryPrediction[] }) {
  const theme = useTheme();
  if (predictions.length === 0) return <EmptyState title="Buổi tập chưa có hiệp tính tải phục hồi" />;
  const now = new Date();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      {predictions.map((prediction) => (
        <AppText key={prediction.muscle_group_id}>{predictionLine(prediction, now)}</AppText>
      ))}
    </View>
  );
}

export function RecoveryPredictions({ data, isError, onRetry }: Props) {
  let body = <LoadingState />;
  if (isError) body = <ErrorState message="Chưa cập nhật được trạng thái phục hồi" onRetry={onRetry} />;
  else if (data) body = <PredictionList predictions={data.predictions} />;
  return (
    <View>
      <SectionHeader title="Phục hồi cơ" />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.card },
});

import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { EquipmentPrediction, EquipmentScan } from '@/types/equipment-scanner';

import { confidenceLabel, predictionLine } from './scan-utils';

/** Cảnh báo có icon kèm chữ, không chỉ đổi màu (spec §4 "Thẻ kết quả"; frontend-standards §10.1). */
function LowConfidenceNotice() {
  const theme = useTheme();
  return (
    <View style={styles.block}>
      <View style={styles.warningRow}>
        <Ionicons name="alert-circle" size={sizes.tabIcon} color={theme.flame} accessible={false} importantForAccessibility="no" />
        <AppText variant="body" color={theme.flame}>
          Kết quả chưa chắc chắn
        </AppText>
      </View>
      <AppText variant="body">Chụp lại gần hơn, đủ sáng để nhận gợi ý bài tập</AppText>
    </View>
  );
}

/**
 * Các khả năng còn lại theo đúng thứ tự server trả; client không sắp lại (spec §2.2 "4 trạng thái").
 * Tối đa vài dòng cố định nên dùng `.map()` trong `View`, không cần `FlatList`.
 */
function OtherPredictions({ predictions }: { predictions: EquipmentPrediction[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.block, styles.others, { borderTopColor: theme.divider }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Khả năng khác
      </AppText>
      {predictions.map((prediction) => (
        <AppText key={prediction.equipment_id} variant="body">
          {predictionLine(prediction)}
        </AppText>
      ))}
    </View>
  );
}

/**
 * Thẻ "Thiết bị nhận diện" (spec fe-equipment-scanner §2.2 "4 trạng thái" — có dữ liệu; §4 "Thẻ kết quả").
 * Chỉ đọc `is_confident` của server, không tự tính ngưỡng (spec §6 ý 9).
 */
export function ScanResultCard({ result }: { result: EquipmentScan }) {
  const theme = useTheme();
  const others = result.predictions.slice(1);
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <View style={styles.block}>
        <AppText variant="meta" color={theme.textMuted} accessibilityRole="header">
          Thiết bị nhận diện
        </AppText>
        <AppText variant="title">{result.predicted_equipment_name}</AppText>
        <AppText variant="meta" color={theme.textMuted}>
          {confidenceLabel(result.confidence)}
        </AppText>
      </View>
      {!result.is_confident && <LowConfidenceNotice />}
      {others.length > 0 && <OtherPredictions predictions={others} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.xl, gap: spacing.lg },
  block: { gap: spacing.xs },
  warningRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  others: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.lg },
});

import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { PhotoComparison } from '@/types/progress-gallery';
import { formatDate } from '@/utils/format';
import { formatWeight } from '@/utils/units';

import { RoundArrow } from './RoundArrow';

type Props = {
  comparison: PhotoComparison;
  unitSystem: UnitSystem | null;
  onPress: (comparison: PhotoComparison) => void;
};

const UNTITLED_LABEL = 'Không có tiêu đề';
const RANGE_SEPARATOR = ' → ';

/** Chỉ ghép cân nặng do server trả, KHÔNG tự tính chênh lệch (spec §6 ý 10); thiếu một đầu thì ẩn dòng. */
function weightRange(comparison: PhotoComparison, unitSystem: UnitSystem | null): string | null {
  const beforeKg = comparison.before.weight_kg;
  const afterKg = comparison.after.weight_kg;
  if (beforeKg === null || afterKg === null) return null;
  return formatWeight(beforeKg, unitSystem) + RANGE_SEPARATOR + formatWeight(afterKg, unitSystem);
}

/** Thẻ một cặp so sánh đã lưu (spec §2.2 "Cặp so sánh đã lưu"; §4: thẻ `surface` bo `card`, mũi tên tròn như ảnh 04). */
export function ComparisonCard({ comparison, unitSystem, onPress }: Props) {
  const theme = useTheme();
  const title = comparison.title ?? UNTITLED_LABEL;
  const dates = formatDate(comparison.before.taken_date) + RANGE_SEPARATOR + formatDate(comparison.after.taken_date);
  const weights = weightRange(comparison, unitSystem);
  return (
    <Pressable
      onPress={() => onPress(comparison)}
      accessibilityRole="button"
      accessibilityLabel={`Xem so sánh ${title}`}
      style={[styles.card, { backgroundColor: theme.surface }]}
    >
      <View style={styles.body}>
        <AppText variant="itemTitle">{title}</AppText>
        <AppText variant="meta" color={theme.textMuted}>
          {dates}
        </AppText>
        {weights !== null && (
          <AppText variant="meta" color={theme.textMuted}>
            {weights}
          </AppText>
        )}
      </View>
      <RoundArrow />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.touch,
    padding: spacing.lg,
    borderRadius: radius.card,
  },
  body: { flex: 1, gap: spacing.xs },
});

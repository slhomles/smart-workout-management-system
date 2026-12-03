import { StyleSheet, View } from 'react-native';

import { spacing, useTheme } from '@/styles/theme';

type Props = { rank: number; max?: number };

/** Thanh mức độ khó gọn (ảnh mẫu `01-fitai-exercises.jpg`); `rank` lấy từ `difficulty.rank` của bài/giáo án. */
export function DifficultyBolts({ rank, max = 3 }: Props) {
  const theme = useTheme();
  const filled = Math.max(0, Math.min(rank, max));
  return (
    <View style={styles.row} accessibilityLabel={`Độ khó ${filled}/${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <View
          key={i}
          testID="difficulty-bar"
          style={[styles.bar, { backgroundColor: i < filled ? theme.primary : theme.boltOff }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { width: spacing.sm, height: spacing.md, borderRadius: 2 },
});

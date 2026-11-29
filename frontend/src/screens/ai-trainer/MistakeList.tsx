// Danh sách lỗi gộp của tổng kết (spec fe-ai-trainer §2.2 "Giai đoạn summary"). Số dòng nhỏ (≤ số mã lỗi của
// bài) nên dùng `View`, không cần danh sách cuộn (spec §4 "Summary"; frontend-standards §10.6).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import { mistakeLine, type MistakeTally } from './summary-format';

const NO_MISTAKE = 'Không phát hiện lỗi tư thế';

export function MistakeList({ tallies }: { tallies: readonly MistakeTally[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Lỗi tư thế
      </AppText>
      {tallies.length === 0 && <AppText color={theme.textMuted}>{NO_MISTAKE}</AppText>}
      {tallies.map((tally) => (
        <View key={tally.code} style={styles.row}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <Ionicons name="warning-outline" size={sizes.tabIcon} color={theme.flame} />
          </View>
          <AppText style={styles.text}>{mistakeLine(tally)}</AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1 },
});

// Danh sách lỗi gộp của tổng kết (spec fe-ai-trainer §2.2 "Giai đoạn summary"; fe-ai-trainer-ux-v3 §2.6:
// thêm dòng "Cách sửa" riêng và nút "Vì sao?"). Số dòng nhỏ (≤ số mã lỗi của bài) nên dùng `View`, không cần
// danh sách cuộn (spec §4 "Summary"; frontend-standards §10.6).
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';

import { mistakeLine, type MistakeTally } from './summary-format';

const NO_MISTAKE = 'Không phát hiện lỗi tư thế';

type Props = {
  tallies: readonly MistakeTally[];
  onWhy?: (code: string) => void;
};

export function MistakeList({ tallies, onWhy }: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Lỗi tư thế
      </AppText>
      {tallies.length === 0 && <AppText color={theme.textMuted}>{NO_MISTAKE}</AppText>}
      {tallies.map((tally) => (
        <View key={tally.code} style={styles.row}>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.icon}>
            <Ionicons name="warning-outline" size={sizes.tabIcon} color={theme.flame} />
          </View>
          <View style={styles.content}>
            <AppText style={styles.text}>{mistakeLine(tally)}</AppText>
            {tally.correctionCue !== null && (
              <AppText variant="body" color={theme.textMuted}>
                {`Cách sửa: ${tally.correctionCue}`}
              </AppText>
            )}
          </View>
          {onWhy !== undefined && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Vì sao: ${tally.title}`}
              onPress={() => onWhy(tally.code)}
              style={({ pressed }) => [
                styles.whyButton,
                { borderColor: theme.border, backgroundColor: theme.surfaceMuted, opacity: pressed ? opacity.pressed : 1 },
              ]}
            >
              <AppText variant="meta" color={theme.text}>
                Vì sao?
              </AppText>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  icon: { paddingTop: spacing.xs },
  content: { flex: 1, gap: spacing.xs },
  text: { flexShrink: 1 },
  whyButton: {
    minHeight: sizes.touch,
    minWidth: sizes.touch,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
  },
});

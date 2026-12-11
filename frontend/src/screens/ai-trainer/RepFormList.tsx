// Thẻ chấm form từng rep ở màn tổng kết (spec fe-ai-trainer-ux-v3 §2.7, AIUX-13).
// Mỗi rep có icon phân biệt + nhãn chữ ("Rep N: đạt" / "Rep N: có lỗi"), không chỉ dựa vào màu (frontend-standards §10.1).
// Số rep trong một hiệp nhỏ nên render trực tiếp bằng `View` (frontend-standards §10.6).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import type { RepFormRow } from './rep-form';

type Props = {
  rows: readonly RepFormRow[];
};

export function RepFormList({ rows }: Props) {
  const theme = useTheme();
  if (rows.length === 0) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Form từng rep
      </AppText>
      {rows.map((row) => (
        <View key={row.repNo} style={styles.row} accessible accessibilityLabel={row.label}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <Ionicons
              name={row.hasIssue ? 'warning-outline' : 'checkmark-circle-outline'}
              size={sizes.tabIcon}
              color={row.hasIssue ? theme.flame : theme.accentSuccess}
            />
          </View>
          <AppText variant="body" style={styles.text}>
            {row.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flexShrink: 1 },
});

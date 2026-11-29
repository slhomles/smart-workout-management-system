// Thẻ 3 chỉ số của tổng kết (spec fe-ai-trainer §2.2 "Giai đoạn summary"; §4: như `StatCard` ảnh mẫu 11, bỏ kcal).
// `StatCard` chung tách số và nhãn thành hai dòng chữ riêng; ở đây mỗi chỉ số là MỘT dòng chữ ("84,6 % đúng
// form") để trình đọc màn hình đọc liền một câu, phần số được nhấn mạnh bằng chữ lồng.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import type { SummaryStat } from './summary-format';

export function SummaryStats({ stats }: { stats: readonly SummaryStat[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      {stats.map((stat) => (
        <View key={stat.key} style={styles.col}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <Ionicons name={stat.icon} size={sizes.tabIcon} color={theme.primary} />
          </View>
          <AppText variant="body" color={theme.textMuted} align="center">
            {stat.prefix}
            <AppText variant="title">{stat.value}</AppText>
            {stat.suffix}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', borderRadius: radius.card, paddingVertical: spacing.xl, paddingHorizontal: spacing.sm },
  col: { flex: 1, alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs },
});

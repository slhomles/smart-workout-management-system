import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/styles/theme';

/** Thẻ `surface` bo `card` chứa nội dung một mục (ảnh mẫu 01 "Mục tiêu hàng tuần", 04 danh sách trong thẻ trắng). */
export function SectionCard({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.surface }]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
});

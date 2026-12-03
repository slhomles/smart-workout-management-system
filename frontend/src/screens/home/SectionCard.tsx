import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/styles/theme';

type SectionCardProps = {
  children: ReactNode;
  testID?: string;
};

/** Thẻ nền `surface` viền mảnh `border`, bo `radius.card` theo phong cách `pro-dark`. */
export function SectionCard({ children, testID = 'section-card' }: SectionCardProps) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    padding: spacing.md,
    gap: spacing.md,
    borderWidth: 1,
  },
});

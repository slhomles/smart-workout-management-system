// Thẻ hướng dẫn đặt máy ở màn intro theo góc quay và chế độ bài tập (spec fe-ai-trainer-ux-v3 §2.7, AIUX-13).
// Danh sách ≤ 4 dòng nên render trực tiếp bằng `View` (frontend-standards §10.1, §10.6).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseMode, ExerciseRule } from '@/types/pose';

import { placementGuide } from './placement-guide';

type Props = {
  view: ExerciseRule['view'];
  mode?: ExerciseMode;
};

export function PlacementGuideCard({ view, mode }: Props) {
  const theme = useTheme();
  const lines = placementGuide(view, mode);
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.header}>
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <Ionicons name="phone-portrait-outline" size={sizes.tabIcon} color={theme.primary} />
        </View>
        <AppText variant="itemTitle" accessibilityRole="header">
          Đặt máy
        </AppText>
      </View>
      <View style={styles.list}>
        {lines.map((line) => (
          <AppText key={line} variant="body">
            {line}
          </AppText>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  list: { gap: spacing.xs },
});

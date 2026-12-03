// Mục "Bài tập gần đây" trên tab Khám phá (spec fe-explore-pro-list §2.1, §2.2; ảnh mẫu 01-fitai-exercises.jpg):
// tự ẩn khi danh sách rỗng hoặc đang lọc/tìm kiếm; đặt trong ListHeaderComponent nên dùng View thay vì ScrollView.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { useRecentExercises } from '@/store/recent-exercises';
import { opacity, sizes, spacing, useTheme } from '@/styles/theme';

import { ExerciseResultItem } from './ExerciseResultItem';

type Props = { hidden?: boolean };

export function RecentExercisesSection({ hidden = false }: Props) {
  const theme = useTheme();
  const items = useRecentExercises((state) => state.items);
  const clearRecent = useRecentExercises((state) => state.clearRecent);

  if (hidden || items.length === 0) return null;

  return (
    <View testID="recent-exercises-section" style={[styles.section, { borderBottomColor: theme.divider }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons
            name="time-outline"
            size={18}
            color={theme.text}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText variant="title" accessibilityRole="header">
            Bài tập gần đây
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xoá gần đây"
          onPress={clearRecent}
          hitSlop={spacing.lg}
          style={({ pressed }) => [styles.clearBtn, { opacity: pressed ? opacity.pressed : 1 }]}
        >
          <AppText variant="meta" color={theme.link}>
            Xoá gần đây
          </AppText>
        </Pressable>
      </View>
      <View>
        {items.map((exercise) => (
          <ExerciseResultItem key={exercise.slug} exercise={exercise} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.lg,
    paddingBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  clearBtn: { minHeight: sizes.touch, justifyContent: 'center', paddingLeft: spacing.sm },
});

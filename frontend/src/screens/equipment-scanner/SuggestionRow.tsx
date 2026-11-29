// Một bài gợi ý của kết quả quét (spec fe-equipment-scanner §2.2 "4 trạng thái" — có dữ liệu; §4 "Giao diện",
// dòng "Bài gợi ý"; ảnh mẫu 04 thẻ trắng lớn, 02 tia sét độ khó).
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ListItem, MediaThumb } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { SuggestedExercise } from '@/types/equipment-scanner';

// Spec §2.2: `MediaThumb` size 96 (frontend-standards §8.2: ảnh `ListItem` 96–120).
const SUGGESTION_THUMB_SIZE = 96;
const PRESSED_OPACITY = 0.6;
const DISABLED_OPACITY = 0.5;

type AddButtonProps = { exercise: SuggestedExercise; isAdding: boolean; onAdd: (exercise: SuggestedExercise) => void };

export type SuggestionRowProps = AddButtonProps & {
  canManageWorkout: boolean;
  /** Dòng đầu/cuối bo góc trên/dưới để cả danh sách trông như một thẻ trắng lớn (ảnh mẫu 04). */
  isFirst: boolean;
  isLast: boolean;
};

/** Nút riêng, không lồng trong `ListItem` để hai vùng bấm không chồng nhau (frontend-standards §10.2). */
function AddButton({ exercise, isAdding, onAdd }: AddButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Thêm ' + exercise.exercise_name + ' vào buổi tập'}
      accessibilityState={{ disabled: isAdding }}
      disabled={isAdding}
      onPress={() => onAdd(exercise)}
      style={({ pressed }) => [
        styles.add,
        { backgroundColor: theme.primarySoft },
        isAdding ? styles.disabled : pressed && styles.pressed,
      ]}
    >
      <Ionicons name="add" size={sizes.tabIcon} color={theme.primary} accessible={false} importantForAccessibility="no" />
      <AppText variant="label" color={theme.primary}>
        Thêm vào buổi tập
      </AppText>
    </Pressable>
  );
}

/** Không có media trong `SuggestedExerciseSchema` nên `MediaThumb` không có `uri` (spec §6 ý 10). */
function SuggestionRowView({ exercise, canManageWorkout, isAdding, onAdd, isFirst, isLast }: SuggestionRowProps) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }, isFirst && styles.first, isLast && styles.last]}>
      <ListItem
        title={exercise.exercise_name}
        difficultyRank={exercise.difficulty_rank}
        showArrow
        thumb={<MediaThumb size={SUGGESTION_THUMB_SIZE} />}
        onPress={() => router.push('/exercises/' + exercise.slug)}
      />
      {canManageWorkout && <AddButton exercise={exercise} isAdding={isAdding} onAdd={onAdd} />}
    </View>
  );
}

export const SuggestionRow = memo(SuggestionRowView);

const styles = StyleSheet.create({
  card: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, paddingTop: spacing.sm },
  last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, paddingBottom: spacing.lg },
  add: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: sizes.touch,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
  pressed: { opacity: PRESSED_OPACITY },
  disabled: { opacity: DISABLED_OPACITY },
});

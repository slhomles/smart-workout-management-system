// Một bài trong danh sách kết quả (spec fe-explore-pro-list §2.1, §2.2; ảnh mẫu 01-fitai-exercises.jpg):
// thumbnail gọn 64×64, tên, độ khó, pill loại bài, badge AI (khi có luật) và mũi tên.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, ListItem, MediaThumb } from '@/components/common';
import { useMediaUrl } from '@/hooks/exercise-wiki/useMediaUrl';
import { useRecentExercises } from '@/store/recent-exercises';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseSummary } from '@/types/exercise-wiki';
import { hasAiRules } from '@/utils/pose';

import { formatCategory } from './media-gallery';

// Spec fe-explore-pro-list §2.2: thu gọn ảnh danh sách về `sizes.thumb` (64×64).
export const RESULT_THUMB_SIZE = sizes.thumb;

export function formatExerciseCategory(category: string): string {
  return formatCategory(category);
}

function ResultBadges({ category, slug }: { category: string; slug: string }) {
  const theme = useTheme();
  const isAiSupported = hasAiRules(slug);
  return (
    <View style={styles.badges}>
      <View style={[styles.categoryPill, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
        <AppText variant="label" color={theme.text}>
          {formatExerciseCategory(category)}
        </AppText>
      </View>
      {isAiSupported && (
        <View accessibilityLabel="Hỗ trợ AI" style={[styles.aiBadge, { backgroundColor: theme.primary }]}>
          <Ionicons
            name="sparkles"
            size={11}
            color={theme.onPrimary}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText variant="label" color={theme.onPrimary}>
            AI
          </AppText>
        </View>
      )}
    </View>
  );
}

function ExerciseResultItemComponent({ exercise }: { exercise: ExerciseSummary }) {
  // `thumbnail_media_id = null` thì hook không gọi `getMedia`, `MediaThumb` hiện khối "Chưa có ảnh".
  const thumbUri = useMediaUrl(exercise.thumbnail_media_id);
  const addRecent = useRecentExercises((state) => state.addRecent);
  const handlePress = useCallback(() => {
    addRecent(exercise);
    router.push('/exercises/' + exercise.slug);
  }, [addRecent, exercise]);

  return (
    <ListItem
      title={exercise.name}
      meta={exercise.difficulty_name}
      difficultyRank={exercise.difficulty_rank}
      subtitleExtra={<ResultBadges category={exercise.category} slug={exercise.slug} />}
      showArrow
      thumb={<MediaThumb size={RESULT_THUMB_SIZE} uri={thumbUri} />}
      onPress={handlePress}
    />
  );
}

export const ExerciseResultItem = memo(ExerciseResultItemComponent);

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  categoryPill: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs / 2,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
  },
});

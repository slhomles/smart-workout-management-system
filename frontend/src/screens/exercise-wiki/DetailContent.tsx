// Trạng thái "có dữ liệu" của màn chi tiết bài tập (spec fe-exercise-wiki §2.2; fe-exercise-gallery-rich §2.1, §2.3, §6;
// ảnh mẫu 08, pro-dark 03): gallery đa phương tiện phía trên, tấm nội dung phủ lên với đầy đủ thông số và các mục kỹ thuật.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppText, DetailSheet, DifficultyBolts, GradientButton, LevelChip } from '@/components/common';
import { radius, spacing, useTheme, type LevelCode } from '@/styles/theme';
import type { ExerciseDetail } from '@/types/exercise-wiki';

import { AlternativesSection } from './AlternativesSection';
import { EquipmentLineSection, MistakesSection, MuscleSection, StepsSection } from './DetailSections';
import { ExerciseMediaGallery, GALLERY_ASPECT_RATIO, GALLERY_TABS_HEIGHT } from './ExerciseMediaGallery';
import { ExerciseSpecBadges } from './ExerciseSpecBadges';
import { buildExerciseGallery } from './media-gallery';
import { LEVEL_OPTIONS } from './wiki-utils';

/** `LevelChip` chỉ có màu cho 3 cấp độ của seed; mã lạ thì không hiện chip (spec §2.2 ý 1). */
function isLevelCode(code: string): code is LevelCode {
  return LEVEL_OPTIONS.some((option) => option.code === code);
}

function DetailIntro({ detail }: { detail: ExerciseDetail }) {
  const theme = useTheme();
  const { difficulty } = detail;
  return (
    <View style={styles.intro} testID="exercise-intro">
      <AppText variant="title">{detail.name}</AppText>
      {detail.name_en !== null && (
        <AppText variant="meta" color={theme.textMuted}>
          {detail.name_en}
        </AppText>
      )}
      <View style={styles.levelRow}>
        {isLevelCode(difficulty.code) && <LevelChip level={difficulty.code} label={difficulty.name} />}
        <DifficultyBolts rank={difficulty.rank} />
      </View>
      {detail.description !== null && <AppText>{detail.description}</AppText>}
    </View>
  );
}

export function DetailContent({ detail }: { detail: ExerciseDetail }) {
  const { width } = useWindowDimensions();
  const hasGalleryControls = useMemo(() => buildExerciseGallery(detail.media).length >= 2, [detail.media]);
  const baseMediaHeight = width / GALLERY_ASPECT_RATIO;
  // `DetailSheet` áp `marginTop: -radius.hero` phủ đáy khung media; cộng thêm chiều cao hàng tab + `radius.hero`
  // khi có >= 2 slide để hàng tab chuyển ảnh không bị tấm nội dung che khuất (quyết định D7).
  const mediaHeight = hasGalleryControls ? baseMediaHeight + GALLERY_TABS_HEIGHT + radius.hero : baseMediaHeight;

  return (
    <DetailSheet
      media={<ExerciseMediaGallery key={detail.id} media={detail.media} />}
      mediaHeight={mediaHeight}
      onBack={() => router.back()}
    >
      <DetailIntro detail={detail} />
      <ExerciseSpecBadges detail={detail} />
      {detail.supports_ai_tracking && (
        <GradientButton label="Tập với AI" onPress={() => router.push('/ai-trainer/' + detail.slug)} />
      )}
      <MuscleSection muscles={detail.muscles} />
      <EquipmentLineSection equipment={detail.equipment} />
      <StepsSection instructions={detail.instructions} />
      <MistakesSection mistakes={detail.mistakes} />
      <AlternativesSection slug={detail.slug} equipment={detail.equipment} />
    </DetailSheet>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});

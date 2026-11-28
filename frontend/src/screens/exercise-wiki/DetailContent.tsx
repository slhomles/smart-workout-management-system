// Trạng thái "có dữ liệu" của màn chi tiết bài tập (spec fe-exercise-wiki §2.2 "Màn chi tiết"; ảnh mẫu 08):
// media chính phía trên, tấm nội dung phủ lên với 7 phần theo đúng thứ tự spec.
import { router } from 'expo-router';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppText, DetailSheet, DifficultyBolts, GradientButton, LevelChip, MediaThumb } from '@/components/common';
import { useMediaUrl } from '@/hooks/exercise-wiki/useMediaUrl';
import { spacing, useTheme, type LevelCode } from '@/styles/theme';
import type { ExerciseDetail } from '@/types/exercise-wiki';

import { AlternativesSection } from './AlternativesSection';
import { EquipmentLineSection, MistakesSection, MuscleSection, StepsSection } from './DetailSections';
import { LEVEL_OPTIONS, pickHeroMedia } from './wiki-utils';

// Spec §2.2 "Màn chi tiết": media chính tỉ lệ 4/3, phủ hết chiều ngang.
const HERO_ASPECT_RATIO = 4 / 3;

/** `LevelChip` chỉ có màu cho 3 cấp độ của seed; mã lạ thì không hiện chip (spec §2.2 ý 1). */
function isLevelCode(code: string): code is LevelCode {
  return LEVEL_OPTIONS.some((option) => option.code === code);
}

function HeroMedia({ detail }: { detail: ExerciseDetail }) {
  // Không có media hoặc `getMedia` lỗi thì `uri = null`, `MediaThumb` tự hiện "Chưa có ảnh" (spec §2.4).
  const uri = useMediaUrl(pickHeroMedia(detail.media)?.media_id ?? null);
  return <MediaThumb uri={uri} size="100%" aspectRatio={HERO_ASPECT_RATIO} rounded={0} />;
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
  return (
    <DetailSheet
      media={<HeroMedia detail={detail} />}
      mediaHeight={width / HERO_ASPECT_RATIO}
      onBack={() => router.back()}
    >
      <DetailIntro detail={detail} />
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

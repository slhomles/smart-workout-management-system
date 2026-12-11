// Giai đoạn `intro` (spec fe-ai-trainer §2.2 "Giai đoạn intro"; §4 "Intro": `Screen`, tiêu đề `title`,
// hướng dẫn `body`, dòng "lần trước" `meta`, `GradientButton` ở cuối trong tầm ngón cái; ảnh mẫu 09).
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GradientButton, Screen } from '@/components/common';
import { useLastPoseAnalysis } from '@/hooks/ai-trainer/useLastPoseAnalysis';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseDetail } from '@/types/exercise-wiki';

import { lastAnalysisLine } from './ai-format';
import { RoundIconButton } from './RoundIconButton';
import type { SessionTarget } from './trainer-access';

export const START_LABEL = 'Bắt đầu tập với AI';
export const UPLOAD_VIDEO_LABEL = 'Tải video quay sẵn để phân tích';
const GUIDE = 'Đặt điện thoại ngang người, lùi lại để thấy toàn thân';

type Props = { detail: ExerciseDetail; target: SessionTarget | null; onStart: () => void };

/** Dòng "lần trước": đang tải thì không hiện; lỗi không chặn nút bắt đầu. */
function LastAnalysisLine({ exerciseId }: { exerciseId: number }) {
  const theme = useTheme();
  const query = useLastPoseAnalysis(exerciseId);
  let line: string | null = null;
  if (query.isError) line = 'Chưa tải được lần phân tích trước';
  else if (query.data !== undefined) {
    const latest = query.data.data[0];
    line = latest === undefined ? 'Chưa có lần phân tích nào' : lastAnalysisLine(latest);
  }
  if (line === null) return null;
  return (
    <AppText variant="meta" color={theme.textMuted}>
      {line}
    </AppText>
  );
}

export function IntroView({ detail, target, onStart }: Props) {
  const theme = useTheme();
  return (
    <Screen scroll={false}>
      <View style={styles.header}>
        <RoundIconButton icon="chevron-back" label="Quay lại" onPress={() => router.back()} />
      </View>
      <View style={styles.body}>
        <AppText variant="title">{detail.name}</AppText>
        {target !== null && (
          <AppText variant="itemTitle" color={theme.primary}>
            {`Hiệp ${target.next_set_no}`}
          </AppText>
        )}
        <AppText variant="body">{GUIDE}</AppText>
        <LastAnalysisLine exerciseId={detail.id} />
      </View>
      <View style={styles.actions}>
        <GradientButton label={START_LABEL} onPress={onStart} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={UPLOAD_VIDEO_LABEL}
          onPress={() => router.push('/ai-trainer/video/' + detail.slug)}
          style={({ pressed }) => [
            styles.uploadBtn,
            { borderColor: theme.primary, backgroundColor: theme.surface },
            pressed && { opacity: opacity.pressed },
          ]}
        >
          <Ionicons
            name="videocam-outline"
            size={sizes.tabIcon}
            color={theme.primary}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText variant="button" color={theme.primary}>
            {UPLOAD_VIDEO_LABEL}
          </AppText>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: spacing.sm, flexDirection: 'row' },
  body: { flex: 1, gap: spacing.md },
  actions: { gap: spacing.md },
  uploadBtn: {
    minHeight: sizes.button,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});

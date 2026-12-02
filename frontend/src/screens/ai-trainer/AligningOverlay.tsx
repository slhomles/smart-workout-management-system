// Giai đoạn `aligning` (spec fe-ai-trainer §2.2 "Giai đoạn aligning"; §4: viền xanh khi sẵn sàng, luôn kèm chữ
// "Đã thấy toàn thân" vì màu không là tín hiệu duy nhất; `CountdownRing` ở giữa như ảnh mẫu 09).
// Hiện hướng dẫn theo `framing_issue` và `view` (spec fe-camera-framing §2.3).
// Không có hoạt ảnh viền/nhịp đập nên không cần xét `isReduceMotionEnabled` (frontend-standards §10.5).
import { StyleSheet, View } from 'react-native';

import { AppText, CountdownRing } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { ExerciseRule } from '@/utils/pose';

import type { AlignmentState } from './alignment';
import { ALIGN_COUNTDOWN_SECONDS } from './constants';
import { FRAMING_GUIDANCE, framingHint } from './framing';

type Props = { alignment: AlignmentState; view: ExerciseRule['view'] };

export function AligningOverlay({ alignment, view }: Props) {
  const theme = useTheme();
  const secondsLeft = alignment.seconds_left;
  const isReady = secondsLeft !== null;
  const guidance = isReady ? FRAMING_GUIDANCE.ready : framingHint(alignment.framing_issue, view);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {isReady && <View style={[StyleSheet.absoluteFill, styles.frame, { borderColor: theme.primary }]} />}
      <View style={styles.center}>
        <View style={[styles.strip, { backgroundColor: theme.scrim }]}>
          <AppText variant="itemTitle" color={theme.onPrimary} align="center" accessibilityLiveRegion="polite">
            {guidance}
          </AppText>
        </View>
        {isReady && <CountdownRing remaining={secondsLeft} total={ALIGN_COUNTDOWN_SECONDS} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Độ dày viền theo nhịp 4 của token khoảng cách.
  frame: { borderWidth: spacing.xs, borderRadius: radius.card },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.lg },
  strip: { borderRadius: radius.card, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});

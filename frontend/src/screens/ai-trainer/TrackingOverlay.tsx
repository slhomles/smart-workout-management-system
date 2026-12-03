// Giai đoạn `tracking` (spec fe-ai-trainer §2.2 "Giai đoạn tracking"; §4: số rep cỡ `number` như ảnh mẫu 09, 10,
// chữ trắng trên dải nền tối mờ từ token; banner lỗi; nút "Dừng" pill cao 56 ở nửa dưới màn).
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GradientButton } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { formatTempoLine } from './ai-format';
import { SkeletonOverlay } from './SkeletonOverlay';
import { bannerCodes, type TrackingSnapshot } from './trainer-engine';
import { ViolationBanner } from './ViolationBanner';

export const STOP_LABEL = 'Dừng';

type Props = {
  snapshot: TrackingSnapshot;
  mistakes: readonly ExerciseMistake[];
  isMirrored: boolean;
  onStop: () => void;
};

function RepCounter({ snapshot }: { snapshot: TrackingSnapshot }) {
  const theme = useTheme();
  const { rep_count, last_rep } = snapshot.frame;
  return (
    <View style={[styles.strip, { backgroundColor: theme.scrim }]}>
      <View style={styles.countRow}>
        <AppText variant="number" color={theme.onPrimary}>
          {String(rep_count)}
        </AppText>
        <AppText variant="itemTitle" color={theme.onPrimary}>
          rep
        </AppText>
      </View>
      {last_rep !== null && (
        <AppText variant="body" color={theme.onPrimary}>
          {formatTempoLine(last_rep)}
        </AppText>
      )}
    </View>
  );
}

export function TrackingOverlay({ snapshot, mistakes, isMirrored, onStop }: Props) {
  const insets = useSafeAreaInsets();
  // Banner nằm dưới hàng nút tròn (cao `touch`) của `LiveView`; nút "Dừng" trên vùng an toàn đáy.
  const topInset = insets.top + spacing.lg + sizes.touch + spacing.md;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <SkeletonOverlay
        px={snapshot.px}
        width={snapshot.width}
        height={snapshot.height}
        violations={snapshot.frame.violations}
        isMirrored={isMirrored}
      />
      <View style={[styles.top, { paddingTop: topInset }]} pointerEvents="none">
        <ViolationBanner codes={bannerCodes(snapshot)} mistakes={mistakes} />
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.section }]} pointerEvents="box-none">
        <RepCounter snapshot={snapshot} />
        <GradientButton label={STOP_LABEL} onPress={onStop} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: spacing.lg },
  bottom: { flex: 1, justifyContent: 'flex-end', gap: spacing.lg, paddingHorizontal: spacing.lg },
  strip: { alignSelf: 'center', alignItems: 'center', borderRadius: radius.card, padding: spacing.lg },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
});

// Giai đoạn `tracking` (spec fe-ai-trainer §2.2 "Giai đoạn tracking"; §4: số rep cỡ `number` như ảnh mẫu 09, 10,
// chữ trắng trên dải nền tối mờ từ token; banner lỗi; nút "Dừng" pill cao 56 ở nửa dưới màn).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GradientButton } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { formatTempoLine } from './ai-format';
import { HoldTimer } from './HoldTimer';
import { SkeletonOverlay } from './SkeletonOverlay';
import type { TrackingSnapshot } from './trainer-engine';
import { ViolationBanner } from './ViolationBanner';

export const STOP_LABEL = 'Dừng';
const NO_VI_VOICE_MESSAGE = 'Thiết bị chưa có giọng tiếng Việt — vẫn rung cảnh báo';

type Props = {
  snapshot: TrackingSnapshot;
  /** Thời lượng giữ (ms) với bài isometric; `null`/`undefined` với bài đếm rep (spec fe-ai-trainer-ux-v3 §2.5). */
  holdMs?: number | null;
  bannerCode: string | null;
  mistakes: readonly ExerciseMistake[];
  isMirrored: boolean;
  isMissingViVoice?: boolean;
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

function VoiceUnavailableNotice() {
  const theme = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: theme.scrim }]} accessibilityLiveRegion="polite">
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name="information-circle-outline" size={sizes.tabIcon} color={theme.onPrimary} />
      </View>
      <AppText variant="meta" color={theme.onPrimary} style={styles.noticeText}>
        {NO_VI_VOICE_MESSAGE}
      </AppText>
    </View>
  );
}

export function TrackingOverlay({
  snapshot,
  holdMs = null,
  bannerCode,
  mistakes,
  isMirrored,
  isMissingViVoice = false,
  onStop,
}: Props) {
  const insets = useSafeAreaInsets();
  // Banner nằm dưới hàng nút tròn (cao `touch`) của `LiveView`; nút "Dừng" trên vùng an toàn đáy.
  const topInset = insets.top + spacing.lg + sizes.touch + spacing.md;
  const codes = bannerCode !== null ? [bannerCode] : [];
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
        <ViolationBanner codes={codes} mistakes={mistakes} />
        {isMissingViVoice && <VoiceUnavailableNotice />}
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.section }]} pointerEvents="box-none">
        {holdMs !== null ? <HoldTimer holdMs={holdMs} /> : <RepCounter snapshot={snapshot} />}
        <GradientButton label={STOP_LABEL} onPress={onStop} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.card,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  noticeText: { flex: 1 },
  bottom: { flex: 1, justifyContent: 'flex-end', gap: spacing.lg, paddingHorizontal: spacing.lg },
  strip: { alignSelf: 'center', alignItems: 'center', borderRadius: radius.card, padding: spacing.lg },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
});

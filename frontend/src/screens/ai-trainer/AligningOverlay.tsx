// Giai đoạn `aligning` (spec fe-ai-trainer §2.2 "Giai đoạn aligning"; §4: viền xanh khi sẵn sàng, luôn kèm chữ
// "Đã thấy toàn thân" vì màu không là tín hiệu duy nhất; `CountdownRing` ở giữa như ảnh mẫu 09).
// Hiện hướng dẫn theo `framing_issue` và `view` (spec fe-camera-framing §2.3), kèm dòng phụ nói rõ lý do.
// Khung xương vẽ ngay khi MediaPipe thấy người để người tập biết AI đang chạy, trước cả lúc đủ điều kiện đếm rep.
// Không có hoạt ảnh viền/nhịp đập nên không cần xét `isReduceMotionEnabled` (frontend-standards §10.5).
import { StyleSheet, View } from 'react-native';

import { AppText, CountdownRing, GradientButton } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { ExerciseRule } from '@/utils/pose';

import type { AlignmentState } from './alignment';
import { ALIGN_COUNTDOWN_SECONDS } from './constants';
import { FRAMING_DETAIL, FRAMING_GUIDANCE, framingDetail, framingHint } from './framing';
import { SkeletonOverlay } from './SkeletonOverlay';
import type { AlignPreview } from './useTrainerFlow';

type Props = {
  alignment: AlignmentState;
  view: ExerciseRule['view'];
  /** Landmark của khung mới nhất; có thì vẽ khung xương. */
  preview?: AlignPreview | null;
  isMirrored?: boolean;
  /** MediaPipe chưa trả khung nào sau `NO_FRAME_TIMEOUT_MS`: hiện cảnh báo và nút "Thử lại". */
  isStalled?: boolean;
  onRetry?: () => void;
};

function detailFor(alignment: AlignmentState, isReady: boolean, isStalled: boolean): string | null {
  if (isStalled) return FRAMING_DETAIL.no_frame;
  return isReady ? null : framingDetail(alignment.framing_issue);
}

function PreviewSkeleton({ preview, isMirrored }: { preview: AlignPreview | null; isMirrored: boolean }) {
  if (preview === null || preview.px.length === 0) return null;
  return <SkeletonOverlay px={preview.px} width={preview.width} height={preview.height} isMirrored={isMirrored} />;
}

function GuidanceStrip({ guidance, detail }: { guidance: string; detail: string | null }) {
  const theme = useTheme();
  return (
    <View style={[styles.strip, { backgroundColor: theme.scrim }]} pointerEvents="none">
      <AppText variant="itemTitle" color={theme.onPrimary} align="center" accessibilityLiveRegion="polite">
        {guidance}
      </AppText>
      {detail !== null && (
        <AppText variant="body" color={theme.onPrimary} align="center">
          {detail}
        </AppText>
      )}
    </View>
  );
}

export function AligningOverlay({ alignment, view, preview = null, isMirrored = false, isStalled = false, onRetry }: Props) {
  const theme = useTheme();
  const secondsLeft = alignment.seconds_left;
  const isReady = secondsLeft !== null;
  const guidance = isReady ? FRAMING_GUIDANCE.ready : framingHint(alignment.framing_issue, view);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <PreviewSkeleton preview={preview} isMirrored={isMirrored} />
      {isReady && (
        <View style={[StyleSheet.absoluteFill, styles.frame, { borderColor: theme.primary }]} pointerEvents="none" />
      )}
      <View style={styles.center} pointerEvents="box-none">
        <GuidanceStrip guidance={guidance} detail={detailFor(alignment, isReady, isStalled)} />
        {isReady && <CountdownRing remaining={secondsLeft} total={ALIGN_COUNTDOWN_SECONDS} />}
        {isStalled && onRetry !== undefined && <GradientButton label="Thử lại" onPress={onRetry} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Độ dày viền theo nhịp 4 của token khoảng cách.
  frame: { borderWidth: spacing.xs, borderRadius: radius.card },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.lg },
  strip: { borderRadius: radius.card, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs },
});

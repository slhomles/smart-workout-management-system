// Lớp phủ hiển thị số đo hiệu năng trên camera khi bật `perf=1` (spec fe-pose-engine-v3 §2.6).
// Chỉ dùng token của `theme.ts`, đặt dưới hàng nút tròn của `TopBar` và không chặn thao tác chạm.
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import { formatNumber } from '@/utils/format';

import type { PoseDelegateKind, PoseModelVariant } from '../camera/pose-camera-config';
import type { EngineProfile } from '../engine-profile';
import type { PerfPercentiles, PerfSnapshot } from './perf-stats';

const HUD_TITLE = 'Số đo hiệu năng';
const EMPTY_VALUE = '—';
const DEFAULT_FORMAT_LABEL = 'mặc định';

export type PerfHudMeta = {
  profile: EngineProfile;
  delegate: PoseDelegateKind;
  modelVariant: PoseModelVariant;
  formatLabel: string | null;
};

export type PerfHudProps = {
  snapshot: PerfSnapshot | null;
  meta: PerfHudMeta;
};

function formatMetric(value: number | null, maxFractionDigits = 1): string {
  return value === null ? EMPTY_VALUE : formatNumber(value, maxFractionDigits);
}

function formatPair(pair: PerfPercentiles): string {
  return `${formatMetric(pair.p50)} / ${formatMetric(pair.p95)}`;
}

function formatMilestones(snapshot: PerfSnapshot): string {
  const first = formatMetric(snapshot.first_result_ms, 0);
  const person = formatMetric(snapshot.first_person_ms, 0);
  const ready = formatMetric(snapshot.ready_ms, 0);
  return `${first} / ${person} / ${ready}`;
}

export function PerfHud({ snapshot, meta }: PerfHudProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  if (snapshot === null) return null;

  const top = insets.top + spacing.lg + sizes.touch + spacing.md;
  const formatText = meta.formatLabel ?? DEFAULT_FORMAT_LABEL;

  return (
    <View style={[styles.container, { top, backgroundColor: theme.scrim }]} pointerEvents="none">
      <AppText variant="label" color={theme.onPrimary}>
        {HUD_TITLE}
      </AppText>
      <AppText variant="meta" color={theme.onPrimary}>
        {`FPS: ${formatMetric(snapshot.fps)}`}
      </AppText>
      <AppText variant="meta" color={theme.onPrimary}>
        {`Suy luận p50/p95: ${formatPair(snapshot.inference_ms)} ms`}
      </AppText>
      <AppText variant="meta" color={theme.onPrimary}>
        {`JS p50/p95: ${formatPair(snapshot.js_ms)} ms`}
      </AppText>
      <AppText variant="meta" color={theme.onPrimary}>
        {`Khung rớt: ${formatNumber(snapshot.dropped_frames, 0)}`}
      </AppText>
      <AppText variant="meta" color={theme.onPrimary}>
        {`Đầu / Người / Sẵn sàng: ${formatMilestones(snapshot)} ms`}
      </AppText>
      <AppText variant="meta" color={theme.onPrimary}>
        {`${meta.delegate} · ${meta.modelVariant} · ${formatText}`}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: spacing.lg,
    borderRadius: radius.thumb,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
});

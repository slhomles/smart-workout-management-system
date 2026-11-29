import { StyleSheet, View } from 'react-native';
import Body, { type Slug } from 'react-native-body-highlighter';

import { radius, spacing, useTheme, type Palette } from '@/styles/theme';
import type { MuscleRecoveryStatus, RecoveryStatus } from '@/types/workout';

import { AppText } from './AppText';

/**
 * `heatmap_region_key` (18 khoá của `02_reference.sql`) → slug của `react-native-body-highlighter` 3.2 đang cài
 * (`dist/index.d.ts`: một slug `deltoids` chung cho cả vai) (spec fe-workout §2.3, §6 ý 9).
 */
export const HEATMAP_SLUGS: Record<string, Slug> = {
  chest: 'chest',
  lats: 'upper-back',
  traps: 'trapezius',
  upper_back: 'upper-back',
  lower_back: 'lower-back',
  front_delts: 'deltoids',
  side_delts: 'deltoids',
  rear_delts: 'deltoids',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearm',
  abs: 'abs',
  obliques: 'obliques',
  quads: 'quadriceps',
  hamstrings: 'hamstring',
  glutes: 'gluteal',
  calves: 'calves',
  adductors: 'adductors',
};

/** `intensity` của thư viện chọn màu `colors[intensity - 1]`: số càng lớn càng cần nghỉ. */
export const RECOVERY_INTENSITY: Record<RecoveryStatus, number> = { ready: 1, recovering: 2, fatigued: 3 };

export const RECOVERY_LABELS: Record<RecoveryStatus, string> = {
  fatigued: 'Cần nghỉ',
  recovering: 'Đang hồi phục',
  ready: 'Sẵn sàng',
};

const LEGEND_ORDER: RecoveryStatus[] = ['fatigued', 'recovering', 'ready'];
// Hình gốc của thư viện rộng 200 × scale; 0,75 để hai hình trước/sau đặt vừa cạnh nhau trong một thẻ.
const BODY_SCALE = 0.75;

export type HeatmapPoint = { slug: Slug; intensity: number };
type HeatmapItem = Pick<MuscleRecoveryStatus, 'heatmap_region_key' | 'recovery_status'>;

/** Gộp theo slug, giữ trạng thái nặng nhất; bỏ khoá lạ; sắp theo slug. */
export function toHeatmapData(items: HeatmapItem[]): HeatmapPoint[] {
  const bySlug = new Map<Slug, number>();
  for (const item of items) {
    const slug = HEATMAP_SLUGS[item.heatmap_region_key];
    if (!slug) continue;
    const intensity = RECOVERY_INTENSITY[item.recovery_status];
    bySlug.set(slug, Math.max(bySlug.get(slug) ?? 0, intensity));
  }
  return [...bySlug.entries()]
    .map(([slug, intensity]) => ({ slug, intensity }))
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/** Thứ tự khớp `RECOVERY_INTENSITY`: sẵn sàng (xanh), đang hồi phục (vàng), cần nghỉ (đỏ) (spec §6 ý 9, Q9). */
function heatmapColors(theme: Palette): string[] {
  return [theme.primary, theme.badgeYellow, theme.flame];
}

function countStatus(items: MuscleRecoveryStatus[], status: RecoveryStatus): number {
  return items.filter((item) => item.recovery_status === status).length;
}

function Legend({ colors }: { colors: string[] }) {
  return (
    <View style={styles.legend}>
      {LEGEND_ORDER.map((status) => (
        <View key={status} style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors[RECOVERY_INTENSITY[status] - 1] }]} />
          <AppText variant="meta">{RECOVERY_LABELS[status]}</AppText>
        </View>
      ))}
    </View>
  );
}

/** Bản đồ phục hồi nhóm cơ, hình trước và sau cạnh nhau (`frontend-standards.md` §8.2). */
export function MuscleHeatmap({ items }: { items: MuscleRecoveryStatus[] }) {
  const theme = useTheme();
  const data = toHeatmapData(items);
  const colors = heatmapColors(theme);
  const label =
    `Bản đồ phục hồi: ${countStatus(items, 'fatigued')} nhóm cần nghỉ, ` +
    `${countStatus(items, 'recovering')} nhóm đang hồi phục`;
  return (
    <View accessible accessibilityLabel={label} style={styles.box}>
      <View style={styles.bodies}>
        {(['front', 'back'] as const).map((side) => (
          <Body
            key={side}
            side={side}
            data={data}
            colors={colors}
            scale={BODY_SCALE}
            defaultFill={theme.divider}
            border={theme.textMuted}
          />
        ))}
      </View>
      <Legend colors={colors} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.md },
  bodies: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: spacing.md, height: spacing.md, borderRadius: radius.pill },
});

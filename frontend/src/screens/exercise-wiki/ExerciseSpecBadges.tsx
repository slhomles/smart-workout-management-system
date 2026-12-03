// Lưới thông số kỹ thuật bài tập (spec fe-exercise-gallery-rich §2.1, §2.4; ảnh mẫu pro-dark 03).
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import { getPoseRules } from '@/utils/pose/rules';

import {
  formatAiMode,
  formatCategory,
  formatForceType,
  formatLaterality,
  formatMechanic,
  formatMetValue,
} from './media-gallery';

export type SpecBadgeSource = Pick<
  ExerciseDetail,
  'slug' | 'category' | 'mechanic' | 'force_type' | 'is_unilateral' | 'met_value' | 'supports_ai_tracking'
>;

export type SpecBadgeKey = 'category' | 'mechanic' | 'force' | 'laterality' | 'met' | 'ai';

export type SpecBadge = {
  key: SpecBadgeKey;
  label: string;
};

/** Dựng danh sách nhãn thông số theo đúng thứ tự spec §2.4, bỏ qua các trường `null`. */
export function buildSpecBadges(detail: SpecBadgeSource): SpecBadge[] {
  const badges: SpecBadge[] = [{ key: 'category', label: formatCategory(detail.category) }];
  const mechanic = formatMechanic(detail.mechanic);
  if (mechanic !== null) badges.push({ key: 'mechanic', label: mechanic });
  const force = formatForceType(detail.force_type);
  if (force !== null) badges.push({ key: 'force', label: force });
  badges.push({ key: 'laterality', label: formatLaterality(detail.is_unilateral) });
  const met = formatMetValue(detail.met_value);
  if (met !== null) badges.push({ key: 'met', label: met });
  const rule = detail.supports_ai_tracking ? getPoseRules(detail.slug) : null;
  if (rule !== null) badges.push({ key: 'ai', label: formatAiMode(rule.mode) });
  return badges;
}

export function ExerciseSpecBadges({ detail }: { detail: SpecBadgeSource }): ReactElement {
  const theme = useTheme();
  const badges = buildSpecBadges(detail);
  return (
    <View style={styles.container} testID="exercise-spec-badges">
      {badges.map(({ key, label }) => (
        <View
          key={key}
          testID={'spec-badge-' + key}
          style={[
            styles.badge,
            {
              backgroundColor: theme.surfaceMuted,
              borderColor: key === 'ai' ? theme.primary : theme.border,
            },
          ]}
        >
          <AppText variant="meta" color={theme.text}>
            {label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  badge: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
});

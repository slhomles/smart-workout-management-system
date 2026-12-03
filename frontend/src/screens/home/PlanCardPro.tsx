import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, DifficultyBolts, type IconName } from '@/components/common';
import { fonts, opacity, radius, sizes, spacing, useTheme, type Palette } from '@/styles/theme';

export type PlanCardProProps = {
  title: string;
  subtitle?: string;
  pills?: readonly string[];
  badge?: string;
  tag?: string;
  difficultyRank?: number;
  actionLabel: string;
  actionIcon?: IconName;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
};

type HeaderProps = { title: string; subtitle?: string; badge?: string; theme: Palette };
type ActionProps = { actionLabel: string; actionIcon?: IconName; isLoading: boolean; theme: Palette };
type MetaRowProps = { difficultyRank?: number; tag?: string; pills?: readonly string[]; theme: Palette };

function resolveCardOpacity(isDisabled: boolean, isPressed: boolean): number {
  if (isDisabled) return opacity.disabled;
  return isPressed ? opacity.pressed : 1;
}

function PlanCardHeader({ title, subtitle, badge, theme }: HeaderProps) {
  return (
    <View style={styles.headerContent}>
      <View style={styles.titleRow}>
        <AppText variant="itemTitle" numberOfLines={2} style={styles.title}>
          {title}
        </AppText>
        {badge ? (
          <View style={[styles.badge, { backgroundColor: theme.primarySoft }]}>
            <AppText variant="label" color={theme.primary}>
              {badge}
            </AppText>
          </View>
        ) : null}
      </View>
      {subtitle ? (
        <AppText variant="meta" color={theme.textMuted} numberOfLines={2}>
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

function PlanCardAction({ actionLabel, actionIcon, isLoading, theme }: ActionProps) {
  return (
    <View
      testID="plan-card-action"
      style={[styles.action, { borderColor: theme.primary, backgroundColor: theme.primarySoft }]}
    >
      {isLoading ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <>
          {actionIcon ? (
            <Ionicons name={actionIcon} size={16} color={theme.primary} accessible={false} importantForAccessibility="no" />
          ) : null}
          <AppText variant="meta" color={theme.primary} style={styles.actionText}>
            {actionLabel}
          </AppText>
        </>
      )}
    </View>
  );
}

function PlanCardMetaRow({ difficultyRank, tag, pills, theme }: MetaRowProps) {
  const hasPills = Boolean(pills && pills.length > 0);
  if (difficultyRank == null && !tag && !hasPills) return null;
  const pillSurface = { backgroundColor: theme.surfaceMuted, borderColor: theme.border };
  return (
    <View style={styles.metaRow}>
      {difficultyRank != null ? <DifficultyBolts rank={difficultyRank} /> : null}
      {tag ? (
        <View style={[styles.pill, pillSurface]}>
          <AppText variant="label" color={theme.text}>
            {tag}
          </AppText>
        </View>
      ) : null}
      {pills?.map((pill, index) => (
        <View key={`${pill}-${index}`} style={[styles.pill, pillSurface]}>
          <AppText variant="meta" color={theme.text}>
            {pill}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Thẻ giáo án/giáo án mẫu gọn kiểu `02-fitai-workouts.jpg` dùng 1 Pressable duy nhất bọc toàn thẻ. */
export function PlanCardPro(props: PlanCardProProps) {
  const { title, subtitle, pills, badge, tag, difficultyRank, actionLabel, actionIcon, onPress, testID } = props;
  const isLoading = Boolean(props.loading);
  const isDisabled = Boolean(props.disabled || isLoading);
  const theme = useTheme();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={actionLabel}
      accessibilityState={{ disabled: isDisabled, busy: isLoading }}
      disabled={isDisabled}
      onPress={() => {
        if (!isDisabled) onPress();
      }}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border, opacity: resolveCardOpacity(isDisabled, pressed) },
      ]}
    >
      <View style={styles.topRow}>
        <PlanCardHeader title={title} subtitle={subtitle} badge={badge} theme={theme} />
        <PlanCardAction actionLabel={actionLabel} actionIcon={actionIcon} isLoading={isLoading} theme={theme} />
      </View>
      <PlanCardMetaRow difficultyRank={difficultyRank} tag={tag} pills={pills} theme={theme} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, padding: spacing.md, gap: spacing.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  headerContent: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { flexShrink: 1, fontFamily: fonts.bold },
  badge: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs / 2 },
  action: {
    borderWidth: 1,
    borderRadius: radius.icon,
    minHeight: sizes.touch,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  actionText: { fontFamily: fonts.semibold },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
});

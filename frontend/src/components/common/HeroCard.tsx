import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/styles/theme';

import { AppText } from './AppText';
import type { IconName } from './FilterTile';
import { GradientButton } from './GradientButton';

export type HeroStat = { icon: IconName; value: string; label: string };

type Props = {
  title: string;
  tag?: string;
  subtitle?: string;
  stats?: HeroStat[];
  ctaLabel?: string;
  onPress?: () => void;
  tone?: 'blue' | 'orange';
  media?: ReactNode;
};

/** Thẻ lớn gradient gọn (ảnh mẫu 02-fitai-workouts.jpg): nhãn góc, tiêu đề, lưới 2×2 thông số, nút trắng. */
export function HeroCard({ title, tag, subtitle, stats = [], ctaLabel, onPress, tone = 'blue', media }: Props) {
  const theme = useTheme();
  const colors = tone === 'orange' ? theme.orangeGradient : theme.heroGradient;
  return (
    <View style={styles.wrap}>
      {tag && (
        <View style={[styles.tag, { backgroundColor: theme.tagPeach }]}>
          <AppText variant="label" color={theme.onTag}>
            {tag.toUpperCase()}
          </AppText>
        </View>
      )}
      <LinearGradient
        testID="hero-card"
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.card, { borderColor: theme.border }]}
      >
        {media && <View style={styles.media}>{media}</View>}
        <AppText variant="display" color={theme.onPrimary} style={styles.title}>
          {title}
        </AppText>
        {subtitle && <AppText color={theme.onPrimary}>{subtitle}</AppText>}
        {stats.length > 0 && (
          <View style={styles.grid}>
            {stats.map((s) => (
              <View key={s.label} style={styles.stat}>
                <View style={[styles.statIcon, { backgroundColor: theme.glass }]}>
                  <Ionicons name={s.icon} size={18} color={theme.onPrimary} />
                </View>
                <View>
                  <AppText variant="itemTitle" color={theme.onPrimary}>
                    {s.value}
                  </AppText>
                  <AppText variant="meta" color={theme.onPrimary} style={styles.dim}>
                    {s.label}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        )}
        {ctaLabel && onPress && <GradientButton label={ctaLabel} onPress={onPress} variant="white" />}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: spacing.md },
  tag: {
    position: 'absolute',
    top: 0,
    left: spacing.xl,
    zIndex: 1,
    borderRadius: radius.icon,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  card: {
    borderRadius: radius.hero,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  media: { position: 'absolute', right: 0, bottom: 0, top: 0, width: '45%' },
  title: { maxWidth: '65%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  stat: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statIcon: { width: 34, height: 34, borderRadius: radius.icon, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.75 },
});

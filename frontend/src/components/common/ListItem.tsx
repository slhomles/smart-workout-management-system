import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/styles/theme';

import { AppText } from './AppText';
import { DifficultyBolts } from './DifficultyBolts';

type Props = {
  title: string;
  meta?: string;
  thumb?: ReactNode;
  difficultyRank?: number;
  subtitleExtra?: ReactNode;
  badge?: string;
  showArrow?: boolean;
  onPress?: () => void;
};

function IndicatorRow({ difficultyRank, subtitleExtra }: Pick<Props, 'difficultyRank' | 'subtitleExtra'>) {
  if (difficultyRank == null && (subtitleExtra == null || subtitleExtra === false)) return null;
  return (
    <View style={styles.indicatorRow}>
      {difficultyRank != null && <DifficultyBolts rank={difficultyRank} />}
      {subtitleExtra}
    </View>
  );
}

/** Dòng danh sách gọn (ảnh mẫu `01-fitai-exercises.jpg`): ảnh bo góc, tên đậm, dòng phụ, hàng chỉ báo, chevron. */
export function ListItem({
  title,
  meta,
  thumb,
  difficultyRank,
  subtitleExtra,
  badge,
  showArrow = false,
  onPress,
}: Props) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={styles.row}>
      {thumb}
      <View style={[styles.body, { borderBottomColor: theme.divider }]}>
        <View style={styles.titleRow}>
          <AppText variant="itemTitle" numberOfLines={2} style={styles.flex}>
            {title}
          </AppText>
          {badge && (
            <View style={[styles.badge, { backgroundColor: theme.primarySoft }]}>
              <AppText variant="label" color={theme.primary}>
                {badge}
              </AppText>
            </View>
          )}
        </View>
        {meta && (
          <AppText variant="meta" color={theme.textMuted}>
            {meta}
          </AppText>
        )}
        <IndicatorRow difficultyRank={difficultyRank} subtitleExtra={subtitleExtra} />
      </View>
      {showArrow && (
        <Ionicons name="chevron-forward" size={18} color={theme.textMuted} testID="list-item-chevron" />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  body: { flex: 1, gap: spacing.xs, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  indicatorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  badge: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
});

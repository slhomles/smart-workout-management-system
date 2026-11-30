// Vòng tròn nhóm cơ của tab Khám phá (spec fe-exercise-wiki §2.2 ý 3, §4 "Giao diện"; ảnh mẫu 06).
// Dùng icon vì `catalog.muscle_groups` không có media (spec §6 ý 12, Q10).
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { opacity, radius, spacing, useTheme } from '@/styles/theme';
import type { MuscleGroup } from '@/types/exercise-wiki';

// Kích thước theo spec §4 "Giao diện": vòng đường kính ~72, đang chọn viền 2 px.
const CIRCLE_SIZE = 72;
const ICON_SIZE = 32;
const SELECTED_BORDER_WIDTH = 2;

type Props = { group: MuscleGroup; isSelected: boolean; onToggle: (id: number) => void };

export function MuscleCircle({ group, isSelected, onToggle }: Props) {
  const theme = useTheme();
  const circleColors = {
    backgroundColor: isSelected ? theme.primarySoft : theme.surfaceMuted,
    borderColor: isSelected ? theme.primary : 'transparent',
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={group.name}
      accessibilityState={{ selected: isSelected }}
      onPress={() => onToggle(group.id)}
      style={({ pressed }) => [styles.item, { opacity: pressed ? opacity.pressed : 1 }]}
    >
      <View style={[styles.circle, circleColors]}>
        <Ionicons name="body-outline" size={ICON_SIZE} color={theme.primary} />
      </View>
      <AppText variant="meta" align="center" numberOfLines={2} color={isSelected ? theme.primary : theme.text}>
        {group.name}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: { width: CIRCLE_SIZE, alignItems: 'center', gap: spacing.sm },
  circle: {
    width: CIRCLE_SIZE,
    height: CIRCLE_SIZE,
    borderRadius: radius.pill,
    borderWidth: SELECTED_BORDER_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

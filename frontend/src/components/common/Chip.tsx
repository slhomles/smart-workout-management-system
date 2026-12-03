import { Pressable, StyleSheet } from 'react-native';

import { levelColors, opacity, radius, sizes, spacing, useTheme, type LevelCode, type Palette } from '@/styles/theme';

import { AppText } from './AppText';

type ChipProps = { label: string; selected?: boolean; solid?: boolean; onPress?: () => void };

function chipColors(theme: Palette, selected: boolean, solid: boolean) {
  if (selected && solid) {
    return { bg: theme.primary, fg: theme.onPrimary, borderColor: 'transparent' };
  }
  if (selected) {
    return { bg: theme.primarySoft, fg: theme.primary, borderColor: theme.primary };
  }
  return { bg: theme.surfaceMuted, fg: theme.textMuted, borderColor: theme.border };
}

/**
 * Chip viên thuốc (ảnh mẫu 02-fitai-workouts.jpg). Đang chọn: nền xanh nhạt + viền xanh 1px, hoặc `solid` nền xanh đặc.
 * Chưa chọn: nền xám + viền mảnh `border`, chữ xám.
 */
export function Chip({ label, selected = false, solid = false, onPress }: ChipProps) {
  const theme = useTheme();
  const { bg, fg, borderColor } = chipColors(theme, selected, solid);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: bg, borderColor, opacity: pressed ? opacity.pressed : 1 },
      ]}
    >
      <AppText variant="itemTitle" color={fg}>
        {label}
      </AppText>
    </Pressable>
  );
}

type LevelChipProps = { level: LevelCode; label?: string; selected?: boolean; onPress?: () => void };

/**
 * Chip cấp độ 3 màu (ảnh mẫu 06). Chỉ là nút (có role, nhãn, trạng thái chọn) khi có `onPress`;
 * không có `onPress` thì là nhãn tĩnh như trước. Đang chọn: viền 1px cùng màu chữ của cấp độ.
 */
export function LevelChip({ level, label, selected = false, onPress }: LevelChipProps) {
  const color = levelColors[level];
  const text = label ?? color.label;
  const a11y = onPress
    ? { accessibilityRole: 'button' as const, accessibilityLabel: text, accessibilityState: { selected } }
    : {};
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      {...a11y}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: color.bg, opacity: pressed ? opacity.pressed : 1 },
        selected && { borderColor: color.fg },
      ]}
    >
      <AppText variant="itemTitle" color={color.fg}>
        {text}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: sizes.touch,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: spacing.lg,
  },
});

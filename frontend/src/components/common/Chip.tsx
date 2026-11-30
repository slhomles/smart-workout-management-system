import { Pressable, StyleSheet } from 'react-native';

import { levelColors, opacity, radius, sizes, spacing, useTheme, type LevelCode } from '@/styles/theme';

import { AppText } from './AppText';

type ChipProps = { label: string; selected?: boolean; solid?: boolean; onPress?: () => void };

/**
 * Chip viên thuốc (ảnh mẫu 02, 05, 07). Đang chọn: nền xanh nhạt + viền xanh 2px, hoặc `solid` nền xanh đặc.
 * Chưa chọn: nền xám, chữ xám.
 */
export function Chip({ label, selected = false, solid = false, onPress }: ChipProps) {
  const theme = useTheme();
  const active = selected && !solid;
  const filled = selected && solid;
  const bg = filled ? theme.primary : active ? theme.primarySoft : theme.surfaceMuted;
  const fg = filled ? theme.onPrimary : active ? theme.primary : theme.textMuted;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: bg, borderColor: active ? theme.primary : 'transparent', opacity: pressed ? opacity.pressed : 1 },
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
 * không có `onPress` thì là nhãn tĩnh như trước. Đang chọn: viền 2px cùng màu chữ của cấp độ.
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
    borderWidth: 2,
    borderColor: 'transparent',
    paddingHorizontal: spacing.xl,
  },
});

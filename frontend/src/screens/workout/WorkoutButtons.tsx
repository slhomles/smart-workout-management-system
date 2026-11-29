// Nút phụ của các màn tập luyện. Nút chính dùng `GradientButton` (frontend-standards §8.2); hai nút dưới đây
// cho thao tác phụ đặt trên nền `surface`, nơi biến thể trắng/mờ của `GradientButton` không nhìn thấy.
import { Pressable, StyleSheet } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

type ButtonProps = { label: string; onPress: () => void };

/** Nút viên thuốc viền `primary`, cao bằng `GradientButton` (vd "Xếp lịch", "Tiếp tục buổi dở"). */
export function OutlineButton({ label, onPress }: ButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.outline, { borderColor: theme.primary, opacity: pressed ? 0.85 : 1 }]}
    >
      <AppText variant="button" color={theme.primary}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Nút chữ màu `link`, vùng bấm ≥ 44 pt (vd "Đóng", "Thử lại" trong khung đổi bài). */
export function TextButton({ label, onPress }: ButtonProps) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.text}>
      <AppText color={theme.link}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outline: {
    minHeight: sizes.button,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 2,
    paddingHorizontal: spacing.xl,
  },
  text: { minHeight: sizes.touch, minWidth: sizes.touch, justifyContent: 'center', alignSelf: 'flex-start' },
});

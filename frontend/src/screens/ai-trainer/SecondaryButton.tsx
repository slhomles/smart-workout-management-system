// Nút phụ viền màu của màn AI ("Quay lại" trong tổng kết, "Bỏ kết quả"). Nút chính dùng `GradientButton`
// (frontend-standards §8.2); biến thể trắng/mờ của nó gần như không thấy trên nền `background` sáng.
// Thao tác phá huỷ dùng tông `flame`, luôn kèm chữ vì màu không là tín hiệu duy nhất (§10.1).
import { Pressable, StyleSheet } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

type Props = { label: string; onPress: () => void; isDestructive?: boolean; isDisabled?: boolean };

export function SecondaryButton({ label, onPress, isDestructive = false, isDisabled = false }: Props) {
  const theme = useTheme();
  const color = isDestructive ? theme.flame : theme.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={isDisabled}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch; nút bị khoá mờ hẳn (frontend-standards §10.2).
      style={({ pressed }) => [styles.button, { borderColor: color, opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1 }]}
    >
      <AppText variant="button" color={color}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: sizes.button,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    // Viền theo nhịp 2 như nút viền của các màn tập luyện.
    borderWidth: 2,
    paddingHorizontal: spacing.xl,
  },
});

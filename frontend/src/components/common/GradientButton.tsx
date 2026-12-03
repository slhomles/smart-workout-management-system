import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';

import { AppText } from './AppText';

type Variant = 'gradient' | 'white' | 'ghost';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  /** Nhãn cho trình đọc màn hình khi chữ hiển thị là ký hiệu ("+20s"); mặc định là `label`. */
  accessibilityLabel?: string;
};

/**
 * Nút viên thuốc (ảnh mẫu 08: gradient cyan → xanh; 01: nút trắng chữ xanh trên thẻ gradient;
 * 10: `ghost` nền trắng mờ trên màn xanh).
 */
export function GradientButton({ label, onPress, variant = 'gradient', loading = false, disabled = false, accessibilityLabel }: Props) {
  const theme = useTheme();
  const textColor = variant === 'white' ? theme.primary : theme.onPrimary;
  const content = loading ? <ActivityIndicator color={textColor} /> : <AppText variant="button" color={textColor}>{label}</AppText>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      // Khai báo rõ để trình đọc màn hình báo nút đang khoá/đang xử lý khi `loading` (frontend-standards §10.1, §10.2).
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.wrap, { opacity: disabled ? opacity.disabled : pressed ? opacity.pressed : 1 }]}
    >
      <ButtonSurface variant={variant}>{content}</ButtonSurface>
    </Pressable>
  );
}

/** Nền của nút theo biến thể: gradient, trắng đặc hoặc trắng mờ. */
function ButtonSurface({ variant, children }: { variant: Variant; children: ReactNode }) {
  const theme = useTheme();
  if (variant === 'gradient') {
    return (
      <LinearGradient colors={theme.primaryGradient} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.inner}>
        {children}
      </LinearGradient>
    );
  }
  return <View style={[styles.inner, { backgroundColor: variant === 'white' ? theme.onPrimary : theme.glass }]}>{children}</View>;
}

const styles = StyleSheet.create({
  wrap: { minHeight: sizes.button, borderRadius: radius.pill, overflow: 'hidden' },
  inner: {
    minHeight: sizes.button,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
});

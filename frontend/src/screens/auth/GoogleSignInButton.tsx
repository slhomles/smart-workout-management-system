/**
 * Nút outline "Tiếp tục với Google" (doc 04 §7 ý 9; frontend-standards §10).
 * Ẩn hoàn toàn nếu chưa cấu hình `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
 */
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';

import { getGoogleWebClientId } from './sign-in';

export const GOOGLE_SIGN_IN_LABEL = 'Tiếp tục với Google';

type Props = {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
};

export function GoogleSignInButton({ onPress, loading = false, disabled = false }: Props) {
  const theme = useTheme();
  if (!getGoogleWebClientId()) return null;

  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={GOOGLE_SIGN_IN_LABEL}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: theme.surface,
          borderColor: theme.divider,
          opacity: isDisabled ? opacity.disabled : pressed ? opacity.pressed : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={theme.primary} />
      ) : (
        <View style={styles.content}>
          <Ionicons name="logo-google" size={20} color={theme.text} importantForAccessibility="no" />
          <AppText variant="button" color={theme.text}>
            {GOOGLE_SIGN_IN_LABEL}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: sizes.button,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});

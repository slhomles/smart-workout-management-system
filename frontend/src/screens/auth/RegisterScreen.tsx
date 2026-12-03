// Màn đăng ký (spec fe-auth §2.1, §2.2, §2.4). Không có ảnh mẫu riêng; nút theo ảnh 08 (`GradientButton`).
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GradientButton, Screen, ScreenHeader, TextField } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';

import { GoogleSignInButton } from './GoogleSignInButton';
import type { RegisterField } from './register-errors';
import { useGoogleSignIn } from './useGoogleSignIn';
import { useRegisterForm, type RegisterForm } from './useRegisterForm';

const LOGIN_LINK = 'Đã có tài khoản? Đăng nhập';

type FieldConfig = { field: RegisterField; label: string } & Pick<
  ComponentProps<typeof TextField>,
  'keyboardType' | 'autoCapitalize' | 'secureTextEntry' | 'autoComplete' | 'textContentType'
>;

// Mật khẩu đăng ký là mật khẩu mới: hệ điều hành gợi ý tạo và lưu mật khẩu (frontend-standards §10.3).
const NEW_PASSWORD_INPUT = {
  secureTextEntry: true,
  autoCapitalize: 'none',
  autoComplete: 'new-password',
  textContentType: 'newPassword',
} as const;

// Nhãn theo spec fe-auth §2.4; cũng là `accessibilityLabel` và `testID` (`field-<nhãn>`) của ô.
const FIELDS: readonly FieldConfig[] = [
  {
    field: 'email',
    label: 'Email',
    keyboardType: 'email-address',
    autoCapitalize: 'none',
    autoComplete: 'email',
    textContentType: 'emailAddress',
  },
  { field: 'display_name', label: 'Tên hiển thị' },
  { field: 'full_name', label: 'Họ và tên' },
  { field: 'password', label: 'Mật khẩu', ...NEW_PASSWORD_INPUT },
  { field: 'password_confirm', label: 'Nhập lại mật khẩu', ...NEW_PASSWORD_INPUT },
];

function RegisterFields({ form }: { form: RegisterForm }) {
  return (
    <>
      {FIELDS.map(({ field, ...inputProps }) => (
        <TextField
          key={field}
          {...inputProps}
          value={form.values[field]}
          onChangeText={form.setValue(field)}
          error={form.errors.fields[field]}
        />
      ))}
    </>
  );
}

export default function RegisterScreen() {
  const theme = useTheme();
  const form = useRegisterForm();
  const google = useGoogleSignIn();
  const formError = form.errors.form ?? google.error;

  const handleRegisterSubmit = () => {
    google.clearError();
    return form.submit();
  };

  return (
    <Screen header={<ScreenHeader title="Đăng ký" />} keyboardAvoiding>
      <View style={styles.form}>
        <RegisterFields form={form} />
        {formError ? (
          <AppText variant="meta" color={theme.flame} accessibilityRole="alert">
            {formError}
          </AppText>
        ) : null}
        <GradientButton label="Đăng ký" onPress={handleRegisterSubmit} loading={form.isSubmitting} disabled={google.isLoading} />
        <GoogleSignInButton onPress={google.submit} loading={google.isLoading} disabled={form.isSubmitting} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={LOGIN_LINK}
          onPress={() => router.replace('/login')}
          style={styles.link}
        >
          <AppText color={theme.link}>{LOGIN_LINK}</AppText>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  link: { minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});

// Nút tròn chỉ có icon ("Quay lại", "Đổi camera") của màn AI (spec fe-ai-trainer §4 "Aligning / tracking":
// nút tròn mờ ở trên, vùng chạm ≥ 44 pt; frontend-standards §10.1, §10.2). Trên camera dùng nền `scrim`.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, type AccessibilityState } from 'react-native';

import type { IconName } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

type Props = {
  icon: IconName;
  label: string;
  onPress: () => void;
  isOnCamera?: boolean;
  accessibilityState?: AccessibilityState;
};

const HIT_SLOP = { top: spacing.xs, bottom: spacing.xs, left: spacing.xs, right: spacing.xs };

export function RoundIconButton({ icon, label, onPress, isOnCamera = false, accessibilityState }: Props) {
  const theme = useTheme();
  const background = isOnCamera ? theme.scrim : theme.surfaceMuted;
  const color = isOnCamera ? theme.onPrimary : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch (frontend-standards §10.2).
      style={({ pressed }) => [styles.button, { backgroundColor: background, opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={icon} size={sizes.tabIcon} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

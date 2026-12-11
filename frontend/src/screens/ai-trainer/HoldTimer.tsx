// Đồng hồ giữ tư thế isometric trên màn tracking (spec fe-ai-trainer-ux-v3 §2.5):
// hiển thị "Giữ m:ss" trong một `AppText` duy nhất cỡ `numberXL` (không tạo Text một chữ số rời, spec §6 ý 3).
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';

import { formatHoldDuration, formatHoldLabel } from './ai-format';

type Props = {
  holdMs: number;
};

export function HoldTimer({ holdMs }: Props) {
  const theme = useTheme();
  const duration = formatHoldDuration(holdMs);
  return (
    <View style={[styles.strip, { backgroundColor: theme.scrim }]} pointerEvents="none">
      <AppText
        variant="numberXL"
        color={theme.onPrimary}
        align="center"
        accessibilityLabel={`Thời gian giữ ${duration}`}
        accessibilityLiveRegion="polite"
      >
        {formatHoldLabel(holdMs)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    alignSelf: 'center',
    alignItems: 'center',
    borderRadius: radius.card,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
});

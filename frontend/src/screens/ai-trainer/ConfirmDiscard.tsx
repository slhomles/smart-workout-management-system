// Khung xác nhận "Bỏ kết quả" ngay trong màn (spec fe-ai-trainer §2.2 "Bỏ kết quả"; frontend-standards §10.2:
// thao tác phá huỷ phải hỏi). Phủ cả camera lẫn tổng kết; trình đọc màn hình chỉ đọc khung này.
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';

import { SecondaryButton } from './SecondaryButton';

export const CONFIRM_DISCARD_TITLE = 'Bỏ kết quả hiệp này?';

type Props = { onDiscard: () => void; onStay: () => void };

export function ConfirmDiscard({ onDiscard, onStay }: Props) {
  const theme = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.backdrop, { backgroundColor: theme.scrim }]} accessibilityViewIsModal>
      <View style={[styles.card, { backgroundColor: theme.surface }]}>
        <AppText variant="title" align="center" accessibilityRole="header">
          {CONFIRM_DISCARD_TITLE}
        </AppText>
        <View style={styles.actions}>
          <SecondaryButton label="Bỏ kết quả" onPress={onDiscard} isDestructive />
          <GradientButton label="Ở lại" onPress={onStay} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { justifyContent: 'center', padding: spacing.lg },
  card: { borderRadius: radius.hero, padding: spacing.xl, gap: spacing.xl },
  actions: { gap: spacing.md },
});

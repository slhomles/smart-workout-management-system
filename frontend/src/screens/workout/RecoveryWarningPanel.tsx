// Khung cảnh báo nhóm cơ chưa hồi phục khi xếp lịch (spec fe-workout §2.2 "Xếp lịch", §2.4). Chỉ mount khi
// server trả `validation_error` có `details[].code = muscle_not_recovered`.
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';

import { OutlineButton, TextButton } from './WorkoutButtons';

type Props = {
  messages: string[];
  /** Tên nhóm cơ đang sẵn sàng; chưa tải xong, lỗi hoặc rỗng thì không hiện dòng gợi ý. */
  readyNames: string[];
  onConfirm: () => void;
  onDismiss: () => void;
};

export function RecoveryWarningPanel({ messages, readyNames, onConfirm, onDismiss }: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.flame }]}>
      <AppText variant="itemTitle" color={theme.flame} accessibilityRole="header">
        Nhóm cơ chưa hồi phục
      </AppText>
      {messages.map((message) => (
        <AppText key={message}>{message}</AppText>
      ))}
      {readyNames.length > 0 && (
        <AppText variant="meta" color={theme.textMuted}>
          {`Nhóm cơ đang sẵn sàng: ${readyNames.join(', ')}`}
        </AppText>
      )}
      <OutlineButton label="Vẫn xếp lịch" onPress={onConfirm} />
      <TextButton label="Chọn ngày khác" onPress={onDismiss} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
});

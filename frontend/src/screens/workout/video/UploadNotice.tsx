// Mục "Tải video mới" (spec fe-video-analysis §2.2 ý 4, §6 ý 6): chưa có route upload và thư viện chọn file (Q1),
// nên chỉ là thông báo cố định, KHÔNG có nút. Chữ dùng `text` vì `textMuted` trên `surfaceMuted` không đủ tương phản (§10.1).
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';

export function UploadNotice() {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceMuted }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Tải video mới
      </AppText>
      <AppText variant="body" color={theme.text}>
        Chưa tải video lên được từ ứng dụng. Bạn vẫn theo dõi được các lần phân tích đã gửi.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
});

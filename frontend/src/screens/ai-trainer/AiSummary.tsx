// Giai đoạn `summary` (spec fe-ai-trainer §2.2 "Giai đoạn summary"). Bản tối thiểu: phủ kín camera đã tắt và
// hiện số rep. Chỉ số, danh sách lỗi, lưu hiệp, "Tập lại" sẽ thêm ở đây dựa trên `result`.
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { spacing, useTheme } from '@/styles/theme';
import type { PoseSessionResult } from '@/types/ai-trainer';

export function AiSummary({ result }: { result: PoseSessionResult }) {
  const theme = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.box, { backgroundColor: theme.background }]}>
      <AppText variant="title" align="center">
        {`${result.rep_count} rep`}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
});

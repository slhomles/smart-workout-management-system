// Đầu màn phân tích video (spec fe-video-analysis §2.2 ý 1): nút "Quay lại" chỉ có icon, tiêu đề `display`,
// dòng phụ "{exercise_name} • Hiệp {set_no}". Luôn hiện ở mọi trạng thái của màn.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';

type Props = { exerciseName?: string; setNo?: string };

/** Thiếu `exercise_name` thì chỉ "Hiệp {set_no}"; thiếu cả hai thì không có dòng phụ. */
export function headerSubtitle({ exerciseName, setNo }: Props): string | null {
  const setLabel = setNo === undefined ? undefined : `Hiệp ${setNo}`;
  const parts = [exerciseName, setLabel].filter((part): part is string => part !== undefined);
  return parts.length === 0 ? null : parts.join(' • ');
}

function BackIconButton() {
  const theme = useTheme();
  // Không đặt `accessibilityRole`: màn tham số sai có thêm nút chữ "Quay lại" (role button) và phải là nút
  // duy nhất khớp theo role; nút chỉ có icon chỉ bắt buộc `accessibilityLabel` (frontend-standards §10.1).
  return (
    <Pressable
      accessibilityLabel="Quay lại"
      onPress={() => router.back()}
      style={({ pressed }) => [styles.back, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name="arrow-back" size={sizes.tabIcon} color={theme.text} accessible={false} importantForAccessibility="no" />
    </Pressable>
  );
}

export function VideoAnalysisHeader(props: Props) {
  const theme = useTheme();
  const subtitle = headerSubtitle(props);
  return (
    <View style={styles.header}>
      <BackIconButton />
      <AppText variant="display" accessibilityRole="header">
        PHÂN TÍCH VIDEO
      </AppText>
      {subtitle !== null && (
        <AppText variant="meta" color={theme.textMuted}>
          {subtitle}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, paddingTop: spacing.sm },
  back: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
});

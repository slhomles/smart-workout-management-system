import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';

type HeaderAction = { label: string; onPress: () => void };

type Props = { title: string; action?: HeaderAction };

/**
 * Header các màn trong `progress/` (spec fe-progress-gallery §2.1, §2.2 ý 1): nút "Quay lại", tiêu đề `display`,
 * tuỳ chọn link bên phải (vd "Cặp so sánh đã lưu"). `AccountHeader` không có chỗ cho link nên dựng riêng.
 */
export function GalleryHeader({ title, action }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Quay lại" style={styles.back}>
        <Ionicons name="chevron-back" size={sizes.tabIcon} color={theme.text} />
      </Pressable>
      <AppText variant="display" accessibilityRole="header" style={styles.title}>
        {title}
      </AppText>
      {action && (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={styles.action}
        >
          <AppText variant="meta" color={theme.link} align="right">
            {action.label}
          </AppText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.lg },
  back: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
  // Link co lại và xuống dòng khi tiêu đề dài, vẫn giữ vùng chạm tối thiểu.
  action: { flexShrink: 1, minHeight: sizes.touch, justifyContent: 'center', paddingHorizontal: spacing.sm },
});

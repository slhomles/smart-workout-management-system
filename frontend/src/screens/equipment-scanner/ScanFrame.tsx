import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

// Viền nét đứt 2 px theo spec fe-equipment-scanner §4 "Giao diện" (cùng độ dày viền chip đang chọn, frontend-standards §8.2).
const DASHED_BORDER_WIDTH = 2;

/**
 * Khung quét (spec fe-equipment-scanner §2.2 "Màn quét" ý 2; §4 "Giao diện"): tỉ lệ 4:3 cố định để bố cục
 * không nhảy khi ảnh về. Chưa có ảnh thì hiện hướng dẫn; có ảnh thì phủ ảnh xem trước bằng `expo-image`.
 */
export function ScanFrame({ uri }: { uri: string | null }) {
  const theme = useTheme();
  if (uri !== null) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel="Ảnh thiết bị đã chụp"
        style={[styles.frame, { backgroundColor: theme.surfaceMuted }]}
      >
        <Image source={{ uri }} contentFit="cover" style={styles.image} />
      </View>
    );
  }
  return (
    <View style={[styles.frame, styles.empty, { backgroundColor: theme.surfaceMuted, borderColor: theme.primary }]}>
      <Ionicons name="scan-outline" size={sizes.touch} color={theme.primary} accessible={false} importantForAccessibility="no" />
      <AppText variant="body" align="center">
        Hướng camera vào toàn bộ máy tập, đủ sáng và không bị che
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.hero, overflow: 'hidden' },
  empty: {
    borderWidth: DASHED_BORDER_WIDTH,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  image: { width: '100%', height: '100%' },
});

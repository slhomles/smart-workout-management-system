// Thẻ lối vào Nhật ký ảnh (spec fe-progress-gallery §2.1, §2.2 "ProgressGalleryEntry"; §4 "Giao diện"; ảnh mẫu 11, 04).
// Không phải route; module KHÔNG gắn thẻ này vào `ReportScreen` (spec §6 ý 9, Q1).
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import { hasGalleryPermission } from './gallery-utils';
import { RoundArrow } from './RoundArrow';

const ENTRY_LABEL = 'Nhật ký ảnh';

const openGallery = () => router.push('/progress');

/**
 * `me` đang tải, lỗi hoặc thiếu PERM đều trả `null` (spec §2.2 "Quyền"): quyền chỉ đọc từ `me.permissions`
 * (doc 04 §7 ý 7); thẻ phụ trên màn khác nên không hiện trạng thái tải/lỗi riêng.
 */
export function ProgressGalleryEntry() {
  const theme = useTheme();
  const { data: me } = useMe();
  if (!hasGalleryPermission(me)) return null;
  return (
    <Pressable
      onPress={openGallery}
      accessibilityRole="button"
      accessibilityLabel={ENTRY_LABEL}
      style={[styles.card, { backgroundColor: theme.surface }]}
    >
      <View style={[styles.icon, { backgroundColor: theme.primarySoft }]}>
        <Ionicons name="images-outline" size={sizes.tabIcon} color={theme.primary} />
      </View>
      <View style={styles.body}>
        <AppText variant="itemTitle">{ENTRY_LABEL}</AppText>
        <AppText variant="meta" color={theme.textMuted}>
          Ảnh vóc dáng và so sánh Before/After
        </AppText>
      </View>
      <RoundArrow />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.touch,
    padding: spacing.lg,
    borderRadius: radius.card,
  },
  icon: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radius.icon,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing.xs },
});

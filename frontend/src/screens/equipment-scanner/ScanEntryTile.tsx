// Ô lối vào "Quét thiết bị" ở đầu tab Khám phá (spec fe-equipment-scanner §2.2 "Ô lối vào", §4 "Giao diện";
// frontend-standards §8.3). Tự đọc `useMe` (cache chung `['auth','me']`) để không đổi chữ ký của `ExerciseFilters`.
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

export function ScanEntryTile() {
  const theme = useTheme();
  // Chỉ đọc cache `['auth','me']` mà `MeStates` của tab đã tải. `enabled: false` để ô không gọi lại
  // `/auth/me` khi mount (observer `useMe` mới sẽ refetch khi dữ liệu đã cũ, làm FEWIKI-04 (b) đếm sai).
  const { data: me } = useQuery<Me>({ queryKey: ME_QUERY_KEY, enabled: false });
  // Thiếu `ai:use` hoặc chưa có `me` thì ẩn hẳn ô (spec §2.2 "Quyền"; doc 04 §7 ý 7).
  if (!hasPermission(me, 'ai:use')) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Quét thiết bị"
      onPress={() => router.push('/equipment-scanner')}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch (frontend-standards §10.2).
      style={({ pressed }) => [styles.wrap, { opacity: pressed ? 0.85 : 1 }]}
    >
      <LinearGradient colors={theme.heroGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={styles.texts}>
          <AppText variant="itemTitle" color={theme.onPrimary}>
            Quét thiết bị
          </AppText>
          <AppText variant="meta" color={theme.onPrimary}>
            Chụp máy tập để biết cách dùng và bài tập phù hợp
          </AppText>
        </View>
        <View style={[styles.iconCircle, { backgroundColor: theme.glass }]} accessible={false} importantForAccessibility="no">
          <Ionicons name="scan-outline" size={sizes.tabIcon} color={theme.onPrimary} />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.card, overflow: 'hidden' },
  card: {
    minHeight: sizes.touch,
    borderRadius: radius.card,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  texts: { flex: 1, gap: spacing.xs },
  iconCircle: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

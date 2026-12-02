// Thẻ lối tắt "AI Chỉnh tư thế" trên trang chủ Tập luyện và tab Khám phá (spec fe-ai-trainer-hub §2.4).
// Đọc `me` từ prop hoặc cache chung `['auth','me']` (`enabled: false`) để không tạo thêm request `/auth/me`.
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { AI_USE_PERMISSION } from '@/screens/ai-trainer/trainer-access';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

const EXERCISE_READ_PERMISSION = 'exercise:read';

export function AiTrainerEntryCard({ me }: { me?: Me }) {
  const theme = useTheme();
  // Luôn gọi hook vô điều kiện; `enabled: false` chỉ đọc cache `['auth','me']` mà `MeStates` đã tải.
  const { data: cachedMe } = useQuery<Me>({ queryKey: ME_QUERY_KEY, enabled: false });
  const user = me ?? cachedMe;

  // Chỉ hiện khi đủ đồng thời `ai:use` và `exercise:read`, không suy từ tên role (doc 04 §7 ý 7; spec §2.4).
  if (!hasPermission(user, AI_USE_PERMISSION) || !hasPermission(user, EXERCISE_READ_PERMISSION)) {
    return null;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="AI Chỉnh tư thế"
      onPress={() => router.push('/ai-trainer')}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch (frontend-standards §10.2).
      style={({ pressed }) => [styles.wrap, { opacity: pressed ? 0.85 : 1 }]}
    >
      <LinearGradient colors={theme.heroGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={styles.texts}>
          <AppText variant="itemTitle" color={theme.onPrimary}>
            AI Chỉnh tư thế
          </AppText>
          <AppText variant="meta" color={theme.onPrimary}>
            Chọn bài tập để camera AI đếm rep và chỉnh form
          </AppText>
        </View>
        <View style={[styles.iconCircle, { backgroundColor: theme.glass }]} accessible={false} importantForAccessibility="no">
          <Ionicons name="body-outline" size={sizes.tabIcon} color={theme.onPrimary} />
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

/**
 * Thẻ phím tắt "Phân tích video đã quay" trên Trang chủ (ngay cạnh thẻ AI Chỉnh tư thế).
 * Chỉ hiển thị khi user có đồng thời `ai:use` và `exercise:read` theo `me.permissions`.
 */
import { Ionicons } from '@expo/vector-icons';
import { skipToken, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { AI_USE_PERMISSION } from '@/screens/ai-trainer/trainer-access';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

const EXERCISE_READ_PERMISSION = 'exercise:read';
const CARD_TITLE = 'Phân tích video đã quay';
const CARD_DESCRIPTION = 'Tải video tập trên máy lên để AI YOLOv8-Pose chấm form & đếm rep';

export function VideoAnalysisEntryCard({ me }: { me?: Me } = {}) {
  const theme = useTheme();
  const { data: cachedMe } = useQuery<Me>({ queryKey: ME_QUERY_KEY, queryFn: skipToken, enabled: false });
  const user = me ?? cachedMe;

  if (!hasPermission(user, AI_USE_PERMISSION) || !hasPermission(user, EXERCISE_READ_PERMISSION)) {
    return null;
  }

  return (
    <Pressable
      testID="video-analysis-entry-card"
      accessibilityRole="button"
      accessibilityLabel={CARD_TITLE}
      onPress={() => router.push('/video-analysis')}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.primary,
          opacity: pressed ? opacity.pressed : 1,
        },
      ]}
    >
      <View style={styles.texts}>
        <AppText variant="itemTitle">{CARD_TITLE}</AppText>
        <AppText variant="meta" color={theme.textMuted}>
          {CARD_DESCRIPTION}
        </AppText>
      </View>
      <View
        style={[styles.iconCircle, { backgroundColor: theme.surfaceMuted }]}
        accessible={false}
        importantForAccessibility="no"
      >
        <Ionicons name="videocam-outline" size={sizes.tabIcon} color={theme.primary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: sizes.touch,
    borderRadius: radius.card,
    borderWidth: 1.5,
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

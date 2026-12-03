// Thẻ lối tắt "AI Chỉnh tư thế" trên trang chủ Tập luyện và tab Khám phá (spec fe-ai-trainer-hub §2.4;
// fe-explore-pro-list §2.1). Đọc `me` từ prop hoặc cache chung `['auth','me']` (`enabled: false`) để không
// tạo thêm request `/auth/me`.
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { AI_USE_PERMISSION } from '@/screens/ai-trainer/trainer-access';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { opacity, type Palette, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

const EXERCISE_READ_PERMISSION = 'exercise:read';
const COMPACT_ICON_SIZE = 18;
const CARD_TITLE = 'AI Chỉnh tư thế';
const CARD_DESCRIPTION = 'Chọn bài tập để camera AI đếm rep và chỉnh form';

function CompactAiContent({ theme }: { theme: Palette }) {
  return (
    <>
      <View style={styles.compactHeader}>
        <View style={[styles.compactIcon, { backgroundColor: theme.glass }]} accessible={false} importantForAccessibility="no">
          <Ionicons name="body-outline" size={COMPACT_ICON_SIZE} color={theme.onPrimary} />
        </View>
        <AppText variant="itemTitle" color={theme.onPrimary} numberOfLines={1} style={styles.compactTitle}>
          {CARD_TITLE}
        </AppText>
      </View>
      <AppText variant="meta" color={theme.onPrimary} numberOfLines={2}>
        {CARD_DESCRIPTION}
      </AppText>
    </>
  );
}

function FullAiContent({ theme }: { theme: Palette }) {
  return (
    <>
      <View style={styles.texts}>
        <AppText variant="itemTitle" color={theme.onPrimary}>
          {CARD_TITLE}
        </AppText>
        <AppText variant="meta" color={theme.onPrimary}>
          {CARD_DESCRIPTION}
        </AppText>
      </View>
      <View style={[styles.iconCircle, { backgroundColor: theme.glass }]} accessible={false} importantForAccessibility="no">
        <Ionicons name="body-outline" size={sizes.tabIcon} color={theme.onPrimary} />
      </View>
    </>
  );
}

export function AiTrainerEntryCard({ me, compact = false }: { me?: Me; compact?: boolean } = {}) {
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
      accessibilityLabel={CARD_TITLE}
      onPress={() => router.push('/ai-trainer')}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch (frontend-standards §10.2).
      style={({ pressed }) => [styles.wrap, compact && styles.wrapCompact, { opacity: pressed ? opacity.pressed : 1 }]}
    >
      <LinearGradient
        colors={theme.heroGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={compact ? styles.cardCompact : styles.card}
      >
        {compact ? <CompactAiContent theme={theme} /> : <FullAiContent theme={theme} />}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.card, overflow: 'hidden' },
  wrapCompact: { flex: 1, minWidth: 0 },
  card: {
    minHeight: sizes.touch,
    borderRadius: radius.card,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardCompact: {
    flex: 1,
    minHeight: sizes.touch,
    borderRadius: radius.card,
    padding: spacing.md,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  compactHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, width: '100%' },
  compactIcon: { padding: spacing.xs, borderRadius: radius.icon, alignItems: 'center', justifyContent: 'center' },
  compactTitle: { flex: 1 },
  texts: { flex: 1, gap: spacing.xs },
  iconCircle: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

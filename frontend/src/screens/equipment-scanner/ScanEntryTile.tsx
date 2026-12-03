// Ô lối vào "Quét thiết bị" ở đầu tab Khám phá (spec fe-equipment-scanner §2.2 "Ô lối vào", §4 "Giao diện";
// fe-explore-pro-list §2.1; frontend-standards §8.3). Tự đọc `useMe` (cache chung `['auth','me']`) để không
// phát sinh thêm request `/auth/me`.
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { opacity, type Palette, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

const COMPACT_ICON_SIZE = 18;
const TILE_TITLE = 'Quét thiết bị';
const TILE_DESCRIPTION = 'Chụp máy tập để biết cách dùng và bài tập phù hợp';

function CompactScanContent({ theme }: { theme: Palette }) {
  return (
    <>
      <View style={styles.compactHeader}>
        <View style={[styles.compactIcon, { backgroundColor: theme.glass }]} accessible={false} importantForAccessibility="no">
          <Ionicons name="scan-outline" size={COMPACT_ICON_SIZE} color={theme.onPrimary} />
        </View>
        <AppText variant="itemTitle" color={theme.onPrimary} numberOfLines={1} style={styles.compactTitle}>
          {TILE_TITLE}
        </AppText>
      </View>
      <AppText variant="meta" color={theme.onPrimary} numberOfLines={2}>
        {TILE_DESCRIPTION}
      </AppText>
    </>
  );
}

function FullScanContent({ theme }: { theme: Palette }) {
  return (
    <>
      <View style={styles.texts}>
        <AppText variant="itemTitle" color={theme.onPrimary}>
          {TILE_TITLE}
        </AppText>
        <AppText variant="meta" color={theme.onPrimary}>
          {TILE_DESCRIPTION}
        </AppText>
      </View>
      <View style={[styles.iconCircle, { backgroundColor: theme.glass }]} accessible={false} importantForAccessibility="no">
        <Ionicons name="scan-outline" size={sizes.tabIcon} color={theme.onPrimary} />
      </View>
    </>
  );
}

export function ScanEntryTile({ compact = false }: { compact?: boolean } = {}) {
  const theme = useTheme();
  // Chỉ đọc cache `['auth','me']` mà `MeStates` của tab đã tải. `enabled: false` để ô không gọi lại
  // `/auth/me` khi mount (observer `useMe` mới sẽ refetch khi dữ liệu đã cũ, làm FEWIKI-04 (b) đếm sai).
  const { data: me } = useQuery<Me>({ queryKey: ME_QUERY_KEY, enabled: false });
  // Thiếu `ai:use` hoặc chưa có `me` thì ẩn hẳn ô (spec §2.2 "Quyền"; doc 04 §7 ý 7).
  if (!hasPermission(me, 'ai:use')) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={TILE_TITLE}
      onPress={() => router.push('/equipment-scanner')}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch (frontend-standards §10.2).
      style={({ pressed }) => [styles.wrap, compact && styles.wrapCompact, { opacity: pressed ? opacity.pressed : 1 }]}
    >
      <LinearGradient
        colors={theme.heroGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={compact ? styles.cardCompact : styles.card}
      >
        {compact ? <CompactScanContent theme={theme} /> : <FullScanContent theme={theme} />}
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

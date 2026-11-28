// Mục "Bài tập thay thế" của màn chi tiết (spec fe-exercise-wiki §2.2 "Màn chi tiết" ý 7, §2.4; §6 ý 9;
// ảnh mẫu 04). Đánh dấu thiết bị đang bận rồi xem gợi ý; mục tự có trạng thái tải/lỗi/rỗng, lỗi ở đây
// không làm ẩn phần còn lại của màn.
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, ListItem, LoadingState } from '@/components/common';
import { useAlternatives, type AlternativesQuery } from '@/hooks/exercise-wiki/useAlternatives';
import { getErrorMessage } from '@/services/api/errors';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseAlternative, ExerciseEquipment } from '@/types/exercise-wiki';

import { BusyEquipmentChips } from './BusyEquipmentChips';
import { DetailSection } from './DetailSections';
import { overlapLabel } from './wiki-utils';

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.textButton}>
      <AppText color={theme.link}>{label}</AppText>
    </Pressable>
  );
}

function AlternativeItem({ item }: { item: ExerciseAlternative }) {
  return (
    <ListItem
      title={item.name}
      meta={overlapLabel(item.muscle_overlap)}
      difficultyRank={item.difficulty_rank}
      badge={item.is_curated ? 'Gợi ý' : undefined}
      onPress={() => router.push('/exercises/' + item.slug)}
    />
  );
}

function LoadMore({ query }: { query: AlternativesQuery }) {
  const theme = useTheme();
  if (query.isFetchingNextPage) return <ActivityIndicator color={theme.primary} style={styles.more} />;
  if (!query.hasNextPage) return null;
  return <TextButton label="Xem thêm bài thay thế" onPress={() => void query.fetchNextPage({ cancelRefetch: false })} />;
}

function AlternativesList({ query }: { query: AlternativesQuery }) {
  const theme = useTheme();
  if (query.data === undefined) {
    if (!query.isError || query.isFetching) return <LoadingState />;
    return (
      <View style={styles.error}>
        <AppText color={theme.textMuted}>{getErrorMessage(query.error)}</AppText>
        <TextButton label="Tải lại bài thay thế" onPress={() => void query.refetch()} />
      </View>
    );
  }
  // Giữ nguyên thứ tự server trả (spec §6 ý 10).
  const items = query.data.pages.flatMap((page) => page.data);
  if (items.length === 0) return <AppText color={theme.textMuted}>Chưa có bài thay thế phù hợp</AppText>;
  return (
    <View>
      {items.map((item) => (
        <AlternativeItem key={item.id} item={item} />
      ))}
      <LoadMore query={query} />
    </View>
  );
}

type Props = { slug: string; equipment: ExerciseEquipment[] };

export function AlternativesSection({ slug, equipment }: Props) {
  const [busyIds, setBusyIds] = useState<number[]>([]);
  const query = useAlternatives(slug, busyIds);
  const toggleBusy = (equipmentId: number) =>
    setBusyIds((ids) => (ids.includes(equipmentId) ? ids.filter((id) => id !== equipmentId) : [...ids, equipmentId]));
  return (
    <DetailSection title="Bài tập thay thế">
      <BusyEquipmentChips equipment={equipment} busyIds={busyIds} onToggle={toggleBusy} />
      <AlternativesList query={query} />
    </DetailSection>
  );
}

const styles = StyleSheet.create({
  textButton: { minHeight: sizes.touch, justifyContent: 'center', alignSelf: 'flex-start' },
  error: { gap: spacing.xs },
  more: { paddingVertical: spacing.lg },
});

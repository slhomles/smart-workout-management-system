// Khung bài thay thế ngay dưới một bài của chi tiết giáo án (spec fe-workout §2.2 "Chi tiết giáo án", §2.4).
// Có trạng thái tải, lỗi kèm "Thử lại", rỗng và nút "Đóng".
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, LoadingState } from '@/components/common';
import type { AlternativesQuery } from '@/hooks/workout/useAlternatives';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseAlternative } from '@/types/workout';

import { TextButton } from './WorkoutButtons';

type PickHandler = (alternative: ExerciseAlternative) => void;

function AlternativeOption({ item, onPick }: { item: ExerciseAlternative; onPick: PickHandler }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name}
      onPress={() => onPick(item)}
      style={[styles.option, { borderBottomColor: theme.divider }]}
    >
      <AppText variant="itemTitle" style={styles.flex}>
        {item.name}
      </AppText>
      <Ionicons name="swap-horizontal" size={sizes.tabIcon} color={theme.primary} />
    </Pressable>
  );
}

function AlternativesBody({ query, onPick }: { query: AlternativesQuery; onPick: PickHandler }) {
  const theme = useTheme();
  if (query.data === undefined) {
    if (!query.isError || query.isFetching) return <LoadingState />;
    return (
      <View>
        <AppText color={theme.flame}>{screenErrorMessage(query.error)}</AppText>
        <TextButton label="Thử lại" onPress={() => void query.refetch()} />
      </View>
    );
  }
  if (query.data.data.length === 0) return <AppText color={theme.textMuted}>Không có bài thay thế</AppText>;
  // Giữ nguyên thứ tự server trả (đã xếp theo mức phù hợp).
  return (
    <View>
      {query.data.data.map((item) => (
        <AlternativeOption key={item.id} item={item} onPick={onPick} />
      ))}
    </View>
  );
}

type Props = { query: AlternativesQuery; onPick: PickHandler; onClose: () => void };

export function AlternativesPanel({ query, onPick, onClose }: Props) {
  const theme = useTheme();
  return (
    <View testID="alternatives-panel" style={[styles.panel, { backgroundColor: theme.surfaceMuted }]}>
      <AlternativesBody query={query} onPick={onPick} />
      <TextButton label="Đóng" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.touch,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
});

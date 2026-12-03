// Tab Khám phá: tìm kiếm và lọc thư viện bài tập (spec fe-exercise-wiki §2.1, §2.2; fe-explore-pro-list §2.1;
// ảnh mẫu 01-fitai-exercises.jpg). Quyền chỉ theo `me.permissions` (doc 04 §7 ý 7). Một `FlatList` cuộn vô hạn,
// bộ lọc, mục gần đây và tiêu đề phụ nằm trong `ListHeaderComponent` để không lồng `FlatList` trong `ScrollView`.
import { Ionicons } from '@expo/vector-icons';
import { FlatList, StyleSheet, View } from 'react-native';

import { AppText, EmptyState, Screen, ScreenHeader } from '@/components/common';
import { useExerciseSearch } from '@/hooks/exercise-wiki/useExerciseSearch';
import { MeStates } from '@/screens/profile/MeStates';
import { spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

import { ExerciseFilters, type FilterAccess } from './ExerciseFilters';
import { ExerciseListFooter, ExerciseListStatus } from './ExerciseListStatus';
import { ExerciseResultItem } from './ExerciseResultItem';
import { RecentExercisesSection } from './RecentExercisesSection';
import { type ExploreFiltersState, useExploreFilters } from './useExploreFilters';
import { hasPermission } from './wiki-utils';

function ExploreListHeader({ explore, access }: { explore: ExploreFiltersState; access: FilterAccess }) {
  const theme = useTheme();
  return (
    <View>
      <ExerciseFilters explore={explore} access={access} />
      <RecentExercisesSection hidden={explore.hasActiveFilters} />
      <View style={styles.allHeader}>
        <Ionicons
          name="list-outline"
          size={18}
          color={theme.text}
          accessible={false}
          importantForAccessibility="no"
        />
        <AppText variant="title" accessibilityRole="header">
          Tất cả bài tập
        </AppText>
      </View>
    </View>
  );
}

function ExploreContent({ access }: { access: FilterAccess }) {
  const explore = useExploreFilters();
  const query = useExerciseSearch(explore.params);
  // Giữ nguyên thứ tự server trả (đã sắp theo độ khó); client KHÔNG sắp lại (spec §6 ý 10).
  const exercises = (query.data?.pages ?? []).flatMap((page) => page.data);
  const loadMore = () => {
    // `onEndReached` có thể gọi lặp: chỉ tải khi còn trang và không đang tải, `cancelRefetch: false` để
    // lần gọi chen giữa không gửi trùng request.
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage({ cancelRefetch: false });
  };
  return (
    <FlatList
      testID="exercise-list"
      data={exercises}
      keyExtractor={(exercise) => String(exercise.id)}
      renderItem={({ item }) => <ExerciseResultItem exercise={item} />}
      ListHeaderComponent={<ExploreListHeader explore={explore} access={access} />}
      ListEmptyComponent={<ExerciseListStatus query={query} />}
      ListFooterComponent={<ExerciseListFooter query={query} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
    />
  );
}

/** Thiếu `exercise:read` thì không gọi `/exercises`, `/muscle-groups`, `/equipment`, `/media` (spec §2.2 "Quyền"). */
function ExploreGate({ me }: { me: Me }) {
  if (!hasPermission(me, 'exercise:read')) {
    return <EmptyState title="Bạn không có quyền xem thư viện bài tập" icon="lock-closed-outline" />;
  }
  const access: FilterAccess = {
    canReadMuscleGroups: hasPermission(me, 'muscle_group:read'),
    canReadEquipment: hasPermission(me, 'equipment:read'),
  };
  return <ExploreContent access={access} />;
}

export default function ExploreScreen() {
  return (
    <Screen scroll={false} header={<ScreenHeader title="Khám phá" />}>
      <MeStates>{(me) => <ExploreGate me={me} />}</MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.section },
  allHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
});

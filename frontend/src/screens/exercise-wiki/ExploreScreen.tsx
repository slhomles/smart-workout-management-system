// Tab Khám phá: tìm kiếm và lọc thư viện bài tập (spec fe-exercise-wiki §2.1, §2.2; frontend-standards §8.3;
// ảnh mẫu 06, 02). Quyền chỉ theo `me.permissions` (doc 04 §7 ý 7). Một `FlatList` cuộn vô hạn, bộ lọc nằm
// trong `ListHeaderComponent` để không lồng `FlatList` trong `ScrollView`.
import { FlatList, StyleSheet } from 'react-native';

import { EmptyState, Screen, ScreenHeader } from '@/components/common';
import { useExerciseSearch } from '@/hooks/exercise-wiki/useExerciseSearch';
import { MeStates } from '@/screens/profile/MeStates';
import { spacing } from '@/styles/theme';
import type { Me } from '@/types/auth';

import { ExerciseFilters, type FilterAccess } from './ExerciseFilters';
import { ExerciseListFooter, ExerciseListStatus } from './ExerciseListStatus';
import { ExerciseResultItem } from './ExerciseResultItem';
import { useExploreFilters } from './useExploreFilters';
import { hasPermission } from './wiki-utils';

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
      ListHeaderComponent={<ExerciseFilters explore={explore} access={access} />}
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

const styles = StyleSheet.create({ list: { paddingBottom: spacing.section } });

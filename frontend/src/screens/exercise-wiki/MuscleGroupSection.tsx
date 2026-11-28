// Mục "Nhóm cơ" của tab Khám phá (spec fe-exercise-wiki §2.2 ý 3, §6 ý 6): chỉ các nút gốc, theo đúng thứ tự
// server trả; chọn nhiều; chip "Chỉ nhóm cơ chính" chỉ hiện khi đã chọn ít nhất một nhóm cơ.
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip, SectionHeader } from '@/components/common';
import type { MuscleGroupsQuery } from '@/hooks/exercise-wiki/useMuscleGroups';
import { spacing } from '@/styles/theme';

import { FilterQueryState, type FilterStateLabels } from './FilterQueryState';
import { MuscleCircle } from './MuscleCircle';
import type { ExploreFiltersState } from './useExploreFilters';

const LABELS: FilterStateLabels = {
  loading: 'Đang tải nhóm cơ...',
  error: 'Không tải được nhóm cơ',
  retry: 'Tải lại nhóm cơ',
};

type Props = { query: MuscleGroupsQuery; explore: ExploreFiltersState };

export function MuscleGroupSection({ query, explore }: Props) {
  const { muscleGroupIds, isPrimaryOnly } = explore.filters;
  return (
    <View>
      <SectionHeader title="Nhóm cơ" />
      <FilterQueryState query={query} labels={LABELS}>
        {(groups) => (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {groups.data.map((group) => (
              <MuscleCircle
                key={group.id}
                group={group}
                isSelected={muscleGroupIds.includes(group.id)}
                onToggle={explore.toggleMuscleGroup}
              />
            ))}
          </ScrollView>
        )}
      </FilterQueryState>
      {muscleGroupIds.length > 0 && (
        <View style={styles.primaryOnly}>
          <Chip label="Chỉ nhóm cơ chính" selected={isPrimaryOnly} onPress={explore.togglePrimaryOnly} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.lg },
  primaryOnly: { flexDirection: 'row', marginTop: spacing.md },
});

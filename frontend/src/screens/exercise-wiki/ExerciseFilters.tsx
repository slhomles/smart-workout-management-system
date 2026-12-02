// Phần đầu danh sách của tab Khám phá (spec fe-exercise-wiki §2.2 ý 2–6): ô tìm kiếm, nhóm cơ, thiết bị,
// cấp độ tối đa, "Xoá bộ lọc". Nằm trong `ListHeaderComponent` để không lồng `FlatList` trong `ScrollView`.
import { StyleSheet, View } from 'react-native';

import { Chip, SearchBar } from '@/components/common';
import { useEquipmentList } from '@/hooks/exercise-wiki/useEquipmentList';
import { useMuscleGroups } from '@/hooks/exercise-wiki/useMuscleGroups';
import { AiTrainerEntryCard } from '@/screens/ai-trainer/AiTrainerEntryCard';
import { ScanEntryTile } from '@/screens/equipment-scanner/ScanEntryTile';
import { spacing } from '@/styles/theme';

import { EquipmentSection } from './EquipmentSection';
import { LevelSection } from './LevelSection';
import { MuscleGroupSection } from './MuscleGroupSection';
import type { ExploreFiltersState } from './useExploreFilters';

/** Quyền đọc bộ lọc theo `me.permissions` (spec §2.2 "Quyền"): thiếu thì ẩn mục và không gọi API. */
export type FilterAccess = { canReadMuscleGroups: boolean; canReadEquipment: boolean };

type Props = { explore: ExploreFiltersState; access: FilterAccess };

export function ExerciseFilters({ explore, access }: Props) {
  const muscleGroups = useMuscleGroups(access.canReadMuscleGroups);
  const equipment = useEquipmentList(access.canReadEquipment);
  const { filters } = explore;
  return (
    <View style={styles.header}>
      <ScanEntryTile />
      <AiTrainerEntryCard />
      <SearchBar
        value={filters.q}
        onChangeText={explore.setQuery}
        placeholder="Tìm bài tập, nhóm cơ, thiết bị..."
        onCancel={filters.q !== '' ? () => explore.setQuery('') : undefined}
      />
      {access.canReadMuscleGroups && <MuscleGroupSection query={muscleGroups} explore={explore} />}
      {access.canReadEquipment && <EquipmentSection query={equipment} explore={explore} />}
      <LevelSection selectedRank={filters.maxDifficultyRank} onToggle={explore.toggleMaxDifficulty} />
      {explore.hasActiveFilters && (
        <View style={styles.clear}>
          <Chip label="Xoá bộ lọc" onPress={explore.reset} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.section, paddingBottom: spacing.lg },
  clear: { flexDirection: 'row' },
});

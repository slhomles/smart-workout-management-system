// Phần đầu danh sách của tab Khám phá (spec fe-exercise-wiki §2.2 ý 2–6; fe-explore-pro-list §2.1):
// hàng lối tắt gọn, ô tìm kiếm, nhóm cơ, thiết bị, cấp độ tối đa, "Xoá bộ lọc".
// Nằm trong `ListHeaderComponent` để không lồng `FlatList` trong `ScrollView`.
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { Chip, SearchBar } from '@/components/common';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import { useEquipmentList } from '@/hooks/exercise-wiki/useEquipmentList';
import { useMuscleGroups } from '@/hooks/exercise-wiki/useMuscleGroups';
import { AiTrainerEntryCard } from '@/screens/ai-trainer/AiTrainerEntryCard';
import { ScanEntryTile } from '@/screens/equipment-scanner/ScanEntryTile';
import { spacing } from '@/styles/theme';
import type { Me } from '@/types/auth';

import { EquipmentSection } from './EquipmentSection';
import { LevelSection } from './LevelSection';
import { MuscleGroupSection } from './MuscleGroupSection';
import type { ExploreFiltersState } from './useExploreFilters';
import { hasPermission } from './wiki-utils';

/** Quyền đọc bộ lọc theo `me.permissions` (spec §2.2 "Quyền"): thiếu thì ẩn mục và không gọi API. */
export type FilterAccess = { canReadMuscleGroups: boolean; canReadEquipment: boolean };

type Props = { explore: ExploreFiltersState; access: FilterAccess };

export function ExerciseFilters({ explore, access }: Props) {
  // Chỉ đọc cache `['auth','me']` mà `MeStates` đã tải (`enabled: false`), không tạo thêm request `/auth/me`.
  const { data: me } = useQuery<Me>({ queryKey: ME_QUERY_KEY, enabled: false });
  const muscleGroups = useMuscleGroups(access.canReadMuscleGroups);
  const equipment = useEquipmentList(access.canReadEquipment);
  const { filters } = explore;
  const canShowShortcuts = hasPermission(me, 'ai:use');

  return (
    <View style={styles.header}>
      {canShowShortcuts && (
        <View testID="explore-shortcuts-row" style={styles.shortcutsRow}>
          <ScanEntryTile compact />
          <AiTrainerEntryCard compact />
        </View>
      )}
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
  header: { gap: spacing.lg, paddingBottom: spacing.md },
  shortcutsRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'stretch' },
  clear: { flexDirection: 'row' },
});

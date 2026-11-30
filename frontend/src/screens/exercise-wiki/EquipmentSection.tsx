// Mục "Thiết bị" của tab Khám phá (spec fe-exercise-wiki §2.2 ý 4; ảnh mẫu 06): mỗi thiết bị một `FilterTile`,
// theo đúng thứ tự server trả; chọn nhiều, nghĩa là "thiết bị sẵn có".
// Danh sách từ API nên dùng `FlatList` ngang, item `React.memo` (frontend-standards §10.6).
import { memo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { SectionHeader } from '@/components/common';
import type { EquipmentListQuery } from '@/hooks/exercise-wiki/useEquipmentList';
import { spacing } from '@/styles/theme';
import type { Equipment } from '@/types/exercise-wiki';

import { EquipmentTile } from './EquipmentTile';
import { FilterQueryState, type FilterStateLabels } from './FilterQueryState';
import type { ExploreFiltersState } from './useExploreFilters';

const LABELS: FilterStateLabels = {
  loading: 'Đang tải thiết bị...',
  error: 'Không tải được thiết bị',
  retry: 'Tải lại thiết bị',
};

type Props = { query: EquipmentListQuery; explore: ExploreFiltersState };
type ItemProps = { item: Equipment; isSelected: boolean; onToggle: (id: number) => void };

const EquipmentItem = memo(function EquipmentItem({ item, isSelected, onToggle }: ItemProps) {
  return <EquipmentTile label={item.name} isSelected={isSelected} onPress={() => onToggle(item.id)} />;
});

export function EquipmentSection({ query, explore }: Props) {
  const { equipmentIds } = explore.filters;
  return (
    <View>
      <SectionHeader title="Thiết bị" />
      <FilterQueryState query={query} labels={LABELS}>
        {(equipment) => (
          <FlatList
            testID="equipment-list"
            horizontal
            data={equipment.data}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => (
              <EquipmentItem item={item} isSelected={equipmentIds.includes(item.id)} onToggle={explore.toggleEquipment} />
            )}
            extraData={equipmentIds}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          />
        )}
      </FilterQueryState>
    </View>
  );
}

const styles = StyleSheet.create({ row: { gap: spacing.md } });

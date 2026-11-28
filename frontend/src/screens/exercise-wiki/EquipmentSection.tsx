// Mục "Thiết bị" của tab Khám phá (spec fe-exercise-wiki §2.2 ý 4; ảnh mẫu 06): mỗi thiết bị một `FilterTile`,
// theo đúng thứ tự server trả; chọn nhiều, nghĩa là "thiết bị sẵn có".
import { ScrollView, StyleSheet, View } from 'react-native';

import { SectionHeader } from '@/components/common';
import type { EquipmentListQuery } from '@/hooks/exercise-wiki/useEquipmentList';
import { spacing } from '@/styles/theme';

import { EquipmentTile } from './EquipmentTile';
import { FilterQueryState, type FilterStateLabels } from './FilterQueryState';
import type { ExploreFiltersState } from './useExploreFilters';

const LABELS: FilterStateLabels = {
  loading: 'Đang tải thiết bị...',
  error: 'Không tải được thiết bị',
  retry: 'Tải lại thiết bị',
};

type Props = { query: EquipmentListQuery; explore: ExploreFiltersState };

export function EquipmentSection({ query, explore }: Props) {
  const { equipmentIds } = explore.filters;
  return (
    <View>
      <SectionHeader title="Thiết bị" />
      <FilterQueryState query={query} labels={LABELS}>
        {(equipment) => (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {equipment.data.map((item) => (
              <EquipmentTile
                key={item.id}
                label={item.name}
                isSelected={equipmentIds.includes(item.id)}
                onPress={() => explore.toggleEquipment(item.id)}
              />
            ))}
          </ScrollView>
        )}
      </FilterQueryState>
    </View>
  );
}

const styles = StyleSheet.create({ row: { gap: spacing.md } });

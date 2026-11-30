import { memo } from 'react';
import { FlatList, StyleSheet } from 'react-native';

import { Chip } from '@/components/common';
import { spacing } from '@/styles/theme';
import type { PlanDay } from '@/types/workout';

type Props = { days: PlanDay[]; selectedId: string | null; onSelect: (dayId: string) => void };
type DayChipProps = { day: PlanDay; isSelected: boolean; onSelect: (dayId: string) => void };

const DayChip = memo(function DayChip({ day, isSelected, onSelect }: DayChipProps) {
  return <Chip label={`Buổi ${day.day_no}`} selected={isSelected} onPress={() => onSelect(day.id)} />;
});

/**
 * Chip "Buổi {day_no}" cho từng buổi của giáo án (spec fe-workout §2.2 "Chi tiết giáo án", §2.4).
 * Số buổi theo dữ liệu giáo án nên dùng `FlatList` ngang, item `React.memo` (frontend-standards §10.6).
 */
export function PlanDayChips({ days, selectedId, onSelect }: Props) {
  return (
    <FlatList
      testID="plan-day-chips"
      horizontal
      data={days}
      keyExtractor={(day) => day.id}
      renderItem={({ item }) => <DayChip day={item} isSelected={item.id === selectedId} onSelect={onSelect} />}
      extraData={selectedId}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    />
  );
}

const styles = StyleSheet.create({ row: { gap: spacing.sm } });

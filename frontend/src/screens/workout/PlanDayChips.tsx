import { ScrollView, StyleSheet } from 'react-native';

import { Chip } from '@/components/common';
import { spacing } from '@/styles/theme';
import type { PlanDay } from '@/types/workout';

type Props = { days: PlanDay[]; selectedId: string | null; onSelect: (dayId: string) => void };

/** Chip "Buổi {day_no}" cho từng buổi của giáo án (spec fe-workout §2.2 "Chi tiết giáo án", §2.4). */
export function PlanDayChips({ days, selectedId, onSelect }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {days.map((day) => (
        <Chip key={day.id} label={`Buổi ${day.day_no}`} selected={day.id === selectedId} onPress={() => onSelect(day.id)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ row: { gap: spacing.sm } });

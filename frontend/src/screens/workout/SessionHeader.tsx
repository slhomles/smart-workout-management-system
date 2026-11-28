import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Chip } from '@/components/common';
import { spacing, useTheme } from '@/styles/theme';
import type { SessionExercise } from '@/types/workout';

type Props = { name: string | null; exercises: SessionExercise[]; selectedIndex: number; onSelect: (index: number) => void };

/** Đầu màn đang tập: tên buổi, "Bài {i}/{n}", chip từng bài theo `order_no` (spec fe-workout §2.2 "Đang tập"). */
export function SessionHeader({ name, exercises, selectedIndex, onSelect }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      {name !== null && <AppText variant="title">{name}</AppText>}
      <AppText variant="meta" color={theme.textMuted}>
        {`Bài ${selectedIndex + 1}/${exercises.length}`}
      </AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {exercises.map((item, index) => (
          <Chip key={item.id} label={item.exercise.name} selected={index === selectedIndex} onPress={() => onSelect(index)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({ group: { gap: spacing.sm }, chips: { gap: spacing.sm } });

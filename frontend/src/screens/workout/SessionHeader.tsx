import { memo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { AppText, Chip } from '@/components/common';
import { spacing, useTheme } from '@/styles/theme';
import type { SessionExercise } from '@/types/workout';

type Props = { name: string | null; exercises: SessionExercise[]; selectedIndex: number; onSelect: (index: number) => void };
type ExerciseChipProps = { item: SessionExercise; index: number; isSelected: boolean; onSelect: (index: number) => void };

const ExerciseChip = memo(function ExerciseChip({ item, index, isSelected, onSelect }: ExerciseChipProps) {
  return <Chip label={item.exercise.name} selected={isSelected} onPress={() => onSelect(index)} />;
});

/**
 * Đầu màn đang tập: tên buổi, "Bài {i}/{n}", chip từng bài theo `order_no` (spec fe-workout §2.2 "Đang tập").
 * Số bài theo dữ liệu buổi tập nên hàng chip dùng `FlatList` ngang, item `React.memo` (frontend-standards §10.6).
 */
export function SessionHeader({ name, exercises, selectedIndex, onSelect }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      {name !== null && <AppText variant="title">{name}</AppText>}
      <AppText variant="meta" color={theme.textMuted}>
        {`Bài ${selectedIndex + 1}/${exercises.length}`}
      </AppText>
      <FlatList
        testID="session-exercise-chips"
        horizontal
        data={exercises}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <ExerciseChip item={item} index={index} isSelected={index === selectedIndex} onSelect={onSelect} />
        )}
        extraData={selectedIndex}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      />
    </View>
  );
}

const styles = StyleSheet.create({ group: { gap: spacing.sm }, chips: { gap: spacing.sm } });

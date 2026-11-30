// Lối vào "Phân tích video hiệp N" trên hàng đã ghi của bảng hiệp (spec fe-video-analysis §2.2 "Lối vào (bảng hiệp)",
// §6 ý 2). Tách khỏi `SetTable.tsx` để file bảng hiệp của fe-workout giữ dưới ngưỡng kích thước.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { sizes, useTheme } from '@/styles/theme';
import type { ExerciseSet } from '@/types/workout';

type AnalyzeVideoButtonProps = {
  set: ExerciseSet;
  /** Số hàng trong bảng, trùng nhãn "Hiệp {n}" và "Xoá hiệp {n}" của cùng hàng. */
  setNo: number;
  onPress: (set: ExerciseSet) => void;
};

export function AnalyzeVideoButton({ set, setNo, onPress }: AnalyzeVideoButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Phân tích video hiệp ${setNo}`}
      onPress={() => onPress(set)}
      style={({ pressed }) => [styles.icon, { opacity: pressed ? 0.85 : 1 }]}
    >
      <Ionicons name="videocam-outline" size={sizes.tabIcon} color={theme.primary} />
    </Pressable>
  );
}

/** Mở màn phân tích video của một hiệp đã ghi (route `/workout/video/[setId]`, spec §2.2). */
export function openVideoAnalysis(set: ExerciseSet, exerciseName: string): void {
  router.push({
    pathname: '/workout/video/[setId]',
    params: { setId: String(set.id), set_no: String(set.set_no), exercise_name: exerciseName },
  });
}

const styles = StyleSheet.create({
  icon: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});

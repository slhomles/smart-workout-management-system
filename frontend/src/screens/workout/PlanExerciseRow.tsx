// Một bài của buổi trong chi tiết giáo án (spec fe-workout §2.2 "Chi tiết giáo án"; ảnh mẫu 08): số hiệp × rep × kg,
// nút đổi bài `swap-horizontal` và khung bài thay thế ngay dưới bài.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ListItem, MediaThumb } from '@/components/common';
import { useAlternatives } from '@/hooks/workout/useAlternatives';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { ExerciseAlternative, PlanExercise } from '@/types/workout';

import { AlternativesPanel } from './AlternativesPanel';
import { swapNote } from './start-plan-day';
import { formatPlanExerciseMeta } from './workout-format';

export type PlanExerciseRowProps = {
  item: PlanExercise;
  swap: ExerciseAlternative | undefined;
  unit: UnitSystem | null;
  canSwap: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onPick: (alternative: ExerciseAlternative) => void;
};

/** Bài đã đổi: tên bài thay, meta có tiền tố "Thay cho {bài gốc} • ", không badge "AI". */
function rowText(item: PlanExercise, swap: ExerciseAlternative | undefined, unit: UnitSystem | null) {
  const meta = formatPlanExerciseMeta(item, unit);
  if (swap) return { title: swap.name, meta: `${swapNote(item)} • ${meta}`, badge: undefined };
  return { title: item.exercise.name, meta, badge: item.exercise.supports_ai_tracking ? 'AI' : undefined };
}

function SwapButton({ name, onPress }: { name: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Đổi bài ${name}`} style={styles.swap}>
      <Ionicons name="swap-horizontal" size={sizes.tabIcon} color={theme.textMuted} />
    </Pressable>
  );
}

export function PlanExerciseRow({ item, swap, unit, canSwap, isOpen, onToggle, onClose, onPick }: PlanExerciseRowProps) {
  // Chỉ gọi API khi khung đang mở (spec §2.3 "Hook"); thiếu `exercise:read` thì khung không bao giờ mở.
  const alternatives = useAlternatives(item.exercise.id, canSwap && isOpen);
  const text = rowText(item, swap, unit);
  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <View style={styles.flex}>
          {/* Bài trong giáo án chưa có ảnh (spec Q6): khối dự phòng của `MediaThumb`. */}
          <ListItem title={text.title} meta={text.meta} badge={text.badge} thumb={<MediaThumb size={sizes.thumbSmall} />} />
        </View>
        {canSwap && <SwapButton name={item.exercise.name} onPress={onToggle} />}
      </View>
      {canSwap && isOpen && <AlternativesPanel query={alternatives} onPick={onPick} onClose={onClose} />}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  swap: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});

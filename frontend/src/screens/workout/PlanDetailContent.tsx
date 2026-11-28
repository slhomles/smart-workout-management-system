// Trạng thái "có dữ liệu" của chi tiết giáo án (spec fe-workout §2.2 "Chi tiết giáo án", §4 "Giao diện"; ảnh mẫu 08):
// `DetailSheet`, dòng thông số có icon, chip buổi, danh sách bài, "Bắt đầu" ở cuối.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppText, DetailSheet, MediaThumb } from '@/components/common';
import { planMeta } from '@/screens/home/home-logic';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';
import type { ExerciseAlternative, PlanDay, WorkoutPlan } from '@/types/workout';

import { PlanDayChips } from './PlanDayChips';
import { PlanExerciseRow } from './PlanExerciseRow';
import type { ExerciseSwaps } from './start-plan-day';
import { StartPlanActions } from './StartPlanActions';

// Media phía trên của `DetailSheet` phủ hết chiều ngang, cùng tỉ lệ với chi tiết bài tập.
const HERO_ASPECT_RATIO = 4 / 3;
const EXERCISE_READ = 'exercise:read';

function PlanIntro({ plan }: { plan: WorkoutPlan }) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      <AppText variant="title">{plan.name}</AppText>
      <View style={styles.stats}>
        <Ionicons name="calendar-outline" size={sizes.tabIcon} color={theme.textMuted} />
        <AppText variant="meta" color={theme.textMuted}>
          {planMeta(plan)}
        </AppText>
      </View>
      {plan.description !== null && <AppText>{plan.description}</AppText>}
    </View>
  );
}

function PlanDayBody({ planId, day, me }: { planId: string; day: PlanDay; me: Me }) {
  // Đổi bài chỉ cho buổi sắp bắt đầu, không sửa giáo án (spec §6 ý 5); khoá `PlanExercise.id` là duy nhất.
  const [swaps, setSwaps] = useState<ExerciseSwaps>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const canSwap = me.permissions.includes(EXERCISE_READ);
  const pick = (planExerciseId: string, alternative: ExerciseAlternative) => {
    setSwaps((current) => ({ ...current, [planExerciseId]: alternative }));
    setOpenId(null);
  };
  const exercises = [...day.exercises].sort((a, b) => a.order_no - b.order_no);
  return (
    <View style={styles.group}>
      <AppText variant="itemTitle">{day.name}</AppText>
      {exercises.map((item) => (
        <PlanExerciseRow
          key={item.id}
          item={item}
          swap={swaps[item.id]}
          unit={me.unit_system}
          canSwap={canSwap}
          isOpen={openId === item.id}
          onToggle={() => setOpenId((current) => (current === item.id ? null : item.id))}
          onClose={() => setOpenId(null)}
          onPick={(alternative) => pick(item.id, alternative)}
        />
      ))}
      <StartPlanActions planId={planId} day={day} swaps={swaps} />
    </View>
  );
}

type Props = { plan: WorkoutPlan; initialDayId: string | undefined; me: Me };

export function PlanDetailContent({ plan, initialDayId, me }: Props) {
  const { width } = useWindowDimensions();
  // Buổi được chọn = buổi có `id === day`, không có thì lấy buổi đầu (spec §2.2 "Chi tiết giáo án").
  const [dayId, setDayId] = useState(() => (plan.days.find((d) => d.id === initialDayId) ?? plan.days[0])?.id ?? null);
  const day = plan.days.find((d) => d.id === dayId);
  return (
    <DetailSheet
      media={<MediaThumb size="100%" aspectRatio={HERO_ASPECT_RATIO} rounded={0} />}
      mediaHeight={width / HERO_ASPECT_RATIO}
      onBack={() => router.back()}
    >
      <PlanIntro plan={plan} />
      <PlanDayChips days={plan.days} selectedId={dayId} onSelect={setDayId} />
      {day && <PlanDayBody planId={plan.id} day={day} me={me} />}
    </DetailSheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  stats: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

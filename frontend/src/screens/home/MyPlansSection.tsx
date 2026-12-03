import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { EmptyState, SectionHeader } from '@/components/common';
import { useWorkoutPlans } from '@/hooks/workout/useWorkoutPlans';
import { spacing } from '@/styles/theme';
import type { WorkoutPlan } from '@/types/workout';

import { planMeta, visiblePlans } from './home-logic';
import { PlanCardPro } from './PlanCardPro';
import { QueryStates } from './QueryStates';

function PlanList({ plans }: { plans: WorkoutPlan[] }) {
  if (plans.length === 0) {
    return (
      <EmptyState
        title="Bạn chưa có giáo án"
        message="Chọn một giáo án mẫu bên dưới để bắt đầu"
        icon="clipboard-outline"
      />
    );
  }
  return (
    <View style={styles.list}>
      {plans.map((plan) => (
        <PlanCardPro
          key={plan.id}
          testID={`my-plan-card-${plan.id}`}
          title={plan.name}
          pills={[planMeta(plan)]}
          badge={plan.status === 'draft' ? 'Nháp' : undefined}
          actionLabel="Mở"
          actionIcon="arrow-forward"
          onPress={() => router.push('/workout/plans/' + plan.id)}
        />
      ))}
    </View>
  );
}

/** "Giáo án của tôi": danh sách thẻ `PlanCardPro` gọn kiểu `02-fitai-workouts.jpg` (spec fe-workout-cards-pro). */
export function MyPlansSection() {
  const plans = useWorkoutPlans();
  return (
    <View testID="my-plans-section">
      <SectionHeader title="Giáo án của tôi" />
      <QueryStates query={plans}>{(page) => <PlanList plans={visiblePlans(page.data)} />}</QueryStates>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
});

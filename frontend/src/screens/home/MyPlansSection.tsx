import { router } from 'expo-router';
import { View } from 'react-native';

import { EmptyState, ListItem, SectionHeader } from '@/components/common';
import { useWorkoutPlans } from '@/hooks/workout/useWorkoutPlans';
import type { WorkoutPlan } from '@/types/workout';

import { planMeta, visiblePlans } from './home-logic';
import { QueryStates } from './QueryStates';
import { SectionCard } from './SectionCard';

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
    <SectionCard>
      {plans.map((plan) => (
        <ListItem
          key={plan.id}
          title={plan.name}
          meta={planMeta(plan)}
          badge={plan.status === 'draft' ? 'Nháp' : undefined}
          showArrow
          onPress={() => router.push('/workout/plans/' + plan.id)}
        />
      ))}
    </SectionCard>
  );
}

/** "Giáo án của tôi": các `ListItem` trong thẻ trắng lớn, có mũi tên tròn (ảnh mẫu 04; spec §2.2 ý 4). */
export function MyPlansSection() {
  const plans = useWorkoutPlans();
  return (
    <View testID="my-plans-section">
      <SectionHeader title="Giáo án của tôi" />
      <QueryStates query={plans}>{(page) => <PlanList plans={visiblePlans(page.data)} />}</QueryStates>
    </View>
  );
}

// Chi tiết giáo án `/workout/plans/{id}?day=` (spec fe-workout §2.1, §2.2 "Chi tiết giáo án"; frontend-standards
// §8.3; ảnh mẫu 08). Backend chưa có `GET /workout-plans/{id}` nên đọc từ danh sách giáo án (spec §6 ý 4).
import { useLocalSearchParams } from 'expo-router';

import { useMe } from '@/hooks/auth/useMe';
import { useWorkoutPlans } from '@/hooks/workout/useWorkoutPlans';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorMessage } from '@/services/api/errors';

import { PlanDetailContent } from './PlanDetailContent';
import { PlanNotFound, PlanQueryStatus } from './PlanStatusViews';

export default function PlanDetailScreen() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const plans = useWorkoutPlans();
  // Quyền đổi bài và đơn vị hiển thị lấy từ `/auth/me` (spec §2.2 "Quyền").
  const me = useMe();
  // Đã có dữ liệu thì luôn hiện nội dung, kể cả khi lần tải lại sau đó lỗi.
  if (plans.data === undefined) return <PlanQueryStatus query={plans} messageOf={(err) => screenErrorMessage(err)} />;
  if (me.data === undefined) return <PlanQueryStatus query={me} messageOf={getErrorMessage} />;
  const plan = plans.data.data.find((item) => item.id === id);
  if (!plan) return <PlanNotFound />;
  return <PlanDetailContent plan={plan} initialDayId={day} me={me.data} />;
}

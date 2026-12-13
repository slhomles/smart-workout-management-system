import { EmptyState } from '@/components/common';
import { AiTrainerEntryCard } from '@/screens/ai-trainer/AiTrainerEntryCard';
import { VideoAnalysisEntryCard } from '@/screens/workout/video/VideoAnalysisEntryCard';
import type { Me } from '@/types/auth';

import { InProgressCard } from './InProgressCard';
import { MyPlansSection } from './MyPlansSection';
import { PlanTemplatesSection } from './PlanTemplatesSection';
import { RecoveryStatusSection } from './RecoveryStatusSection';
import { TodayScheduleSection } from './TodayScheduleSection';
import { WeekGoalSection } from './WeekGoalSection';

// Ẩn/hiện chỉ theo `me.permissions`, không suy từ tên role (doc 04 §7 ý 7; spec §2.2 "Quyền", §6 ý 3).
const WORKOUT_PERMISSION = 'workout:manage_own';
const PLAN_TEMPLATE_PERMISSION = 'plan_template:read';

/**
 * Các mục của trang chủ theo đúng thứ tự spec §2.2 "Trang chủ". Thiếu quyền thì không mount mục nào, nên không
 * có observer nào gọi `src/services/workout.ts`.
 */
export default function HomeSections({ me }: { me: Me }) {
  const permissions = new Set(me.permissions);
  if (!permissions.has(WORKOUT_PERMISSION)) {
    return <EmptyState title="Bạn không có quyền dùng tính năng tập luyện" icon="lock-closed-outline" />;
  }
  return (
    <>
      <InProgressCard />
      <AiTrainerEntryCard me={me} />
      <VideoAnalysisEntryCard me={me} />
      <WeekGoalSection />
      <TodayScheduleSection />
      <MyPlansSection />
      {permissions.has(PLAN_TEMPLATE_PERMISSION) && <PlanTemplatesSection />}
      <RecoveryStatusSection />
    </>
  );
}

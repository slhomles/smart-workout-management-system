// Cổng quyền của các màn lịch sử buổi tập (spec fe-workout-history §2.3 "Quyền"): chỉ dựa vào `me.permissions`
// (doc 04 §7 ý 7). Thiếu `workout:manage_own` thì không mount phần gọi API buổi tập.
import type { ReactNode } from 'react';

import { EmptyState } from '@/components/common';
import { MeStates } from '@/screens/profile/MeStates';
import type { Me } from '@/types/auth';

const WORKOUT_PERMISSION = 'workout:manage_own';

export function WorkoutAccess({ children }: { children: (me: Me) => ReactNode }) {
  return (
    <MeStates>
      {(me) =>
        me.permissions.includes(WORKOUT_PERMISSION) ? (
          children(me)
        ) : (
          <EmptyState title="Bạn không có quyền dùng tính năng tập luyện" icon="lock-closed-outline" />
        )
      }
    </MeStates>
  );
}

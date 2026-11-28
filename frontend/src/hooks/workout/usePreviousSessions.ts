/**
 * "Lần trước" của bảng hiệp (spec fe-workout §2.2 "Đang tập", §2.3 "Hook", §6 ý 7, Q3): danh sách
 * `PREVIOUS_LOOKBACK` buổi `completed` gần nhất, rồi chi tiết từng buổi. Chỉ trả các buổi đã tải xong;
 * lỗi hoặc đang tải thì buổi đó bị bỏ qua (cột hiện "—", không hiện thông điệp lỗi).
 */
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { PREVIOUS_LOOKBACK } from '@/screens/workout/set-logic';
import { getSession, listSessions } from '@/services/workout';
import type { WorkoutSession } from '@/types/workout';

import { WORKOUT_SESSIONS_QUERY_KEY } from './useStartPlanDay';
import { workoutSessionQueryKey } from './useWorkoutSession';

export const PREVIOUS_SESSIONS_QUERY_KEY = [...WORKOUT_SESSIONS_QUERY_KEY, 'previous'] as const;

// Khai báo ngoài hook để React Query giữ nguyên kết quả `combine` giữa các lần render.
function loadedSessions(results: UseQueryResult<WorkoutSession>[]): WorkoutSession[] {
  return results.flatMap((result) => (result.data ? [result.data] : []));
}

export function usePreviousSessions(): WorkoutSession[] {
  const list = useQuery({
    queryKey: PREVIOUS_SESSIONS_QUERY_KEY,
    queryFn: () => listSessions({ status: 'completed', limit: PREVIOUS_LOOKBACK }),
  });
  const ids = list.data?.data.map((session) => session.id) ?? [];
  return useQueries({
    queries: ids.map((id) => ({ queryKey: workoutSessionQueryKey(id), queryFn: () => getSession(id) })),
    combine: loadedSessions,
  });
}

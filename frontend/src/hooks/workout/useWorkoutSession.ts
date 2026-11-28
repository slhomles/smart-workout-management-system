/** Chi tiết một buổi tập `GET /workout-sessions/{id}` (spec fe-workout §2.2 "Đang tập", "Tổng kết"; §2.3 "Hook"). */
import { useQuery } from '@tanstack/react-query';

import { getSession } from '@/services/workout';

import { WORKOUT_SESSIONS_QUERY_KEY } from './useStartPlanDay';

export function workoutSessionQueryKey(id: string) {
  return [...WORKOUT_SESSIONS_QUERY_KEY, id] as const;
}

export function useWorkoutSession(id: string) {
  return useQuery({ queryKey: workoutSessionQueryKey(id), queryFn: () => getSession(id) });
}

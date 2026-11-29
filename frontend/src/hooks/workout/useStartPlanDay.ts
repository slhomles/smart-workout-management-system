/**
 * Nút "Bắt đầu" của chi tiết giáo án: chạy `startPlanDay` (spec fe-workout §2.2 "`startPlanDay`").
 * Lỗi trả nguyên để màn rẽ nhánh theo `error.code` (thông điệp, nút "Tiếp tục buổi dở").
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { startPlanDay, type StartPlanDayDeps, type StartPlanDayInput } from '@/screens/workout/start-plan-day';
import { addSessionExercise, startSession } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';

/** Tiền tố mọi query buổi tập (buổi dở, chi tiết, lần trước). */
export const WORKOUT_SESSIONS_QUERY_KEY = ['workout-sessions'] as const;

export function useStartPlanDay() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  // `isPending` chỉ đổi sau lần render kế tiếp; ref chặn ngay lần bấm thứ hai trong cùng khung hình.
  const isRunningRef = useRef(false);
  const deps: StartPlanDayDeps = {
    startSession,
    addSessionExercise,
    begin: (input) => useActiveWorkout.getState().begin(input),
    invalidateSessions: () => void queryClient.invalidateQueries({ queryKey: WORKOUT_SESSIONS_QUERY_KEY }),
    navigate: (href) => router.replace(href),
    now: () => Date.now(),
  };
  const mutation = useMutation({
    mutationFn: (input: StartPlanDayInput) => startPlanDay(input, deps),
    onError: (err) => setError(err),
    onSettled: () => {
      isRunningRef.current = false;
    },
  });

  const start = (input: StartPlanDayInput) => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    setError(null);
    mutation.mutate(input);
  };

  return { start, isPending: mutation.isPending, error };
}

/**
 * "Thêm vào buổi tập" từ bài gợi ý (spec fe-equipment-scanner §2.2 "Thêm vào buổi tập", §2.3 "Hook", §6 ý 11).
 * Xong dù thành công hay lỗi đều invalidate `['workout-sessions']`, để thẻ "Buổi tập đang dở" của fe-workout
 * tự cập nhật (buổi có thể vừa được tạo, hoặc vừa kết thúc ở nơi khác).
 * `isPending` chỉ khoá nút sau lần render kế tiếp, nên `mutate` chặn thêm bằng ref đặt ngay lúc bấm:
 * bấm đúp nhanh vẫn chỉ gửi một request (FESCAN-14).
 */
import { useCallback, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { WORKOUT_SESSIONS_QUERY_KEY } from '@/hooks/workout/useStartPlanDay';
import { addExerciseToWorkout } from '@/screens/equipment-scanner/add-to-workout';
import type { SuggestedExercise } from '@/types/equipment-scanner';

export function useAddToWorkout() {
  const queryClient = useQueryClient();
  const isInFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: (exercise: SuggestedExercise) => addExerciseToWorkout(exercise.exercise_id),
    onSettled: () => {
      isInFlight.current = false;
      return queryClient.invalidateQueries({ queryKey: WORKOUT_SESSIONS_QUERY_KEY });
    },
  });
  const { mutate: rawMutate } = mutation;
  const mutate = useCallback<typeof rawMutate>(
    (exercise, options) => {
      if (isInFlight.current) return;
      isInFlight.current = true;
      rawMutate(exercise, options);
    },
    [rawMutate],
  );
  return { ...mutation, mutate };
}

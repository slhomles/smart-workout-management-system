/**
 * Ghi và xoá hiệp của buổi đang tập (spec fe-workout §2.2 "Xác nhận hiệp", "Xoá hiệp"). Thành công thì tải lại
 * `['workout-sessions', id]`; ghi hiệp có thời gian nghỉ theo giáo án thì bật đồng hồ nghỉ (không có thì không
 * bật, Q5). Xoá hiệp KHÔNG đổi đồng hồ hay mục tiêu (`AGENT_RESOURCES.md` §3.1). Lỗi trả nguyên để màn rẽ nhánh
 * theo `error.code`.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { createSet, deleteSet } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { CreateSetRequest } from '@/types/workout';

import { workoutSessionQueryKey } from './useWorkoutSession';

export type ConfirmSetInput = {
  sessionExerciseId: string;
  body: CreateSetRequest;
  /** `rest_seconds` của mục tiêu bài; `null`/`undefined` khi không có mục tiêu. */
  restSeconds: number | null | undefined;
};

export type RemoveSetInput = { sessionExerciseId: string; setId: number };

function startRestIfPlanned(restSeconds: number | null | undefined): void {
  if (restSeconds != null && restSeconds > 0) useActiveWorkout.getState().startRest(restSeconds, Date.now());
}

export function useSetActions(sessionId: string) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  // `isPending` chỉ đổi sau lần render kế tiếp; ref chặn ngay lần bấm thứ hai (ghi trùng một hiệp).
  const isRunningRef = useRef(false);
  // Trả promise để mutation còn "đang chờ" đến khi tải lại xong: nút không cho ghi lại hàng cũ.
  const refreshSession = () => queryClient.invalidateQueries({ queryKey: workoutSessionQueryKey(sessionId) });
  const callbacks = {
    onError: (err: unknown) => setError(err),
    onSettled: () => {
      isRunningRef.current = false;
    },
  };
  const createMutation = useMutation({
    mutationFn: ({ sessionExerciseId, body }: ConfirmSetInput) => createSet(sessionId, sessionExerciseId, body),
    onSuccess: (_set: unknown, input: ConfirmSetInput) => {
      startRestIfPlanned(input.restSeconds);
      return refreshSession();
    },
    ...callbacks,
  });
  const deleteMutation = useMutation({
    mutationFn: ({ sessionExerciseId, setId }: RemoveSetInput) => deleteSet(sessionId, sessionExerciseId, setId),
    onSuccess: () => refreshSession(),
    ...callbacks,
  });

  const runOnce = (action: () => void) => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    setError(null);
    action();
  };

  return {
    confirm: (input: ConfirmSetInput) => runOnce(() => createMutation.mutate(input)),
    remove: (input: RemoveSetInput) => runOnce(() => deleteMutation.mutate(input)),
    isSaving: createMutation.isPending || deleteMutation.isPending,
    error,
    clearError: () => setError(null),
  };
}

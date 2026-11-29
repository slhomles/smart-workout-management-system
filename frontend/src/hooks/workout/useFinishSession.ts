/**
 * Kết thúc hoặc huỷ buổi đang tập `POST /workout-sessions/{id}/finish` (spec fe-workout §2.2 "Kết thúc").
 * Thành công thì xoá buổi khỏi store rồi rời màn; `session_not_in_progress` thì tải lại buổi để màn tự chuyển sang
 * tổng kết; lỗi khác trả nguyên để màn hiện thông điệp, không điều hướng.
 */
import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { getErrorCode } from '@/services/api/errors';
import { finishSession } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { FinishSessionRequest } from '@/types/workout';

import { WORKOUT_SESSIONS_QUERY_KEY } from './useStartPlanDay';
import { SCHEDULES_QUERY_KEY } from './useWeekSchedules';
import { workoutSessionQueryKey } from './useWorkoutSession';

export type FinishStatus = FinishSessionRequest['status'];

// Mã đã đăng ký ở Claude_api_respone.md §10.3.
const SESSION_NOT_IN_PROGRESS = 'session_not_in_progress';

type LeaveInput = { queryClient: QueryClient; sessionId: string };

function leaveCompleted({ queryClient, sessionId }: LeaveInput): void {
  void queryClient.invalidateQueries({ queryKey: WORKOUT_SESSIONS_QUERY_KEY });
  void queryClient.invalidateQueries({ queryKey: SCHEDULES_QUERY_KEY });
  router.replace('/workout/summary/' + sessionId);
}

/**
 * Huỷ buổi thì về trang chủ (spec §2.2), không sang tổng kết. Điều hướng trước, rồi chỉ làm tươi danh sách
 * (buổi dở, lần trước, lịch) cho trang chủ và CHỪA chi tiết buổi này: nếu tải lại chi tiết, dữ liệu
 * `status = abandoned` làm effect "buổi đã kết thúc" của màn đang tập đẩy sang `/workout/summary/{id}`.
 */
function leaveAbandoned({ queryClient, sessionId }: LeaveInput): void {
  router.replace('/');
  void queryClient.invalidateQueries({
    queryKey: WORKOUT_SESSIONS_QUERY_KEY,
    predicate: (query) => query.queryKey[1] !== sessionId,
  });
  void queryClient.invalidateQueries({ queryKey: SCHEDULES_QUERY_KEY });
}

export function useFinishSession(sessionId: string) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  // `isPending` chỉ đổi sau lần render kế tiếp; ref chặn ngay lần bấm thứ hai trong cùng khung hình.
  const isRunningRef = useRef(false);
  const mutation = useMutation({
    mutationFn: (status: FinishStatus) => finishSession(sessionId, { status }),
    onSuccess: (_session: unknown, status: FinishStatus) => {
      useActiveWorkout.getState().reset();
      if (status === 'completed') leaveCompleted({ queryClient, sessionId });
      else leaveAbandoned({ queryClient, sessionId });
    },
    onError: (err: unknown) => {
      if (getErrorCode(err) === SESSION_NOT_IN_PROGRESS) {
        void queryClient.invalidateQueries({ queryKey: workoutSessionQueryKey(sessionId) });
      } else {
        setError(err);
      }
    },
    onSettled: () => {
      isRunningRef.current = false;
    },
  });

  const finish = (status: FinishStatus) => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    setError(null);
    mutation.mutate(status);
  };

  return { finish, isPending: mutation.isPending, error, clearError: () => setError(null) };
}

/**
 * Xếp lịch một buổi của giáo án `POST /scheduled-workouts` (spec fe-workout §2.2 "Xếp lịch", §2.4).
 * Lỗi trả nguyên để màn rẽ nhánh theo `error.code` (cảnh báo phục hồi, lỗi dưới ô ngày, thông điệp chung).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { createSchedule } from '@/services/workout';
import type { CreateScheduleRequest } from '@/types/workout';

import { SCHEDULES_QUERY_KEY } from './useWeekSchedules';

export function useCreateSchedule() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  // `isPending` chỉ đổi sau lần render kế tiếp; ref chặn ngay lần bấm thứ hai trong cùng khung hình.
  const isSendingRef = useRef(false);
  const mutation = useMutation({
    // Bọc lại: React Query truyền thêm đối số ngữ cảnh, service chỉ nhận body.
    mutationFn: (body: CreateScheduleRequest) => createSchedule(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SCHEDULES_QUERY_KEY });
      router.back();
    },
    onError: (err) => setError(err),
    onSettled: () => {
      isSendingRef.current = false;
    },
  });

  const submit = (body: CreateScheduleRequest) => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;
    setError(null);
    mutation.mutate(body);
  };

  return { submit, isPending: mutation.isPending, error, clearError: () => setError(null) };
}

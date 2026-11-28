/**
 * Dự đoán phục hồi sau buổi tập `POST /workout-sessions/{id}/predict-recovery` (spec fe-workout §2.2 "Tổng kết",
 * §6 ý 10). Backend chưa tự chạy khi kết thúc buổi, nên màn tổng kết gọi đúng một lần khi vào màn.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { predictRecovery } from '@/services/workout';

/** Tiền tố mọi query phục hồi (trang chủ, `fe-dashboard`, nhóm cơ sẵn sàng). */
export const RECOVERY_QUERY_KEY = ['recovery'] as const;

/** `isEnabled` = buổi đã `completed`; buổi huỷ hay đang dở thì không dự đoán. */
export function usePredictRecovery(sessionId: string, isEnabled: boolean) {
  const queryClient = useQueryClient();
  // Chặn gọi lại khi màn render lại: mỗi lần gọi server ghi thêm một lượt dự đoán.
  const hasStartedRef = useRef(false);
  const mutation = useMutation({
    mutationFn: () => predictRecovery(sessionId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: RECOVERY_QUERY_KEY }),
  });
  const { mutate, isPending } = mutation;

  useEffect(() => {
    if (!isEnabled || hasStartedRef.current) return;
    hasStartedRef.current = true;
    mutate();
  }, [isEnabled, mutate]);

  const retry = () => {
    if (!isPending) mutate();
  };

  return { data: mutation.data, isError: mutation.isError, retry };
}

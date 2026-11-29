/**
 * Nhân bản giáo án mẫu thành giáo án của tôi qua `POST /workout-plans { source_plan_id }`
 * (spec fe-workout §2.2 "Trang chủ" ý 5, §2.4).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { screenErrorMessage } from '@/screens/profile/screen-error';
import { createWorkoutPlan } from '@/services/workout';

import { WORKOUT_PLANS_QUERY_KEY } from './useWorkoutPlans';

function cloneTemplate(templateId: string) {
  return createWorkoutPlan({ source_plan_id: templateId });
}

export function useClonePlanTemplate() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  // `isPending` chỉ đổi sau lần render kế tiếp; ref chặn ngay lần bấm thứ hai trong cùng khung hình.
  const isSendingRef = useRef(false);
  const mutation = useMutation({
    mutationFn: cloneTemplate,
    onSuccess: (plan) => {
      void queryClient.invalidateQueries({ queryKey: WORKOUT_PLANS_QUERY_KEY });
      router.push('/workout/plans/' + plan.id);
    },
    // Rẽ nhánh theo `error.code` trong `screenErrorMessage`: 403 có thông điệp riêng, còn lại `getErrorMessage`.
    onError: (err) => setError(screenErrorMessage(err)),
    onSettled: () => {
      isSendingRef.current = false;
    },
  });

  const clone = (templateId: string) => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;
    setError(null);
    mutation.mutate(templateId);
  };

  return { clone, isPending: mutation.isPending, error };
}

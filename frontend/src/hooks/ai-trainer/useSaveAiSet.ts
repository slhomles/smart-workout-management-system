/**
 * Lưu hiệp AI (spec fe-ai-trainer §2.2 "Lưu hiệp", §6 ý 2, 10), tuần tự:
 * 1. đọc mức tạ bằng `parseSetInput` (cùng quy tắc, thông điệp với hiệp nhập tay); sai thì không gọi API;
 * 2. `createAiSet`; thành công thì tải lại buổi và bật đồng hồ nghỉ theo giáo án (như `useSetActions`);
 * 3. `createPoseAnalysis` với `set_id` vừa tạo. Lỗi bước 3 thì "Thử lại" chỉ gửi lại bước 3 với cùng body:
 *    backend không chặn hiệp trùng và chưa có `Idempotency-Key` (`posture-correction` Q4).
 * Lỗi để nguyên trong state của mutation cho màn rẽ nhánh theo `error.code`.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { workoutSessionQueryKey } from '@/hooks/workout/useWorkoutSession';
import { buildAiSetRequest, buildPoseAnalysisRequest } from '@/screens/ai-trainer/requests';
import { parseSetInput } from '@/screens/workout/set-logic';
import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';
import { useActiveWorkout } from '@/store/active-workout';
import type { CreateAiSetRequest, CreatePoseAnalysisRequest, PoseSessionResult } from '@/types/ai-trainer';
import type { UnitSystem } from '@/types/auth';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { ExerciseSetDetail } from '@/types/workout';

const POSE_ANALYSES_QUERY_KEY = ['ai', 'pose-analyses'] as const;

export type SaveAiSetOptions = {
  sessionId: string;
  sessionExerciseId: string;
  mistakes: readonly Pick<ExerciseMistake, 'id' | 'code'>[];
  /** `rest_seconds` của mục tiêu bài; `null`/`undefined` khi không có mục tiêu thì không bật nghỉ. */
  restSeconds: number | null | undefined;
  /** Gọi khi hiệp đã tạo xong (bước 2): từ đó rời màn không cần hỏi "Bỏ kết quả". */
  onSetSaved?: () => void;
};

export type SaveAiSetInput = { result: PoseSessionResult; weight: string; unit: UnitSystem | null | undefined };

type SetVariables = { body: CreateAiSetRequest; result: PoseSessionResult };

function startRestIfPlanned(restSeconds: number | null | undefined): void {
  if (restSeconds != null && restSeconds > 0) useActiveWorkout.getState().startRest(restSeconds, Date.now());
}

function analysisRequest(set: ExerciseSetDetail, result: PoseSessionResult, options: SaveAiSetOptions) {
  return buildPoseAnalysisRequest({
    set_id: set.id,
    result,
    mistakes: options.mistakes,
    analyzed_at: new Date(result.stopped_at_ms).toISOString(),
  });
}

function useAnalysisStep(release: () => void) {
  const queryClient = useQueryClient();
  const [hasFailed, setHasFailed] = useState(false);
  const mutation = useMutation({
    mutationFn: (body: CreatePoseAnalysisRequest) => createPoseAnalysis(body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: POSE_ANALYSES_QUERY_KEY }),
    onError: () => setHasFailed(true),
    onSettled: release,
  });
  return { mutation, hasFailed };
}

type SetStepInput = {
  options: SaveAiSetOptions;
  release: () => void;
  onCreated: (set: ExerciseSetDetail, result: PoseSessionResult) => void;
};

/** Bước 2: tạo hiệp; thành công thì tải lại buổi, bật nghỉ rồi chuyển sang bước 3 (`onCreated`). */
function useSetStep({ options, release, onCreated }: SetStepInput) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body }: SetVariables) => createAiSet(options.sessionId, options.sessionExerciseId, body),
    onSuccess: (set: ExerciseSetDetail, { result }: SetVariables) => {
      options.onSetSaved?.();
      startRestIfPlanned(options.restSeconds);
      void queryClient.invalidateQueries({ queryKey: workoutSessionQueryKey(options.sessionId) });
      onCreated(set, result);
    },
    onError: release,
  });
}

export function useSaveAiSet(options: SaveAiSetOptions) {
  const [weightError, setWeightError] = useState<string | null>(null);
  // `isPending` chỉ đổi sau lần render kế tiếp; ref chặn ngay lần bấm thứ hai (tạo trùng một hiệp).
  const isRunningRef = useRef(false);
  // Body bước 3 giữ lại để "Thử lại" gửi đúng `set_id` đã tạo, không tạo hiệp lần hai.
  const analysisBodyRef = useRef<CreatePoseAnalysisRequest | null>(null);
  const release = () => {
    isRunningRef.current = false;
  };
  const analysis = useAnalysisStep(release);
  const setMutation = useSetStep({
    options,
    release,
    onCreated: (set, result) => {
      analysisBodyRef.current = analysisRequest(set, result, options);
      analysis.mutation.mutate(analysisBodyRef.current);
    },
  });

  const save = ({ result, weight, unit }: SaveAiSetInput) => {
    if (isRunningRef.current) return;
    const parsed = parseSetInput({ reps: String(result.rep_count), weight, duration: '', isDuration: false, unit });
    if ('error' in parsed) {
      setWeightError(parsed.error);
      return;
    }
    setWeightError(null);
    isRunningRef.current = true;
    const body = buildAiSetRequest({ rep_events: result.rep_events, weight_kg: parsed.body.weight_kg });
    setMutation.mutate({ body, result });
  };

  const retryAnalysis = () => {
    const body = analysisBodyRef.current;
    if (body === null || isRunningRef.current) return;
    isRunningRef.current = true;
    analysis.mutation.mutate(body);
  };

  return {
    save,
    retryAnalysis,
    weightError,
    setError: setMutation.error,
    analysisError: analysis.mutation.error,
    savedSet: setMutation.data ?? null,
    hasAnalysisFailed: analysis.hasFailed,
    isDone: analysis.mutation.isSuccess,
    isSaving: setMutation.isPending || analysis.mutation.isPending,
  };
}

export type SaveAiSet = ReturnType<typeof useSaveAiSet>;

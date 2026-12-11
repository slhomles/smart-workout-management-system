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
import { buildAiHoldSetRequest, buildAiSetRequest, buildPoseAnalysisRequest } from '@/screens/ai-trainer/requests';
import { parseSetInput } from '@/screens/workout/set-logic';
import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';
import { useActiveWorkout } from '@/store/active-workout';
import type { CreateAiSetRequest, CreatePoseAnalysisRequest, PoseSessionResult } from '@/types/ai-trainer';
import type { UnitSystem } from '@/types/auth';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { ExerciseSetDetail } from '@/types/workout';

const POSE_ANALYSES_QUERY_KEY = ['ai', 'pose-analyses'] as const;
const MS_PER_SECOND = 1000;

export type SaveAiSetOptions = {
  sessionId: string;
  sessionExerciseId: string;
  mistakes: readonly Pick<ExerciseMistake, 'id' | 'code'>[];
  /** `rest_seconds` của mục tiêu bài; `null`/`undefined` khi không có mục tiêu thì không bật nghỉ. */
  restSeconds: number | null | undefined;
  /** Gọi khi hiệp đã tạo xong (bước 2): từ đó rời màn không cần hỏi "Bỏ kết quả". */
  onSetSaved?: () => void;
};

export type SaveAiSetInput = {
  result: PoseSessionResult;
  weight: string;
  unit: UnitSystem | null | undefined;
  /** Thời lượng giữ (ms) cho bài isometric; `null`/`undefined` với bài đếm rep (spec fe-ai-trainer-ux-v3 §2.5). */
  holdMs?: number | null;
};

type SetVariables = { body: CreateAiSetRequest; result: PoseSessionResult; isIsometric: boolean };

type ResolvedSave =
  | { body: CreateAiSetRequest; isIsometric: boolean }
  | { error: string; isIsometric: boolean };

/** Bước 1: kiểm tra đầu vào bằng `parseSetInput` (thời lượng cho bài isometric, mức tạ cho bài đếm rep). */
function resolveSetBody({ result, weight, unit, holdMs }: SaveAiSetInput): ResolvedSave {
  if (holdMs !== undefined && holdMs !== null) {
    const seconds = Math.floor(holdMs / MS_PER_SECOND);
    const parsed = parseSetInput({ duration: String(seconds), isDuration: true });
    if ('error' in parsed) return { error: parsed.error, isIsometric: true };
    return { body: buildAiHoldSetRequest(seconds), isIsometric: true };
  }
  const parsed = parseSetInput({ reps: String(result.rep_count), weight, duration: '', isDuration: false, unit });
  if ('error' in parsed) return { error: parsed.error, isIsometric: false };
  return {
    body: buildAiSetRequest({ rep_events: result.rep_events, weight_kg: parsed.body.weight_kg }),
    isIsometric: false,
  };
}

function startRestIfPlanned(restSeconds: number | null | undefined): void {
  if (restSeconds != null && restSeconds > 0) useActiveWorkout.getState().startRest(restSeconds, Date.now());
}

function analysisRequest(
  set: ExerciseSetDetail,
  vars: Pick<SetVariables, 'result' | 'isIsometric'>,
  options: SaveAiSetOptions,
) {
  return buildPoseAnalysisRequest({
    set_id: set.id,
    result: vars.result,
    mistakes: options.mistakes,
    analyzed_at: new Date(vars.result.stopped_at_ms).toISOString(),
    isIsometric: vars.isIsometric,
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
  onCreated: (set: ExerciseSetDetail, vars: SetVariables) => void;
};

/** Bước 2: tạo hiệp; thành công thì tải lại buổi, bật nghỉ rồi chuyển sang bước 3 (`onCreated`). */
function useSetStep({ options, release, onCreated }: SetStepInput) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body }: SetVariables) => createAiSet(options.sessionId, options.sessionExerciseId, body),
    onSuccess: (set: ExerciseSetDetail, vars: SetVariables) => {
      options.onSetSaved?.();
      startRestIfPlanned(options.restSeconds);
      void queryClient.invalidateQueries({ queryKey: workoutSessionQueryKey(options.sessionId) });
      onCreated(set, vars);
    },
    onError: release,
  });
}

export function useSaveAiSet(options: SaveAiSetOptions) {
  const [weightError, setWeightError] = useState<string | null>(null);
  const [holdError, setHoldError] = useState<string | null>(null);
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
    onCreated: (set, vars) => {
      analysisBodyRef.current = analysisRequest(set, vars, options);
      analysis.mutation.mutate(analysisBodyRef.current);
    },
  });

  const save = (input: SaveAiSetInput) => {
    if (isRunningRef.current) return;
    const resolved = resolveSetBody(input);
    if ('error' in resolved) {
      if (resolved.isIsometric) setHoldError(resolved.error);
      else setWeightError(resolved.error);
      return;
    }
    setWeightError(null);
    setHoldError(null);
    isRunningRef.current = true;
    setMutation.mutate({ body: resolved.body, result: input.result, isIsometric: resolved.isIsometric });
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
    holdError,
    setError: setMutation.error,
    analysisError: analysis.mutation.error,
    savedSet: setMutation.data ?? null,
    hasAnalysisFailed: analysis.hasFailed,
    isDone: analysis.mutation.isSuccess,
    isSaving: setMutation.isPending || analysis.mutation.isPending,
  };
}

export type SaveAiSet = ReturnType<typeof useSaveAiSet>;

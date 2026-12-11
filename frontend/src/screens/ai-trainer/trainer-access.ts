/**
 * Điều kiện vào màn AI (spec fe-ai-trainer §2.2 "Quyền", "Giai đoạn intro" phần chế độ hiệp).
 * Quyền chỉ dựa vào `me.permissions` (doc 04 §7 ý 7), không suy từ role.
 */
import type { SessionExercise, WorkoutSession } from '@/types/workout';

import type { PoseDelegateKind } from './camera/pose-camera-config';
import { parseEngineProfile, type EngineProfile } from './engine-profile';

export const AI_USE_PERMISSION = 'ai:use';
export const WORKOUT_MANAGE_PERMISSION = 'workout:manage_own';

export const NO_AI_PERMISSION_MESSAGE = 'Bạn không có quyền dùng AI chỉnh tư thế';
export const NO_WORKOUT_PERMISSION_MESSAGE = 'Bạn không có quyền ghi buổi tập';
export const EXERCISE_NOT_IN_SESSION_MESSAGE = 'Không tìm thấy bài trong buổi tập';
export const SESSION_ENDED_MESSAGE = 'Buổi tập đã kết thúc, không ghi thêm được';

export type TrainerParams = {
  slug: string;
  session_id?: string;
  session_exercise_id?: string;
  profile?: string;
  delegate?: string;
  perf?: string;
};

export type TrainerTuning = {
  profile: EngineProfile;
  delegateOverride: PoseDelegateKind | null;
  isPerf: boolean;
};

/** Đọc tham số đo từ route (`profile`, `delegate`, `perf`, spec fe-pose-engine-v3 §2.5); tham số lạ về mặc định. */
export function parseTrainerTuning(params: Pick<TrainerParams, 'profile' | 'delegate' | 'perf'>): TrainerTuning {
  const delegateOverride: PoseDelegateKind | null =
    params.delegate === 'cpu' || params.delegate === 'gpu' ? params.delegate : null;
  return {
    profile: parseEngineProfile(params.profile),
    delegateOverride,
    isPerf: params.perf === '1',
  };
}

/** Chế độ hiệp chỉ khi có đủ cả hai query (spec §2.1). */
export function isSessionMode(params: TrainerParams): boolean {
  return !!params.session_id && !!params.session_exercise_id;
}

/** Thông điệp chặn khi thiếu quyền, hoặc `null` khi đủ quyền. */
export function accessDenialMessage(permissions: readonly string[], isSession: boolean): string | null {
  if (!permissions.includes(AI_USE_PERMISSION)) return NO_AI_PERMISSION_MESSAGE;
  if (isSession && !permissions.includes(WORKOUT_MANAGE_PERMISSION)) return NO_WORKOUT_PERMISSION_MESSAGE;
  return null;
}

/** Hiệp sẽ ghi: `se` của buổi và số thứ tự hiệp kế tiếp. */
export type SessionTarget = { session_id: string; se: SessionExercise; next_set_no: number };

export type SessionTargetCheck = { target: SessionTarget; message: null } | { target: null; message: string };

/** `set_no` lớn nhất trong `se.sets` (rỗng thì 0) cộng 1. */
export function nextSetNo(se: SessionExercise): number {
  return se.sets.reduce((max, set) => Math.max(max, set.set_no), 0) + 1;
}

/** Bài phải có trong buổi, đúng slug của route, và buổi còn `in_progress`. */
export function resolveSessionTarget(session: WorkoutSession, sessionExerciseId: string, slug: string): SessionTargetCheck {
  const se = session.exercises.find((item) => item.id === sessionExerciseId);
  if (se === undefined || se.exercise.slug !== slug) return { target: null, message: EXERCISE_NOT_IN_SESSION_MESSAGE };
  if (session.status !== 'in_progress') return { target: null, message: SESSION_ENDED_MESSAGE };
  return { target: { session_id: session.id, se, next_set_no: nextSetNo(se) }, message: null };
}

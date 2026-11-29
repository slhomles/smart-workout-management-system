/**
 * Dữ liệu giả phục hồi nhóm cơ và buổi tập của `fe-workout` (spec fe-workout §5 "Dữ liệu giả"; seed
 * `02_reference.sql`). Tách khỏi `fe-workout-fixtures.tsx` để mỗi file ≤ 300 dòng; test import qua file đó.
 */
import type { Page } from '@/types/page';
import type {
  ExerciseSet,
  MuscleRecoveryStatus,
  PlanExerciseTarget,
  PredictRecoveryResponse,
  RecoveryPrediction,
  SessionExercise,
  WorkoutSession,
  WorkoutSessionSummary,
} from '@/types/workout';

import { page } from './fe-dashboard-fixtures';
import { BENCH, INCLINE, PE_1, PE_2, toTarget } from './fe-workout-plan-data';

// --- /recovery/muscle-groups ---
type RecoveryInput = Pick<
  MuscleRecoveryStatus,
  'muscle_group_id' | 'muscle_code' | 'muscle_name' | 'recovery_status' | 'recovery_pct' | 'remaining_hours'
> &
  Partial<MuscleRecoveryStatus>;

/** `heatmap_region_key` mặc định bằng `muscle_code` (seed `02_reference.sql`). */
export function recoveryItem(input: RecoveryInput): MuscleRecoveryStatus {
  return {
    heatmap_region_key: input.muscle_code,
    fatigue_score: null,
    last_trained_at: null,
    recovered_at: null,
    last_session_id: null,
    model_version: null,
    ...input,
  };
}

export const RECOVERY_DEMO: Page<MuscleRecoveryStatus> = page([
  recoveryItem({
    muscle_group_id: 1,
    muscle_code: 'chest',
    muscle_name: 'Ngực',
    recovery_status: 'fatigued',
    recovery_pct: 2,
    remaining_hours: 59,
  }),
  recoveryItem({
    muscle_group_id: 18,
    muscle_code: 'triceps',
    muscle_name: 'Tay sau',
    recovery_status: 'recovering',
    recovery_pct: 60,
    remaining_hours: 10,
  }),
  recoveryItem({
    muscle_group_id: 17,
    muscle_code: 'biceps',
    muscle_name: 'Tay trước',
    recovery_status: 'ready',
    recovery_pct: 100,
    remaining_hours: 0,
  }),
]);

// --- /workout-sessions ---
type SetInput = Pick<ExerciseSet, 'id' | 'set_no'> & Partial<ExerciseSet>;

export function exerciseSet(input: SetInput): ExerciseSet {
  const volume = input.reps != null && input.weight_kg != null ? input.reps * input.weight_kg : null;
  return {
    set_type: 'working',
    reps: null,
    weight_kg: null,
    duration_seconds: null,
    distance_m: null,
    rpe: null,
    rest_seconds: null,
    source: 'manual',
    completed_at: null,
    volume_kg: volume,
    est_1rm_kg: null,
    tempo: null,
    ...input,
  };
}

export function sessionExercise(input: Pick<SessionExercise, 'id' | 'exercise' | 'order_no'> & Partial<SessionExercise>): SessionExercise {
  return { added_via: 'manual', notes: null, sets: [], ...input };
}

/** Bản tóm tắt (danh sách `GET /workout-sessions`) của một buổi chi tiết. */
export function toSummary(session: WorkoutSession): WorkoutSessionSummary {
  const { id, name, status, started_at, ended_at, duration_minutes, exercise_count } = session;
  const { completed_set_count, total_reps, total_volume_kg, est_calories_kcal } = session;
  return {
    id,
    name,
    status,
    started_at,
    ended_at,
    duration_minutes,
    exercise_count,
    completed_set_count,
    total_reps,
    total_volume_kg,
    est_calories_kcal,
  };
}

export const WS_CUR: WorkoutSession = {
  id: 'ws-cur',
  name: 'Push – Ngực/Vai/Tay sau',
  status: 'in_progress',
  started_at: '2026-11-26T02:00:00Z',
  ended_at: null,
  duration_minutes: null,
  exercise_count: 2,
  completed_set_count: 0,
  total_reps: 0,
  total_volume_kg: 0,
  est_calories_kcal: null,
  session_rpe: null,
  notes: null,
  exercises: [
    sessionExercise({ id: 'se-1', exercise: BENCH, order_no: 1 }),
    sessionExercise({ id: 'se-2', exercise: INCLINE, order_no: 2 }),
  ],
};

export const WS_PREV_SETS: ExerciseSet[] = [
  exerciseSet({ id: 91, set_no: 1, reps: 8, weight_kg: 60 }),
  exerciseSet({ id: 92, set_no: 2, reps: 8, weight_kg: 60 }),
  exerciseSet({ id: 93, set_no: 3, reps: 7, weight_kg: 60 }),
];

export const WS_PREV: WorkoutSession = {
  ...WS_CUR,
  id: 'ws-prev',
  status: 'completed',
  started_at: '2026-11-23T02:00:00Z',
  ended_at: '2026-11-23T03:00:00Z',
  duration_minutes: 60,
  exercise_count: 1,
  completed_set_count: 3,
  total_reps: 23,
  total_volume_kg: 1380,
  exercises: [sessionExercise({ id: 'se-prev-1', exercise: BENCH, order_no: 1, sets: WS_PREV_SETS })],
};

export const WS_DONE: WorkoutSession = {
  ...WS_CUR,
  status: 'completed',
  ended_at: '2026-11-26T02:52:24Z',
  duration_minutes: 52.4,
  total_volume_kg: 1440,
  completed_set_count: 3,
  total_reps: 24,
  est_calories_kcal: 250,
};

/** Mục tiêu theo `session_exercise_id` của ws-cur (spec §5 "TARGETS"). */
export const TARGETS: Record<string, PlanExerciseTarget> = { 'se-1': toTarget(PE_1), 'se-2': toTarget(PE_2) };

// --- /workout-sessions/{id}/predict-recovery (FEWO-23, FEWO-24) ---
type PredictionInput = Pick<RecoveryPrediction, 'muscle_group_id' | 'muscle_code' | 'muscle_name' | 'recovered_at'>;

export function prediction(input: PredictionInput): RecoveryPrediction {
  return {
    session_id: 'ws-cur',
    session_name: 'Push – Ngực/Vai/Tay sau',
    trained_at: '2026-11-26T02:52:24Z',
    model_version: 'recovery-v1',
    fatigue_score: 0.8,
    predicted_at: '2026-11-26T03:00:00Z',
    ...input,
  };
}

export const PREDICT_DONE: PredictRecoveryResponse = {
  session_id: 'ws-cur',
  model_version: 'recovery-v1',
  predictions: [
    prediction({ muscle_group_id: 1, muscle_code: 'chest', muscle_name: 'Ngực', recovered_at: '2026-11-28T15:00:00Z' }),
    prediction({ muscle_group_id: 18, muscle_code: 'triceps', muscle_name: 'Tay sau', recovered_at: '2026-11-27T15:00:00Z' }),
    prediction({ muscle_group_id: 3, muscle_code: 'front_delts', muscle_name: 'Vai trước', recovered_at: '2026-11-27T09:00:00Z' }),
  ],
};

export const PREDICT_EMPTY: PredictRecoveryResponse = { session_id: 'ws-cur', model_version: null, predictions: [] };

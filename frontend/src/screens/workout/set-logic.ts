/**
 * Logic thuần của bảng hiệp (spec fe-workout §2.3): ghép mục tiêu / lần trước / hôm nay
 * (`AGENT_RESOURCES.md` §3.1), điền sẵn, đọc ô nhập và tìm hiệp chưa ghi.
 */
import type { UnitSystem } from '@/types/auth';
import type { CreateSetRequest, ExerciseSet, PlanExerciseTarget, WorkoutSession } from '@/types/workout';
import { parseDecimalVi } from '@/utils/format';
import { lbToKg } from '@/utils/units';

/** ACSM 2026 (`AGENT_RESOURCES.md` §2): "2–3 set/bài"; dùng khi bài không có mục tiêu (spec §6 ý 7). */
export const DEFAULT_SET_COUNT = 3;
/** Số buổi `completed` gần nhất dùng để tìm "Lần trước" (spec §6 ý 7, Q3). */
export const PREVIOUS_LOOKBACK = 5;
/** Hằng số giao diện của màn sẵn sàng (ảnh 09), không phải số liệu tập luyện (spec §6 ý 7, Q5). */
export const READY_SECONDS = 10;

// Giới hạn theo CreateExerciseSetRequest; rep và giây phía client yêu cầu ≥ 1 (spec §6 ý 8).
const MAX_REPS = 1000;
const MAX_WEIGHT_KG = 1000;
const MAX_DURATION_SECONDS = 86400;
const INTEGER_PATTERN = /^\d+$/;

export const REPS_ERROR = 'Số rep phải là số nguyên từ 1 đến 1000';
export const WEIGHT_ERROR = 'Mức tạ phải từ 0 đến 1000 kg';
export const DURATION_ERROR = 'Số giây phải là số nguyên từ 1 đến 86400';

export type SetRow = { set_no: number; logged: ExerciseSet | null; previous: ExerciseSet | null };

export type BuildSetRowsInput = {
  targetSets: number | null | undefined;
  logged: ExerciseSet[];
  previous: ExerciseSet[];
  extraRows?: number;
};

export type SetPrefill = { reps: number | null; weight_kg: number | null; duration_seconds: number | null };

export type SetInput = {
  reps?: string;
  weight?: string;
  duration?: string;
  isDuration?: boolean;
  unit?: UnitSystem | null;
};

export type ParsedSetInput = { body: CreateSetRequest } | { error: string };

export type PendingSet = { exerciseIndex: number; set_no: number };

function bySetNo(sets: ExerciseSet[]): ExerciseSet[] {
  return [...sets].sort((a, b) => a.set_no - b.set_no);
}

/** Hàng thứ i lấy hiệp thứ i (theo `set_no` tăng dần) của hôm nay và của lần trước. */
export function buildSetRows({ targetSets, logged, previous, extraRows = 0 }: BuildSetRowsInput): SetRow[] {
  const todaySets = bySetNo(logged);
  const previousSets = bySetNo(previous);
  const count = Math.max(targetSets ?? DEFAULT_SET_COUNT, todaySets.length) + extraRows;
  return Array.from({ length: count }, (_, i) => ({
    set_no: i + 1,
    logged: todaySets[i] ?? null,
    previous: previousSets[i] ?? null,
  }));
}

export function isDurationTarget(target: PlanExerciseTarget | null | undefined): boolean {
  return target?.target_duration_seconds != null && target.target_reps_min == null;
}

/** Giá trị đầu tiên khác `null`/`undefined` (như chuỗi `??`), không có thì `null`. */
function firstValue(...values: (number | null | undefined)[]): number | null {
  return values.find((value) => value != null) ?? null;
}

/** Ưu tiên số của lần trước, rồi mới đến mục tiêu; không có thì để trống (không bịa số, spec §6 ý 7). */
export function prefillFor(row: SetRow, target: PlanExerciseTarget | null | undefined): SetPrefill {
  const { previous } = row;
  return {
    reps: firstValue(previous?.reps, target?.target_reps_max, target?.target_reps_min),
    weight_kg: firstValue(previous?.weight_kg, target?.target_weight_kg),
    duration_seconds: firstValue(previous?.duration_seconds, target?.target_duration_seconds),
  };
}

function parseInteger(text: string | undefined, max: number): number | null {
  const normalized = (text ?? '').trim();
  if (!INTEGER_PATTERN.test(normalized)) return null;
  const value = Number(normalized);
  return value >= 1 && value <= max ? value : null;
}

/** `undefined` = ô trống (không gửi `weight_kg`); `null` = giá trị sai. */
function parseWeightKg(text: string | undefined, unit: UnitSystem | null | undefined): number | undefined | null {
  const normalized = (text ?? '').trim();
  if (normalized === '') return undefined;
  const value = parseDecimalVi(normalized);
  if (value === null) return null;
  const kg = Math.round((unit === 'imperial' ? lbToKg(value) : value) * 100) / 100;
  return kg >= 0 && kg <= MAX_WEIGHT_KG ? kg : null;
}

export function parseSetInput({ reps, weight, duration, isDuration, unit }: SetInput): ParsedSetInput {
  if (isDuration) {
    const seconds = parseInteger(duration, MAX_DURATION_SECONDS);
    if (seconds === null) return { error: DURATION_ERROR };
    return { body: { set_type: 'working', duration_seconds: seconds, source: 'manual' } };
  }
  const repCount = parseInteger(reps, MAX_REPS);
  if (repCount === null) return { error: REPS_ERROR };
  const weightKg = parseWeightKg(weight, unit);
  if (weightKg === null) return { error: WEIGHT_ERROR };
  const body: CreateSetRequest = { set_type: 'working', reps: repCount, source: 'manual' };
  if (weightKg !== undefined) body.weight_kg = weightKg;
  return { body };
}

export function countPendingSets(rowsByExercise: SetRow[][]): number {
  return rowsByExercise.reduce((total, rows) => total + rows.filter((row) => row.logged === null).length, 0);
}

/** Tìm từ bài `fromIndex` trở đi rồi quay vòng từ bài 0; lấy hàng chưa ghi đầu tiên. */
export function nextPending(rowsByExercise: SetRow[][], fromIndex: number): PendingSet | null {
  const total = rowsByExercise.length;
  for (let step = 0; step < total; step += 1) {
    const exerciseIndex = (fromIndex + step) % total;
    const pending = rowsByExercise[exerciseIndex]?.find((row) => row.logged === null);
    if (pending) return { exerciseIndex, set_no: pending.set_no };
  }
  return null;
}

function setsOfExercise(session: WorkoutSession, exerciseId: number): ExerciseSet[] | null {
  const match = session.exercises
    .filter((item) => item.exercise.id === exerciseId && item.sets.length > 0)
    .sort((a, b) => a.order_no - b.order_no)[0];
  return match ? match.sets : null;
}

/** Hiệp của bài trong buổi `completed` gần nhất (theo `started_at`), bỏ buổi đang tập. */
export function findPreviousSets(sessions: WorkoutSession[], exerciseId: number, currentSessionId: string): ExerciseSet[] {
  const candidates = sessions
    .filter((session) => session.id !== currentSessionId && session.status === 'completed')
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  for (const session of candidates) {
    const sets = setsOfExercise(session, exerciseId);
    if (sets) return bySetNo(sets);
  }
  return [];
}

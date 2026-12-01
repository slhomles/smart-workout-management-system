/** Các hàm thuần cho giáo án mẫu: parse trạng thái, validate bài tập, dựng payload và diff PATCH. */
import {
  PLAN_TEMPLATE_STATUSES,
  type PlanDayFormValue,
  type PlanDayInput,
  type PlanExerciseDetail,
  type PlanExerciseFormValue,
  type PlanExerciseInput,
  type PlanTemplateCreate,
  type PlanTemplateDetail,
  type PlanTemplateFormValues,
  type PlanTemplateStatus,
  type PlanTemplateUpdate,
} from './types';

const TEMPO_KEYS = [
  'tempo_eccentric_s',
  'tempo_pause_bottom_s',
  'tempo_concentric_s',
  'tempo_pause_top_s',
] as const;

const OPTIONAL_NUMERIC_EXERCISE_KEYS = [
  'target_reps_min',
  'target_reps_max',
  'target_duration_seconds',
  'target_weight_kg',
  'target_rpe',
  'rest_seconds',
  ...TEMPO_KEYS,
] as const;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function normalizeOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parsePlanStatus(raw: string | null | undefined): PlanTemplateStatus {
  if (typeof raw === 'string' && (PLAN_TEMPLATE_STATUSES as readonly string[]).includes(raw)) {
    return raw as PlanTemplateStatus;
  }
  return 'active';
}

function hasPartialTempo(ex: PlanExerciseFormValue): boolean {
  const filledCount = TEMPO_KEYS.filter((key) => isFiniteNumber(ex[key])).length;
  return filledCount !== 0 && filledCount !== TEMPO_KEYS.length;
}

export function validatePlanExercise(ex: PlanExerciseFormValue): string | null {
  const hasRepsMin = isFiniteNumber(ex.target_reps_min);
  const hasDuration = isFiniteNumber(ex.target_duration_seconds);

  if (!hasRepsMin && !hasDuration) {
    return 'Cần nhập rep tối thiểu hoặc thời gian mỗi hiệp.';
  }
  if (hasRepsMin && isFiniteNumber(ex.target_reps_max) && ex.target_reps_max < ex.target_reps_min!) {
    return 'Rep tối đa phải lớn hơn hoặc bằng rep tối thiểu.';
  }
  if (hasPartialTempo(ex)) {
    return 'Tempo phải nhập đủ cả 4 pha hoặc bỏ trống cả 4.';
  }
  return null;
}

function cleanPlanExercise(ex: PlanExerciseFormValue): PlanExerciseInput {
  const result: PlanExerciseInput = {
    exercise_id: ex.exercise_id as number,
    target_sets: ex.target_sets as number,
  };
  for (const key of OPTIONAL_NUMERIC_EXERCISE_KEYS) {
    const val = ex[key];
    if (isFiniteNumber(val)) {
      result[key] = val;
    }
  }
  const notes = normalizeOptionalText(ex.notes);
  if (notes) {
    result.notes = notes;
  }
  return result;
}

function cleanPlanDay(day: PlanDayFormValue): PlanDayInput {
  const result: PlanDayInput = {
    name: (day.name ?? '').trim(),
    exercises: (day.exercises ?? []).map(cleanPlanExercise),
  };
  const notes = normalizeOptionalText(day.notes);
  if (notes) {
    result.notes = notes;
  }
  return result;
}

export function buildPlanTemplatePayload(values: PlanTemplateFormValues): PlanTemplateCreate {
  const payload: PlanTemplateCreate = {
    name: values.name.trim(),
    status: values.status ?? 'draft',
    days: values.days.map(cleanPlanDay),
  };
  const description = normalizeOptionalText(values.description);
  if (description) payload.description = description;
  if (isFiniteNumber(values.goal_type_id)) payload.goal_type_id = values.goal_type_id;
  if (isFiniteNumber(values.difficulty_level_id)) {
    payload.difficulty_level_id = values.difficulty_level_id;
  }
  if (isFiniteNumber(values.duration_weeks)) payload.duration_weeks = values.duration_weeks;
  return payload;
}

function exerciseDetailToFormValue(ex: PlanExerciseDetail): PlanExerciseFormValue {
  return {
    exercise_id: ex.exercise.id,
    target_sets: ex.target_sets,
    target_reps_min: ex.target_reps_min,
    target_reps_max: ex.target_reps_max,
    target_duration_seconds: ex.target_duration_seconds,
    target_weight_kg: ex.target_weight_kg,
    target_rpe: ex.target_rpe,
    rest_seconds: ex.rest_seconds,
    tempo_eccentric_s: ex.tempo_eccentric_s,
    tempo_pause_bottom_s: ex.tempo_pause_bottom_s,
    tempo_concentric_s: ex.tempo_concentric_s,
    tempo_pause_top_s: ex.tempo_pause_top_s,
    notes: ex.notes,
  };
}

export function planDetailToFormValues(detail: PlanTemplateDetail): PlanTemplateFormValues {
  return {
    name: detail.name,
    description: detail.description,
    goal_type_id: detail.goal_type_id,
    difficulty_level_id: detail.difficulty?.id ?? null,
    duration_weeks: detail.duration_weeks,
    status: detail.status,
    days: detail.days.map((day) => ({
      name: day.name,
      notes: day.notes,
      exercises: day.exercises.map(exerciseDetailToFormValue),
    })),
  };
}

function toNullableNumber(value: number | null | undefined): number | null {
  return isFiniteNumber(value) ? value : null;
}

function diffPlanNumericMeta(
  patch: PlanTemplateUpdate,
  initial: PlanTemplateDetail,
  values: PlanTemplateFormValues,
): void {
  const nextGoal = toNullableNumber(values.goal_type_id);
  if (nextGoal !== initial.goal_type_id) patch.goal_type_id = nextGoal;

  const nextDiff = toNullableNumber(values.difficulty_level_id);
  const initialDiff = initial.difficulty ? initial.difficulty.id : null;
  if (nextDiff !== initialDiff) patch.difficulty_level_id = nextDiff;

  const nextWeeks = toNullableNumber(values.duration_weeks);
  if (nextWeeks !== initial.duration_weeks) patch.duration_weeks = nextWeeks;
}

function diffPlanMetadata(
  initial: PlanTemplateDetail,
  values: PlanTemplateFormValues,
): PlanTemplateUpdate {
  const patch: PlanTemplateUpdate = {};
  const nextName = values.name.trim();
  if (nextName !== initial.name) patch.name = nextName;

  const nextDesc = normalizeOptionalText(values.description);
  if (nextDesc !== initial.description) patch.description = nextDesc;

  const nextStatus = values.status ?? initial.status;
  if (nextStatus !== initial.status) patch.status = nextStatus;

  diffPlanNumericMeta(patch, initial, values);
  return patch;
}

export function diffPlanTemplate(
  initial: PlanTemplateDetail,
  values: PlanTemplateFormValues,
): PlanTemplateUpdate | null {
  const patch = diffPlanMetadata(initial, values);
  const initialDays = planDetailToFormValues(initial).days.map(cleanPlanDay);
  const nextDays = values.days.map(cleanPlanDay);

  if (JSON.stringify(initialDays) !== JSON.stringify(nextDays)) {
    patch.days = nextDays;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Helper thuần cho trang tạo/sửa giáo án mẫu: khởi tạo form, nhãn bài tập và ánh xạ lỗi API. */
import type { FormInstance } from 'antd';
import { getErrorCode, getErrorDetails, getErrorMessage } from '@/services/api/errors';
import {
  DIFFICULTY_LEVELS,
  EXERCISE_NOT_FOUND_MESSAGE,
  notFoundMessage,
  PERMISSION_DENIED_MESSAGE,
  PLAN_TEMPLATE_CONFLICT_MESSAGE,
} from '../constants';
import type {
  AntdNamePath,
  Difficulty,
  PlanDayFormValue,
  PlanExerciseFormValue,
  PlanTemplateDetail,
  PlanTemplateFormValues,
} from '../types';
import { fieldPathFromApi } from '../utils';

const TOP_LEVEL_FIELDS = new Set([
  'name',
  'description',
  'goal_type_id',
  'difficulty_level_id',
  'duration_weeks',
  'status',
]);

const DAY_FIELDS = new Set(['name', 'notes']);

const EXERCISE_FIELDS = new Set([
  'exercise_id',
  'target_sets',
  'target_reps_min',
  'target_reps_max',
  'target_duration_seconds',
  'target_weight_kg',
  'target_rpe',
  'rest_seconds',
  'tempo_eccentric_s',
  'tempo_pause_bottom_s',
  'tempo_concentric_s',
  'tempo_pause_top_s',
  'notes',
]);

export function createEmptyExercise(): PlanExerciseFormValue {
  return {};
}

export function createEmptyDay(): PlanDayFormValue {
  return { name: '', notes: '', exercises: [createEmptyExercise()] };
}

export function createInitialPlanFormValues(): PlanTemplateFormValues {
  return {
    name: '',
    description: '',
    goal_type_id: undefined,
    difficulty_level_id: undefined,
    duration_weeks: undefined,
    status: 'draft',
    days: [createEmptyDay()],
  };
}

export function extractKnownExerciseLabels(detail?: PlanTemplateDetail): Map<number, string> {
  const labels = new Map<number, string>();
  if (!detail) return labels;
  for (const day of detail.days) {
    for (const item of day.exercises) {
      labels.set(item.exercise.id, item.exercise.name);
    }
  }
  return labels;
}

export function buildDifficultyOptions(extraDifficulty?: Difficulty | null) {
  const levels = [...DIFFICULTY_LEVELS];
  if (extraDifficulty && !levels.some((item) => item.id === extraDifficulty.id)) {
    levels.push(extraDifficulty);
  }
  return levels.map((item) => ({ value: item.id, label: item.name }));
}

function isMappedDayField(path: AntdNamePath, days: readonly PlanDayFormValue[]): boolean {
  const [, dayIdx, field] = path;
  return (
    path[0] === 'days' &&
    typeof dayIdx === 'number' &&
    dayIdx < days.length &&
    typeof field === 'string' &&
    DAY_FIELDS.has(field)
  );
}

function isMappedExerciseField(path: AntdNamePath, days: readonly PlanDayFormValue[]): boolean {
  const [, dayIdx, group, exIdx, field] = path;
  if (path[0] !== 'days' || typeof dayIdx !== 'number' || group !== 'exercises') return false;
  if (typeof exIdx !== 'number' || typeof field !== 'string') return false;
  const dayExercises = days[dayIdx]?.exercises ?? [];
  return exIdx < dayExercises.length && EXERCISE_FIELDS.has(field);
}

function isMappedFieldPath(path: AntdNamePath, days: readonly PlanDayFormValue[]): boolean {
  if (path.length === 1) return typeof path[0] === 'string' && TOP_LEVEL_FIELDS.has(path[0]);
  if (path.length === 3) return isMappedDayField(path, days);
  if (path.length === 5) return isMappedExerciseField(path, days);
  return false;
}

type PlanFieldData = Parameters<FormInstance<PlanTemplateFormValues>['setFields']>[0][number];

function collectPlanValidationErrors(
  form: FormInstance<PlanTemplateFormValues>,
  err: unknown,
): { fieldErrors: Array<{ name: AntdNamePath; errors: string[] }>; unmapped: string[] } {
  const days = (form.getFieldValue('days') ?? []) as PlanDayFormValue[];
  const grouped = new Map<string, { name: AntdNamePath; errors: string[] }>();
  const unmapped: string[] = [];

  for (const detail of getErrorDetails(err)) {
    if (!detail.field) {
      if (detail.message) unmapped.push(detail.message);
      continue;
    }
    const path = fieldPathFromApi(detail.field);
    if (!isMappedFieldPath(path, days)) {
      unmapped.push(detail.message);
      continue;
    }
    const key = path.join('.');
    const existing = grouped.get(key);
    if (existing) {
      existing.errors.push(detail.message);
    } else {
      grouped.set(key, { name: path, errors: [detail.message] });
    }
  }
  return { fieldErrors: Array.from(grouped.values()), unmapped };
}

export function focusPlanField(
  form: FormInstance<PlanTemplateFormValues>,
  namePath: AntdNamePath | undefined,
): void {
  if (!namePath?.length) return;
  form.scrollToField(namePath as PlanFieldData['name']);
  const instance = form.getFieldInstance(namePath as PlanFieldData['name']) as
    | { focus?: () => void }
    | undefined;
  instance?.focus?.();
}

export function applyPlanValidationErrors(
  form: FormInstance<PlanTemplateFormValues>,
  err: unknown,
): string | null {
  const { fieldErrors, unmapped } = collectPlanValidationErrors(form, err);
  if (fieldErrors.length > 0) {
    form.setFields(
      fieldErrors.map((item) => ({
        name: item.name as PlanFieldData['name'],
        errors: item.errors,
      })),
    );
    focusPlanField(form, fieldErrors[0].name);
  }
  if (unmapped.length > 0) return unmapped.join('; ');
  return fieldErrors.length === 0 ? getErrorMessage(err) : null;
}

export function resolvePlanSubmitError(
  form: FormInstance<PlanTemplateFormValues>,
  err: unknown,
): string | null {
  const code = getErrorCode(err);
  if (code === 'validation_error') return applyPlanValidationErrors(form, err);
  if (code === 'conflict') return PLAN_TEMPLATE_CONFLICT_MESSAGE;
  if (code === 'exercise_not_found') return EXERCISE_NOT_FOUND_MESSAGE;
  if (code === 'not_found') return notFoundMessage('Giáo án mẫu');
  if (code === 'permission_denied') return PERMISSION_DENIED_MESSAGE;
  return getErrorMessage(err);
}

export function resolvePlanDeleteError(err: unknown): string {
  const code = getErrorCode(err);
  if (code === 'not_found') return notFoundMessage('Giáo án mẫu');
  if (code === 'permission_denied') return PERMISSION_DENIED_MESSAGE;
  return getErrorMessage(err);
}

/** Các validator phía client cho biểu mẫu giáo án mẫu (thông tin chung, buổi tập và bài tập). */
import type { FormInstance, RuleObject } from 'antd/es/form';
import { isFiniteNumber } from '../plan-utils';
import type { PlanExerciseFormValue, PlanTemplateFormValues } from '../types';

const MAX_PLAN_NAME_LEN = 150;
const MAX_DAY_NAME_LEN = 100;
const MAX_NOTE_LEN = 500;
const MAX_DAYS = 31;
const MAX_EXERCISES_PER_DAY = 30;
const TEMPO_FIELDS = [
  'tempo_eccentric_s',
  'tempo_pause_bottom_s',
  'tempo_concentric_s',
  'tempo_pause_top_s',
] as const;

export function validateTrimmedRequired(label: string, maxLen: number) {
  return (_rule: RuleObject, value: unknown): Promise<void> => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed.length === 0) {
      return Promise.reject(new Error(`Vui lòng nhập ${label.toLowerCase()}`));
    }
    if (trimmed.length > maxLen) {
      return Promise.reject(new Error(`${label} tối đa ${maxLen} ký tự`));
    }
    return Promise.resolve();
  };
}

export const validatePlanName = validateTrimmedRequired('Tên giáo án mẫu', MAX_PLAN_NAME_LEN);
export const validateDayName = validateTrimmedRequired('Tên buổi', MAX_DAY_NAME_LEN);

export function validateOptionalIntRange(label: string, min: number, max: number) {
  return (_rule: RuleObject, value: unknown): Promise<void> => {
    if (value === null || value === undefined || value === '') return Promise.resolve();
    if (!isFiniteNumber(value) || !Number.isInteger(value) || value < min || value > max) {
      return Promise.reject(new Error(`${label} phải là số nguyên từ ${min} đến ${max}`));
    }
    return Promise.resolve();
  };
}

export function validateOptionalNumberRange(label: string, min: number, max: number) {
  return (_rule: RuleObject, value: unknown): Promise<void> => {
    if (value === null || value === undefined || value === '') return Promise.resolve();
    if (!isFiniteNumber(value) || value < min || value > max) {
      return Promise.reject(new Error(`${label} phải từ ${min} đến ${max}`));
    }
    return Promise.resolve();
  };
}

export function validateRequiredSets(_rule: RuleObject, value: unknown): Promise<void> {
  if (value === null || value === undefined || value === '') {
    return Promise.reject(new Error('Vui lòng nhập số hiệp'));
  }
  if (!isFiniteNumber(value) || !Number.isInteger(value) || value < 1 || value > 20) {
    return Promise.reject(new Error('Số hiệp phải là số nguyên từ 1 đến 20'));
  }
  return Promise.resolve();
}

export function validateOptionalNote(_rule: RuleObject, value: unknown): Promise<void> {
  if (typeof value === 'string' && value.trim().length > MAX_NOTE_LEN) {
    return Promise.reject(new Error(`Ghi chú tối đa ${MAX_NOTE_LEN} ký tự`));
  }
  return Promise.resolve();
}

export function validateDaysList(_rule: RuleObject, value: unknown): Promise<void> {
  if (!Array.isArray(value) || value.length < 1) {
    return Promise.reject(new Error('Giáo án mẫu phải có ít nhất 1 buổi tập'));
  }
  if (value.length > MAX_DAYS) {
    return Promise.reject(new Error(`Giáo án mẫu tối đa ${MAX_DAYS} buổi tập`));
  }
  return Promise.resolve();
}

export function validateDayExercises(_rule: RuleObject, value: unknown): Promise<void> {
  if (!Array.isArray(value) || value.length < 1) {
    return Promise.reject(new Error('Mỗi buổi tập phải có ít nhất 1 bài tập'));
  }
  if (value.length > MAX_EXERCISES_PER_DAY) {
    return Promise.reject(new Error(`Mỗi buổi tập tối đa ${MAX_EXERCISES_PER_DAY} bài tập`));
  }
  return Promise.resolve();
}

function getExerciseValue(
  form: FormInstance<PlanTemplateFormValues>,
  dayFieldName: number,
  exFieldName: number,
): PlanExerciseFormValue {
  return (form.getFieldValue(['days', dayFieldName, 'exercises', exFieldName]) ??
    {}) as PlanExerciseFormValue;
}

export function validateRepsOrDuration(
  form: FormInstance<PlanTemplateFormValues>,
  dayFieldName: number,
  exFieldName: number,
) {
  return (): Promise<void> => {
    const ex = getExerciseValue(form, dayFieldName, exFieldName);
    if (!isFiniteNumber(ex.target_reps_min) && !isFiniteNumber(ex.target_duration_seconds)) {
      return Promise.reject(new Error('Cần nhập rep tối thiểu hoặc thời gian mỗi hiệp.'));
    }
    return Promise.resolve();
  };
}

export function validateRepsMaxVsMin(
  form: FormInstance<PlanTemplateFormValues>,
  dayFieldName: number,
  exFieldName: number,
) {
  return (): Promise<void> => {
    const ex = getExerciseValue(form, dayFieldName, exFieldName);
    if (
      isFiniteNumber(ex.target_reps_min) &&
      isFiniteNumber(ex.target_reps_max) &&
      ex.target_reps_max < ex.target_reps_min
    ) {
      return Promise.reject(new Error('Rep tối đa phải lớn hơn hoặc bằng rep tối thiểu.'));
    }
    return Promise.resolve();
  };
}

export function formatDecimalComma(value: string | number | undefined): string {
  if (value === undefined || value === null) return '';
  return String(value).replace('.', ',');
}

export function parseDecimalComma(displayValue: string | undefined): string {
  return (displayValue ?? '').replace(',', '.');
}

export const EXERCISE_FIELD_RULES = {
  exercise: [{ required: true, message: 'Vui lòng chọn bài tập' }],
  sets: [{ validator: validateRequiredSets }],
  reps: [{ validator: validateOptionalIntRange('Số rep', 1, 100) }],
  duration: [{ validator: validateOptionalIntRange('Thời gian mỗi hiệp', 1, 7200) }],
  weight: [{ validator: validateOptionalNumberRange('Mức tạ', 0, 1000) }],
  rpe: [{ validator: validateOptionalNumberRange('RPE', 1, 10) }],
  rest: [{ validator: validateOptionalIntRange('Thời gian nghỉ', 0, 900) }],
  tempo: [{ validator: validateOptionalIntRange('Pha tempo', 0, 20) }],
  note: [{ validator: validateOptionalNote }],
};

export function validateTempoGroup(
  form: FormInstance<PlanTemplateFormValues>,
  dayFieldName: number,
  exFieldName: number,
) {
  return (): Promise<void> => {
    const ex = getExerciseValue(form, dayFieldName, exFieldName);
    const filled = TEMPO_FIELDS.filter((key) => isFiniteNumber(ex[key])).length;
    if (filled !== 0 && filled !== TEMPO_FIELDS.length) {
      return Promise.reject(new Error('Tempo phải nhập đủ cả 4 pha hoặc bỏ trống cả 4.'));
    }
    return Promise.resolve();
  };
}

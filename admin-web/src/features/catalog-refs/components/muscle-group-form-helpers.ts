/** Helper thuần cho form nhóm cơ: giá trị mặc định, tuỳ chọn vùng cơ thể và ánh xạ lỗi API. */
import type { FormInstance } from 'antd';
import {
  getErrorCode,
  getErrorDetails,
  getErrorMessage,
  toAntdFieldErrors,
} from '@/services/api/errors';
import {
  BODY_REGIONS,
  DEFAULT_DISPLAY_ORDER,
  DEFAULT_RECOVERY_HOURS,
  MUSCLE_GROUP_CONFLICT_MESSAGE,
  notFoundMessage,
  PERMISSION_DENIED_MESSAGE,
} from '../constants';
import type { MuscleGroupAdmin, MuscleGroupFormValues } from '../types';

export type MuscleGroupFieldName = keyof MuscleGroupFormValues;

const FIELD_MAP: Readonly<Record<string, MuscleGroupFieldName>> = {
  code: 'code',
  name: 'name',
  name_en: 'name_en',
  body_region_id: 'body_region_id',
  parent_id: 'parent_id',
  heatmap_region_key: 'heatmap_region_key',
  base_recovery_hours: 'base_recovery_hours',
  display_order: 'display_order',
  description: 'description',
};

export const EMPTY_MUSCLE_GROUP_FORM_VALUES: Partial<MuscleGroupFormValues> = {
  code: '',
  name: '',
  name_en: '',
  node_type: 'root',
  body_region_id: undefined,
  parent_id: undefined,
  heatmap_region_key: '',
  base_recovery_hours: DEFAULT_RECOVERY_HOURS,
  display_order: DEFAULT_DISPLAY_ORDER,
  description: '',
};

function isFieldVisibleForNodeType(
  field: MuscleGroupFieldName,
  form: FormInstance<MuscleGroupFormValues>,
): boolean {
  const isChild = form.getFieldValue('node_type') === 'child';
  if (field === 'parent_id') return isChild;
  if (field === 'body_region_id') return !isChild;
  return true;
}

function collectValidationErrors(
  form: FormInstance<MuscleGroupFormValues>,
  err: unknown,
): { fieldErrors: Array<{ name: MuscleGroupFieldName; errors: string[] }>; unmapped: string[] } {
  const grouped = new Map<MuscleGroupFieldName, string[]>();
  const unmapped: string[] = [];

  for (const item of toAntdFieldErrors(err)) {
    const target = FIELD_MAP[item.name] ?? null;
    if (!target || !isFieldVisibleForNodeType(target, form)) {
      unmapped.push(...item.errors);
      continue;
    }
    const existing = grouped.get(target);
    grouped.set(target, existing ? [...existing, ...item.errors] : [...item.errors]);
  }

  for (const detail of getErrorDetails(err)) {
    if (!detail.field && detail.message) {
      unmapped.push(detail.message);
    }
  }

  const fieldErrors = Array.from(grouped, ([name, errors]) => ({ name, errors }));
  return { fieldErrors, unmapped };
}

export function applyMuscleGroupValidationErrors(
  form: FormInstance<MuscleGroupFormValues>,
  err: unknown,
): string | null {
  const { fieldErrors, unmapped } = collectValidationErrors(form, err);
  if (fieldErrors.length > 0) {
    form.setFields(fieldErrors);
    form.scrollToField(fieldErrors[0].name);
  }
  if (unmapped.length > 0) return unmapped.join(' ');
  return fieldErrors.length === 0 ? getErrorMessage(err) : null;
}

export function buildBodyRegionOptions(detail?: MuscleGroupAdmin) {
  const base = BODY_REGIONS.map((item) => ({ value: item.id, label: item.name }));
  if (!detail?.body_region) return base;
  const region = detail.body_region;
  const hasExisting = BODY_REGIONS.some((item) => item.id === region.id);
  return hasExisting ? base : [...base, { value: region.id, label: region.name }];
}

export function resolveMuscleGroupSubmitError(
  form: FormInstance<MuscleGroupFormValues>,
  err: unknown,
  onNotFound: (message: string) => void,
): string | null {
  const code = getErrorCode(err);
  if (code === 'validation_error') return applyMuscleGroupValidationErrors(form, err);
  if (code === 'conflict') return MUSCLE_GROUP_CONFLICT_MESSAGE;
  if (code === 'not_found') {
    onNotFound(notFoundMessage('Nhóm cơ'));
    return null;
  }
  if (code === 'permission_denied') return PERMISSION_DENIED_MESSAGE;
  return getErrorMessage(err);
}

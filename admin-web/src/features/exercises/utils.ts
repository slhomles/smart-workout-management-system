/** Các hàm thuần cho danh sách, bộ lọc URL, nhóm cơ, media, slug, lỗi form và payload bài tập. */
import type { ApiErrorDetail } from '@/services/api/errors';
import {
  ALLOWED_MEDIA_EXTENSIONS, ALLOWED_MEDIA_MIME_TYPES, CONTENT_STATUS_LABELS,
  EXERCISE_CATEGORY_LABELS, EXERCISE_EDITOR_TABS, EXERCISE_LIST_LIMIT, FORCE_TYPE_LABELS,
  JOINT_TYPE_LABELS, MAX_MEDIA_SIZE_BYTES, MECHANIC_TYPE_LABELS, MEDIA_ROLE_LABELS,
  MUSCLE_ROLE_LABELS, SLUG_MAX_LENGTH,
} from './constants';
import {
  CONTENT_STATUSES,
  type AntdNamePath, type ContentStatus, type ExerciseCreate, type ExerciseEditorTabKey,
  type ExerciseFormMistakeValue, type ExerciseFormValues, type ExerciseListFilters,
  type ExerciseListParams, type ExerciseMistakeInput, type ExerciseUpdate,
  type ExerciseUploadMediaRole, type FlatMuscleGroupOption, type MuscleGroupResponse,
  type NestedAntdFieldError,
} from './types';

export interface ExerciseListParamsInput {
  status?: string | null;
  q?: string | null;
  muscle_group_id?: number[];
  available_equipment_id?: number[];
  cursor?: string | null;
  limit?: number;
}

export interface MediaFileLike { name: string; type: string; size: number; }
export type MediaValidationResult = { valid: true } | { valid: false; error: string };
export interface MappedValidationErrors {
  fieldErrors: NestedAntdFieldError[];
  firstErrorTab: ExerciseEditorTabKey | null;
  generalMessages: string[];
}

type SubResourcePayload = Required<
  Pick<ExerciseUpdate, 'muscles' | 'equipment' | 'instructions' | 'mistakes' | 'alternatives'>
>;

const POSITIVE_INT_PATTERN = /^\d+$/;
const FIELD_ROOT_TO_TAB: Readonly<Record<string, ExerciseEditorTabKey>> = {
  muscles: EXERCISE_EDITOR_TABS.MUSCLES,
  equipment: EXERCISE_EDITOR_TABS.EQUIPMENT,
  instructions: EXERCISE_EDITOR_TABS.INSTRUCTIONS,
  mistakes: EXERCISE_EDITOR_TABS.MISTAKES,
  alternatives: EXERCISE_EDITOR_TABS.ALTERNATIVES,
  media: EXERCISE_EDITOR_TABS.MEDIA,
};
const SUB_RESOURCE_KEYS = [
  'muscles', 'equipment', 'instructions', 'mistakes', 'alternatives',
] as const;

function sanitizePositiveIds(ids: readonly number[] | undefined): number[] {
  if (!ids) return [];
  const seen = new Set<number>();
  const result: number[] = [];
  for (const id of ids) {
    if (Number.isSafeInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function parsePositiveIntParams(searchParams: URLSearchParams, key: string): number[] {
  return sanitizePositiveIds(
    searchParams.getAll(key).filter((raw) => POSITIVE_INT_PATTERN.test(raw)).map(Number),
  );
}

function lookupLabel<T extends string>(map: Readonly<Record<T, string>>, value: string): string {
  return Object.hasOwn(map, value) ? map[value as T] : value;
}

function toOptionalTrimmed(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getFileExtension(filename: string): string {
  const dotIndex = filename.lastIndexOf('.');
  return dotIndex >= 0 ? filename.slice(dotIndex).toLowerCase() : '';
}

export function normalizeContentStatus(value: string | null | undefined): ContentStatus {
  if (typeof value === 'string' && (CONTENT_STATUSES as readonly string[]).includes(value)) {
    return value as ContentStatus;
  }
  return 'published';
}

function buildPublishedSearchParams(
  filters: { q: string | null; muscleIds: number[]; equipmentIds: number[] },
  cursor: string | null,
  limit: number,
): ExerciseListParams {
  const params: ExerciseListParams = { limit };
  if (filters.q) params.q = filters.q;
  if (filters.muscleIds.length > 0) params.muscle_group_id = filters.muscleIds;
  if (filters.equipmentIds.length > 0) params.available_equipment_id = filters.equipmentIds;
  if (cursor) params.cursor = cursor;
  return params;
}

export function buildExerciseListParams(input: ExerciseListParamsInput): ExerciseListParams {
  const status = normalizeContentStatus(input.status);
  const limit = input.limit ?? EXERCISE_LIST_LIMIT;
  const cursor = toOptionalTrimmed(input.cursor);
  const q = toOptionalTrimmed(input.q);
  const muscleIds = sanitizePositiveIds(input.muscle_group_id);
  const equipmentIds = sanitizePositiveIds(input.available_equipment_id);
  const hasSearchFilters = Boolean(q || muscleIds.length > 0 || equipmentIds.length > 0);

  if (status === 'published' && hasSearchFilters) {
    return buildPublishedSearchParams({ q, muscleIds, equipmentIds }, cursor, limit);
  }
  const params: ExerciseListParams = { status, limit };
  if (cursor) params.cursor = cursor;
  return params;
}

export function parseExerciseListFilters(searchParams: URLSearchParams): ExerciseListFilters {
  const status = normalizeContentStatus(searchParams.get('status'));
  if (status !== 'published') {
    return { status, q: '', muscle_group_id: [], available_equipment_id: [] };
  }
  return {
    status,
    q: (searchParams.get('q') ?? '').trim(),
    muscle_group_id: parsePositiveIntParams(searchParams, 'muscle_group_id'),
    available_equipment_id: parsePositiveIntParams(searchParams, 'available_equipment_id'),
  };
}

export function buildExerciseListSearchParams(
  filters: Partial<ExerciseListFilters>,
): URLSearchParams {
  const params = new URLSearchParams();
  const status = normalizeContentStatus(filters.status);
  if (status !== 'published') {
    params.set('status', status);
    return params;
  }
  const q = toOptionalTrimmed(filters.q);
  if (q) params.set('q', q);
  for (const id of sanitizePositiveIds(filters.muscle_group_id)) {
    params.append('muscle_group_id', String(id));
  }
  for (const id of sanitizePositiveIds(filters.available_equipment_id)) {
    params.append('available_equipment_id', String(id));
  }
  return params;
}

export function flattenMuscleGroups(
  nodes: readonly MuscleGroupResponse[],
  parentName?: string,
): FlatMuscleGroupOption[] {
  const result: FlatMuscleGroupOption[] = [];
  for (const node of nodes) {
    result.push({
      id: node.id,
      code: node.code,
      name: node.name,
      label: parentName ? `${parentName} / ${node.name}` : node.name,
      parent_id: node.parent_id,
      parent_name: parentName ?? null,
    });
    if (node.children.length > 0) result.push(...flattenMuscleGroups(node.children, node.name));
  }
  return result;
}

export function validateMediaFile(
  file: MediaFileLike,
  mediaRole: ExerciseUploadMediaRole,
): MediaValidationResult {
  if (file.size <= 0) return { valid: false, error: 'Tệp media rỗng, vui lòng chọn tệp hợp lệ.' };
  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    return { valid: false, error: 'Kích thước tệp vượt quá giới hạn tối đa 10 MB.' };
  }
  const mime = file.type.trim().toLowerCase();
  const ext = getFileExtension(file.name);
  const allowedMimes = ALLOWED_MEDIA_MIME_TYPES[mediaRole];
  const allowedExts = ALLOWED_MEDIA_EXTENSIONS[mediaRole];
  const isTypeValid = mime ? allowedMimes.includes(mime) : allowedExts.includes(ext);
  const isExtValid = !ext || allowedExts.includes(ext);

  if (!isTypeValid || !isExtValid) {
    return {
      valid: false,
      error:
        mediaRole === 'gif'
          ? 'Vai trò Ảnh động GIF chỉ chấp nhận định dạng GIF (.gif).'
          : 'Chỉ chấp nhận định dạng ảnh JPEG, PNG hoặc WEBP.',
    };
  }
  return { valid: true };
}

export function slugifyExerciseName(name: string): string {
  return name
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
}

export const getContentStatusLabel = (v: string): string => lookupLabel(CONTENT_STATUS_LABELS, v);
export const getCategoryLabel = (v: string): string => lookupLabel(EXERCISE_CATEGORY_LABELS, v);
export const getMechanicLabel = (v: string): string => lookupLabel(MECHANIC_TYPE_LABELS, v);
export const getForceTypeLabel = (v: string): string => lookupLabel(FORCE_TYPE_LABELS, v);
export const getMuscleRoleLabel = (v: string): string => lookupLabel(MUSCLE_ROLE_LABELS, v);
export const getJointLabel = (v: string): string => lookupLabel(JOINT_TYPE_LABELS, v);
export const getMediaRoleLabel = (v: string): string => lookupLabel(MEDIA_ROLE_LABELS, v);

export function parseErrorFieldPath(field: string): AntdNamePath {
  const segments = field.split('.');
  if (segments.length === 1) return segments[0];
  return segments.map((seg) => (POSITIVE_INT_PATTERN.test(seg) ? Number(seg) : seg));
}

export function getTabForErrorField(field: string): ExerciseEditorTabKey {
  const root = field.split('.')[0];
  return Object.hasOwn(FIELD_ROOT_TO_TAB, root)
    ? FIELD_ROOT_TO_TAB[root]
    : EXERCISE_EDITOR_TABS.GENERAL;
}

export function mapValidationErrors(details: readonly ApiErrorDetail[]): MappedValidationErrors {
  const grouped = new Map<string, string[]>();
  const generalMessages: string[] = [];
  let firstErrorTab: ExerciseEditorTabKey | null = null;

  for (const detail of details) {
    if (!detail.field) {
      generalMessages.push(detail.message);
      continue;
    }
    firstErrorTab ??= getTabForErrorField(detail.field);
    const messages = grouped.get(detail.field) ?? [];
    messages.push(detail.message);
    grouped.set(detail.field, messages);
  }
  const fieldErrors: NestedAntdFieldError[] = Array.from(grouped, ([field, errors]) => ({
    name: parseErrorFieldPath(field),
    errors,
  }));
  return { fieldErrors, firstErrorTab, generalMessages };
}

export function buildExerciseCreatePayload(values: ExerciseFormValues): ExerciseCreate {
  return {
    slug: values.slug.trim(),
    name: values.name.trim(),
    name_en: toOptionalTrimmed(values.name_en),
    description: toOptionalTrimmed(values.description),
    difficulty_level_id: values.difficulty_level_id,
    category: values.category,
    mechanic: values.mechanic ?? null,
    force_type: values.force_type ?? null,
    is_unilateral: Boolean(values.is_unilateral),
    met_value: values.met_value ?? null,
    supports_ai_tracking: Boolean(values.supports_ai_tracking),
  };
}

export function hasAnySubResourceInput(values: ExerciseFormValues): boolean {
  return SUB_RESOURCE_KEYS.some((key) => Boolean(values[key]?.length));
}

function mapMistakeInput(item: ExerciseFormMistakeValue, idx: number): ExerciseMistakeInput {
  return {
    code: item.code.trim(),
    title: item.title.trim(),
    description: toOptionalTrimmed(item.description),
    correction_cue: toOptionalTrimmed(item.correction_cue),
    at_risk_joint: item.at_risk_joint ?? null,
    is_ai_detectable: Boolean(item.is_ai_detectable),
    display_order: item.display_order ?? idx + 1,
  };
}

function mapSubResources(values: ExerciseFormValues): SubResourcePayload {
  return {
    muscles: (values.muscles ?? []).map(({ muscle_group_id, role, activation_ratio }) => ({
      muscle_group_id, role, activation_ratio,
    })),
    equipment: (values.equipment ?? []).map(({ equipment_id, is_optional }) => ({
      equipment_id, is_optional: Boolean(is_optional),
    })),
    instructions: (values.instructions ?? []).map((step) => step.trim()),
    mistakes: (values.mistakes ?? []).map(mapMistakeInput),
    alternatives: (values.alternatives ?? []).map(({ alternative_exercise_id, note }) => ({
      alternative_exercise_id, note: toOptionalTrimmed(note),
    })),
  };
}

function omitEmptySubResources(mapped: SubResourcePayload): ExerciseUpdate {
  const result: ExerciseUpdate = {};
  for (const key of SUB_RESOURCE_KEYS) {
    if (mapped[key].length > 0) Object.assign(result, { [key]: mapped[key] });
  }
  return result;
}

export function buildExerciseUpdatePayload(
  values: ExerciseFormValues,
  options: { subResourcesOnly?: boolean } = {},
): ExerciseUpdate {
  const mapped = mapSubResources(values);
  if (options.subResourcesOnly) return omitEmptySubResources(mapped);
  return { ...buildExerciseCreatePayload(values), ...mapped };
}

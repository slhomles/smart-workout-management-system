/** Tầng gọi API cho feature catalog-refs qua Axios client chung (@/services/api/client). */
import { api } from '@/services/api/client';
import type { Page } from '@/types/api';
import { PAGE_LIMIT } from './constants';
import type {
  EquipmentAdmin,
  EquipmentCreate,
  EquipmentListParams,
  EquipmentUpdate,
  ExerciseOption,
  GoalType,
  MuscleGroup,
  MuscleGroupAdmin,
  MuscleGroupCreate,
  MuscleGroupUpdate,
  PlanTemplateCreate,
  PlanTemplateDetail,
  PlanTemplateListParams,
  PlanTemplateSummary,
  PlanTemplateUpdate,
} from './types';

function appendIfNonEmpty(params: URLSearchParams, key: string, value: string | undefined): void {
  const trimmed = value?.trim();
  if (trimmed) {
    params.set(key, trimmed);
  }
}

export async function listEquipment(
  input: EquipmentListParams = {},
): Promise<Page<EquipmentAdmin>> {
  const params = new URLSearchParams({
    include_aliases: 'true',
    limit: String(PAGE_LIMIT),
  });
  if (input.category_id !== undefined) {
    params.set('category_id', String(input.category_id));
  }
  appendIfNonEmpty(params, 'cursor', input.cursor);

  const res = await api.get<Page<EquipmentAdmin>>('/equipment', { params });
  return res.data;
}

export async function getEquipment(id: number): Promise<EquipmentAdmin> {
  const res = await api.get<EquipmentAdmin>(`/equipment/${id}`);
  return res.data;
}

export async function createEquipment(payload: EquipmentCreate): Promise<EquipmentAdmin> {
  const res = await api.post<EquipmentAdmin>('/equipment', payload);
  return res.data;
}

export async function updateEquipment(
  id: number,
  patch: EquipmentUpdate,
): Promise<EquipmentAdmin> {
  const res = await api.patch<EquipmentAdmin>(`/equipment/${id}`, patch);
  return res.data;
}

export async function deleteEquipment(id: number): Promise<void> {
  await api.delete(`/equipment/${id}`);
}

/** Endpoint cây nhóm cơ trả một trang duy nhất, không nhận limit/cursor. */
export async function listMuscleGroups(): Promise<Page<MuscleGroup>> {
  const res = await api.get<Page<MuscleGroup>>('/muscle-groups');
  return res.data;
}

export async function getMuscleGroup(id: number): Promise<MuscleGroupAdmin> {
  const res = await api.get<MuscleGroupAdmin>(`/muscle-groups/${id}`);
  return res.data;
}

export async function createMuscleGroup(payload: MuscleGroupCreate): Promise<MuscleGroupAdmin> {
  const res = await api.post<MuscleGroupAdmin>('/muscle-groups', payload);
  return res.data;
}

export async function updateMuscleGroup(
  id: number,
  patch: MuscleGroupUpdate,
): Promise<MuscleGroupAdmin> {
  const res = await api.patch<MuscleGroupAdmin>(`/muscle-groups/${id}`, patch);
  return res.data;
}

export async function deleteMuscleGroup(id: number): Promise<void> {
  await api.delete(`/muscle-groups/${id}`);
}

export async function listPlanTemplates(
  input: PlanTemplateListParams,
): Promise<Page<PlanTemplateSummary>> {
  const params = new URLSearchParams({
    status: input.status,
    limit: String(PAGE_LIMIT),
  });
  appendIfNonEmpty(params, 'cursor', input.cursor);

  const res = await api.get<Page<PlanTemplateSummary>>('/plan-templates', { params });
  return res.data;
}

export async function getPlanTemplate(id: string): Promise<PlanTemplateDetail> {
  const res = await api.get<PlanTemplateDetail>(`/plan-templates/${id}`);
  return res.data;
}

export async function createPlanTemplate(
  payload: PlanTemplateCreate,
): Promise<PlanTemplateDetail> {
  const res = await api.post<PlanTemplateDetail>('/plan-templates', payload);
  return res.data;
}

export async function updatePlanTemplate(
  id: string,
  patch: PlanTemplateUpdate,
): Promise<PlanTemplateDetail> {
  const res = await api.patch<PlanTemplateDetail>(`/plan-templates/${id}`, patch);
  return res.data;
}

export async function deletePlanTemplate(id: string): Promise<void> {
  await api.delete(`/plan-templates/${id}`);
}

export async function listGoalTypes(): Promise<Page<GoalType>> {
  const res = await api.get<Page<GoalType>>('/body/goal-types');
  return res.data;
}

export async function searchExercises(q: string): Promise<Page<ExerciseOption>> {
  const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
  appendIfNonEmpty(params, 'q', q);
  const res = await api.get<Page<ExerciseOption>>('/exercises', { params });
  return res.data;
}

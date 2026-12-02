/** Hooks TanStack Query cho quản trị thiết bị, nhóm cơ và giáo án mẫu (catalog-refs). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Page } from '@/types/api';
import {
  createEquipment,
  createMuscleGroup,
  createPlanTemplate,
  deleteEquipment,
  deleteMuscleGroup,
  deletePlanTemplate,
  getEquipment,
  getMuscleGroup,
  getPlanTemplate,
  listEquipment,
  listGoalTypes,
  listMuscleGroups,
  listPlanTemplates,
  searchExercises,
  updateEquipment,
  updateMuscleGroup,
  updatePlanTemplate,
} from './api';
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

const REFERENCE_STALE_TIME_MS = 5 * 60 * 1000;

export const catalogRefsKeys = {
  all: ['catalog-refs'] as const,
  equipmentLists: () => [...catalogRefsKeys.all, 'equipment', 'list'] as const,
  equipmentList: (params: EquipmentListParams) =>
    [...catalogRefsKeys.equipmentLists(), params] as const,
  equipmentDetails: () => [...catalogRefsKeys.all, 'equipment', 'detail'] as const,
  equipmentDetail: (id: number) => [...catalogRefsKeys.equipmentDetails(), id] as const,
  muscleGroups: () => [...catalogRefsKeys.all, 'muscle-groups', 'tree'] as const,
  muscleGroupDetails: () => [...catalogRefsKeys.all, 'muscle-groups', 'detail'] as const,
  muscleGroupDetail: (id: number) => [...catalogRefsKeys.muscleGroupDetails(), id] as const,
  planTemplateLists: () => [...catalogRefsKeys.all, 'plan-templates', 'list'] as const,
  planTemplateList: (params: PlanTemplateListParams) =>
    [...catalogRefsKeys.planTemplateLists(), params] as const,
  planTemplateDetails: () => [...catalogRefsKeys.all, 'plan-templates', 'detail'] as const,
  planTemplateDetail: (id: string) => [...catalogRefsKeys.planTemplateDetails(), id] as const,
  goalTypes: () => [...catalogRefsKeys.all, 'goal-types'] as const,
  exerciseSearch: (q: string) => [...catalogRefsKeys.all, 'exercises', 'search', q] as const,
};

function isPositiveInt(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// --- Thiết bị ---
export function useEquipmentList(params: EquipmentListParams, enabled = true) {
  return useQuery<Page<EquipmentAdmin>>({
    queryKey: catalogRefsKeys.equipmentList(params),
    queryFn: () => listEquipment(params),
    enabled,
  });
}

export function useEquipmentDetail(id: number | null | undefined) {
  const isValid = isPositiveInt(id);
  return useQuery<EquipmentAdmin>({
    queryKey: catalogRefsKeys.equipmentDetail(isValid ? id : 0),
    queryFn: () => getEquipment(id as number),
    enabled: isValid,
  });
}

export function useCreateEquipment() {
  const queryClient = useQueryClient();
  return useMutation<EquipmentAdmin, unknown, EquipmentCreate>({
    mutationFn: createEquipment,
    onSuccess: (created) => {
      queryClient.setQueryData(catalogRefsKeys.equipmentDetail(created.id), created);
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.equipmentLists() });
    },
  });
}

export function useUpdateEquipment() {
  const queryClient = useQueryClient();
  return useMutation<EquipmentAdmin, unknown, { id: number; patch: EquipmentUpdate }>({
    mutationFn: ({ id, patch }) => updateEquipment(id, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(catalogRefsKeys.equipmentDetail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.equipmentLists() });
    },
  });
}

export function useDeleteEquipment() {
  const queryClient = useQueryClient();
  return useMutation<void, unknown, number>({
    mutationFn: deleteEquipment,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: catalogRefsKeys.equipmentDetail(id) });
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.equipmentLists() });
    },
  });
}

// --- Nhóm cơ ---
export function useMuscleGroups(enabled = true) {
  return useQuery<Page<MuscleGroup>>({
    queryKey: catalogRefsKeys.muscleGroups(),
    queryFn: listMuscleGroups,
    enabled,
  });
}

export function useMuscleGroupDetail(id: number | null | undefined) {
  const isValid = isPositiveInt(id);
  return useQuery<MuscleGroupAdmin>({
    queryKey: catalogRefsKeys.muscleGroupDetail(isValid ? id : 0),
    queryFn: () => getMuscleGroup(id as number),
    enabled: isValid,
  });
}

export function useCreateMuscleGroup() {
  const queryClient = useQueryClient();
  return useMutation<MuscleGroupAdmin, unknown, MuscleGroupCreate>({
    mutationFn: createMuscleGroup,
    onSuccess: (created) => {
      queryClient.setQueryData(catalogRefsKeys.muscleGroupDetail(created.id), created);
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.muscleGroups() });
    },
  });
}

export function useUpdateMuscleGroup() {
  const queryClient = useQueryClient();
  return useMutation<MuscleGroupAdmin, unknown, { id: number; patch: MuscleGroupUpdate }>({
    mutationFn: ({ id, patch }) => updateMuscleGroup(id, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(catalogRefsKeys.muscleGroupDetail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.muscleGroups() });
    },
  });
}

export function useDeleteMuscleGroup() {
  const queryClient = useQueryClient();
  return useMutation<void, unknown, number>({
    mutationFn: deleteMuscleGroup,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: catalogRefsKeys.muscleGroupDetail(id) });
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.muscleGroups() });
    },
  });
}

// --- Giáo án mẫu ---
export function usePlanTemplateList(params: PlanTemplateListParams, enabled = true) {
  return useQuery<Page<PlanTemplateSummary>>({
    queryKey: catalogRefsKeys.planTemplateList(params),
    queryFn: () => listPlanTemplates(params),
    enabled,
  });
}

export function usePlanTemplateDetail(id: string | null | undefined) {
  const normalized = id?.trim() ?? '';
  return useQuery<PlanTemplateDetail>({
    queryKey: catalogRefsKeys.planTemplateDetail(normalized),
    queryFn: () => getPlanTemplate(normalized),
    enabled: normalized.length > 0,
  });
}

export function useCreatePlanTemplate() {
  const queryClient = useQueryClient();
  return useMutation<PlanTemplateDetail, unknown, PlanTemplateCreate>({
    mutationFn: createPlanTemplate,
    onSuccess: (created) => {
      queryClient.setQueryData(catalogRefsKeys.planTemplateDetail(created.id), created);
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.planTemplateLists() });
    },
  });
}

export function useUpdatePlanTemplate() {
  const queryClient = useQueryClient();
  return useMutation<PlanTemplateDetail, unknown, { id: string; patch: PlanTemplateUpdate }>({
    mutationFn: ({ id, patch }) => updatePlanTemplate(id, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(catalogRefsKeys.planTemplateDetail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.planTemplateLists() });
    },
  });
}

export function useDeletePlanTemplate() {
  const queryClient = useQueryClient();
  return useMutation<void, unknown, string>({
    mutationFn: deletePlanTemplate,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: catalogRefsKeys.planTemplateDetail(id) });
      void queryClient.invalidateQueries({ queryKey: catalogRefsKeys.planTemplateLists() });
    },
  });
}

// --- Tra cứu phụ ---
export function useGoalTypes(enabled = true) {
  return useQuery<Page<GoalType>>({
    queryKey: catalogRefsKeys.goalTypes(),
    queryFn: listGoalTypes,
    staleTime: REFERENCE_STALE_TIME_MS,
    enabled,
  });
}

export function useSearchExercises(q: string, enabled = true) {
  const trimmed = q.trim();
  return useQuery<Page<ExerciseOption>>({
    queryKey: catalogRefsKeys.exerciseSearch(trimmed),
    queryFn: () => searchExercises(trimmed),
    enabled,
  });
}

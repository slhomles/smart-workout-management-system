/** Hooks TanStack Query cho quản trị bài tập (exercises). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Page } from '@/types/api';
import {
  archiveExercise,
  createExercise,
  deleteExercise,
  deleteExerciseMedia,
  fetchAllEquipment,
  fetchExerciseDetail,
  fetchExercises,
  fetchMediaMeta,
  fetchMuscleGroups,
  publishExercise,
  updateExercise,
  uploadExerciseMedia,
} from './api';
import { EXERCISE_LIST_LIMIT } from './constants';
import type {
  EquipmentResponse,
  ExerciseAdminResponse,
  ExerciseCreate,
  ExerciseListItem,
  ExerciseListParams,
  ExerciseMediaSchema,
  ExerciseMediaUploadInput,
  ExerciseUpdate,
  MediaResponse,
  MuscleGroupResponse,
} from './types';

const REFERENCE_STALE_TIME_MS = 5 * 60 * 1000;

export const exerciseKeys = {
  all: ['exercises'] as const,
  lists: () => [...exerciseKeys.all, 'list'] as const,
  list: (params: ExerciseListParams) => [...exerciseKeys.lists(), params] as const,
  details: () => [...exerciseKeys.all, 'detail'] as const,
  detail: (exerciseId: number) => [...exerciseKeys.details(), exerciseId] as const,
  muscleGroups: () => [...exerciseKeys.all, 'muscle-groups'] as const,
  equipment: () => [...exerciseKeys.all, 'equipment'] as const,
  search: (q: string) => [...exerciseKeys.all, 'search', q] as const,
  media: (mediaId: string) => [...exerciseKeys.all, 'media', mediaId] as const,
};

export function useExercisesList(params: ExerciseListParams, enabled = true) {
  return useQuery<Page<ExerciseListItem>>({
    queryKey: exerciseKeys.list(params),
    queryFn: () => fetchExercises(params),
    enabled,
  });
}

export function useExerciseDetail(exerciseId: number | null | undefined) {
  const isValidId =
    typeof exerciseId === 'number' && Number.isSafeInteger(exerciseId) && exerciseId > 0;
  return useQuery<ExerciseAdminResponse>({
    queryKey: exerciseKeys.detail(isValidId ? exerciseId : 0),
    queryFn: () => fetchExerciseDetail(exerciseId as number),
    enabled: isValidId,
  });
}

export function useMuscleGroups(enabled = true) {
  return useQuery<MuscleGroupResponse[]>({
    queryKey: exerciseKeys.muscleGroups(),
    queryFn: fetchMuscleGroups,
    staleTime: REFERENCE_STALE_TIME_MS,
    enabled,
  });
}

export function useAllEquipment(enabled = true) {
  return useQuery<EquipmentResponse[]>({
    queryKey: exerciseKeys.equipment(),
    queryFn: fetchAllEquipment,
    staleTime: REFERENCE_STALE_TIME_MS,
    enabled,
  });
}

export function useSearchExercises(q: string, enabled = true) {
  const trimmed = q.trim();
  return useQuery<Page<ExerciseListItem>>({
    queryKey: exerciseKeys.search(trimmed),
    queryFn: () => fetchExercises({ q: trimmed, limit: EXERCISE_LIST_LIMIT }),
    enabled: enabled && trimmed.length > 0,
  });
}

export function useMediaMeta(mediaId: string | null | undefined) {
  const normalizedId = mediaId?.trim() ?? '';
  return useQuery<MediaResponse>({
    queryKey: exerciseKeys.media(normalizedId),
    queryFn: () => fetchMediaMeta(normalizedId),
    enabled: normalizedId.length > 0,
  });
}

export function useCreateExercise() {
  const queryClient = useQueryClient();
  return useMutation<ExerciseAdminResponse, unknown, ExerciseCreate>({
    mutationFn: createExercise,
    onSuccess: (created) => {
      queryClient.setQueryData(exerciseKeys.detail(created.id), created);
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

export function useUpdateExercise(exerciseId: number) {
  const queryClient = useQueryClient();
  return useMutation<ExerciseAdminResponse, unknown, ExerciseUpdate>({
    mutationFn: (payload) => updateExercise(exerciseId, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(exerciseKeys.detail(exerciseId), updated);
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

export function useDeleteExercise() {
  const queryClient = useQueryClient();
  return useMutation<void, unknown, number>({
    mutationFn: deleteExercise,
    onSuccess: (_, exerciseId) => {
      queryClient.removeQueries({ queryKey: exerciseKeys.detail(exerciseId) });
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

export function usePublishExercise() {
  const queryClient = useQueryClient();
  return useMutation<ExerciseAdminResponse, unknown, number>({
    mutationFn: publishExercise,
    onSuccess: (updated) => {
      queryClient.setQueryData(exerciseKeys.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

export function useArchiveExercise() {
  const queryClient = useQueryClient();
  return useMutation<ExerciseAdminResponse, unknown, number>({
    mutationFn: archiveExercise,
    onSuccess: (updated) => {
      queryClient.setQueryData(exerciseKeys.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

export function useUploadExerciseMedia(exerciseId: number) {
  const queryClient = useQueryClient();
  return useMutation<ExerciseMediaSchema, unknown, ExerciseMediaUploadInput>({
    mutationFn: (payload) => uploadExerciseMedia(exerciseId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.detail(exerciseId) });
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

export function useDeleteExerciseMedia(exerciseId: number) {
  const queryClient = useQueryClient();
  return useMutation<void, unknown, string>({
    mutationFn: (mediaId) => deleteExerciseMedia(exerciseId, mediaId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.detail(exerciseId) });
      void queryClient.invalidateQueries({ queryKey: exerciseKeys.lists() });
    },
  });
}

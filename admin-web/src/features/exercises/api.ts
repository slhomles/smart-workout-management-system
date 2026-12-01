/** Tầng gọi API cho feature exercises qua Axios client chung (@/services/api/client). */
import { api } from '@/services/api/client';
import type { Page } from '@/types/api';
import { EQUIPMENT_PAGE_LIMIT, MAX_EQUIPMENT_PAGES } from './constants';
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

const API_V1_PREFIX = '/api/v1';

/** Dựng URLSearchParams thủ công để lặp param mảng thay vì dạng `key[]=val` của Axios. */
export function buildExercisesSearchParams(params: ExerciseListParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  if (params.status) searchParams.set('status', params.status);
  if (params.q) searchParams.set('q', params.q);
  for (const id of params.muscle_group_id ?? []) {
    searchParams.append('muscle_group_id', String(id));
  }
  for (const id of params.available_equipment_id ?? []) {
    searchParams.append('available_equipment_id', String(id));
  }
  if (params.cursor) searchParams.set('cursor', params.cursor);
  searchParams.set('limit', String(params.limit));
  return searchParams;
}

export async function fetchExercises(params: ExerciseListParams): Promise<Page<ExerciseListItem>> {
  const searchParams = buildExercisesSearchParams(params);
  const res = await api.get<Page<ExerciseListItem>>('/exercises', { params: searchParams });
  return res.data;
}

export async function fetchExerciseDetail(exerciseId: number): Promise<ExerciseAdminResponse> {
  const res = await api.get<ExerciseAdminResponse>(`/exercises/${exerciseId}`);
  return res.data;
}

export async function createExercise(payload: ExerciseCreate): Promise<ExerciseAdminResponse> {
  const res = await api.post<ExerciseAdminResponse>('/exercises', payload);
  return res.data;
}

export async function updateExercise(
  exerciseId: number,
  payload: ExerciseUpdate,
): Promise<ExerciseAdminResponse> {
  const res = await api.patch<ExerciseAdminResponse>(`/exercises/${exerciseId}`, payload);
  return res.data;
}

export async function deleteExercise(exerciseId: number): Promise<void> {
  await api.delete(`/exercises/${exerciseId}`);
}

export async function publishExercise(exerciseId: number): Promise<ExerciseAdminResponse> {
  const res = await api.post<ExerciseAdminResponse>(`/exercises/${exerciseId}/publish`);
  return res.data;
}

export async function archiveExercise(exerciseId: number): Promise<ExerciseAdminResponse> {
  const res = await api.post<ExerciseAdminResponse>(`/exercises/${exerciseId}/archive`);
  return res.data;
}

export async function uploadExerciseMedia(
  exerciseId: number,
  payload: ExerciseMediaUploadInput,
): Promise<ExerciseMediaSchema> {
  const formData = new FormData();
  formData.append('file', payload.file);
  formData.append('media_role', payload.media_role);
  formData.append('is_primary', payload.is_primary ? 'true' : 'false');
  const caption = payload.caption?.trim();
  if (caption) {
    formData.append('caption', caption);
  }
  // Không đặt cứng header Content-Type để trình duyệt tự gắn boundary multipart/form-data.
  const res = await api.post<ExerciseMediaSchema>(`/exercises/${exerciseId}/media`, formData);
  return res.data;
}

export async function deleteExerciseMedia(exerciseId: number, mediaId: string): Promise<void> {
  await api.delete(`/exercises/${exerciseId}/media/${mediaId}`);
}

export async function fetchMuscleGroups(): Promise<MuscleGroupResponse[]> {
  const res = await api.get<Page<MuscleGroupResponse>>('/muscle-groups');
  return res.data.data;
}

export async function fetchAllEquipment(): Promise<EquipmentResponse[]> {
  const items: EquipmentResponse[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;

  for (let page = 0; page < MAX_EQUIPMENT_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(EQUIPMENT_PAGE_LIMIT) });
    if (cursor) params.set('cursor', cursor);

    const res = await api.get<Page<EquipmentResponse>>('/equipment', { params });
    items.push(...res.data.data);

    const nextCursor = res.data.pagination.next_cursor;
    if (!res.data.pagination.has_more || !nextCursor || seenCursors.has(nextCursor)) {
      break;
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return items;
}

export async function fetchMediaMeta(mediaId: string): Promise<MediaResponse> {
  const res = await api.get<MediaResponse>(`/media/${mediaId}`);
  return res.data;
}

export function normalizeMediaContentPath(relativeOrApiUrl: string): string {
  if (relativeOrApiUrl.startsWith(`${API_V1_PREFIX}/`)) {
    return relativeOrApiUrl.slice(API_V1_PREFIX.length);
  }
  return relativeOrApiUrl;
}

export async function fetchMediaContentBlob(relativeOrApiUrl: string): Promise<Blob> {
  const path = normalizeMediaContentPath(relativeOrApiUrl);
  const res = await api.get<Blob>(path, { responseType: 'blob' });
  return res.data;
}

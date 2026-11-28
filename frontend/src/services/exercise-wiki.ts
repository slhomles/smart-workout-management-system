/**
 * Service thư viện bài tập `/exercises`, `/muscle-groups`, `/equipment`, `/media` (spec fe-exercise-wiki §2.3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 */
import type {
  AlternativesParams,
  Equipment,
  EquipmentParams,
  ExerciseAlternative,
  ExerciseDetail,
  ExerciseSearchParams,
  ExerciseSummary,
  MediaFile,
  MuscleGroup,
} from '@/types/exercise-wiki';
import type { Page } from '@/types/page';

import { api } from './api/client';

// Tham số lặp phải gửi dạng `a=1&a=2` cho FastAPI đọc được, thay vì mặc định `a[]=1` của Axios
// (spec fe-exercise-wiki §6 ý 4; doc 05 §2.5).
const REPEAT_PARAMS_SERIALIZER = { indexes: null };

export async function searchExercises(params: ExerciseSearchParams): Promise<Page<ExerciseSummary>> {
  const res = await api.get<Page<ExerciseSummary>>('/exercises', {
    params,
    paramsSerializer: REPEAT_PARAMS_SERIALIZER,
  });
  return res.data;
}

/** `idOrSlug` được mã hoá để slug lạ không đổi đường dẫn. */
export async function getExercise(idOrSlug: string): Promise<ExerciseDetail> {
  const res = await api.get<ExerciseDetail>('/exercises/' + encodeURIComponent(idOrSlug));
  return res.data;
}

export async function listAlternatives(
  idOrSlug: string,
  params: AlternativesParams,
): Promise<Page<ExerciseAlternative>> {
  const res = await api.get<Page<ExerciseAlternative>>(
    '/exercises/' + encodeURIComponent(idOrSlug) + '/alternatives',
    { params, paramsSerializer: REPEAT_PARAMS_SERIALIZER },
  );
  return res.data;
}

export async function listMuscleGroups(): Promise<Page<MuscleGroup>> {
  const res = await api.get<Page<MuscleGroup>>('/muscle-groups');
  return res.data;
}

export async function listEquipment(params: EquipmentParams): Promise<Page<Equipment>> {
  const res = await api.get<Page<Equipment>>('/equipment', { params });
  return res.data;
}

export async function getMedia(mediaId: string): Promise<MediaFile> {
  const res = await api.get<MediaFile>('/media/' + mediaId);
  return res.data;
}

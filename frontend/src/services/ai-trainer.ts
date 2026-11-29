/**
 * Service AI chỉnh tư thế: tạo hiệp từ AI, lưu và đọc phân tích tư thế (spec fe-ai-trainer §2.3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 * Lỗi để nguyên cho tầng gọi đọc bằng `getErrorCode`.
 */
import type {
  CreateAiSetRequest,
  CreatePoseAnalysisRequest,
  ListPoseAnalysesParams,
  PoseAnalysis,
} from '@/types/ai-trainer';
import type { Page } from '@/types/page';
import type { ExerciseSetDetail } from '@/types/workout';

import { api } from './api/client';

const POSE_ANALYSES = '/ai/pose-analyses';

export async function createAiSet(
  sessionId: string,
  sessionExerciseId: string,
  body: CreateAiSetRequest,
): Promise<ExerciseSetDetail> {
  const url = `/workout-sessions/${sessionId}/exercises/${sessionExerciseId}/sets`;
  const res = await api.post<ExerciseSetDetail>(url, body);
  return res.data;
}

export async function createPoseAnalysis(body: CreatePoseAnalysisRequest): Promise<PoseAnalysis> {
  const res = await api.post<PoseAnalysis>(POSE_ANALYSES, body);
  return res.data;
}

export async function listPoseAnalyses(params: ListPoseAnalysesParams): Promise<Page<PoseAnalysis>> {
  const res = await api.get<Page<PoseAnalysis>>(POSE_ANALYSES, { params });
  return res.data;
}

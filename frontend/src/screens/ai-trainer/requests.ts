/**
 * Dựng body gửi backend sau một hiệp AI (spec fe-ai-trainer §2.3, §6 ý 2, 7, 10).
 * Khớp `CreateExerciseSetRequest` (`workout.py`) và `CreatePoseAnalysisRequest` (`pose_analysis.py`).
 */
import type {
  CreateAiHoldSetRequest,
  CreateAiRepSetRequest,
  CreateAiSetRequest,
  CreatePoseAnalysisRequest,
  DetectedIssue,
  PoseSessionResult,
  PostureIssueInput,
} from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { RepEvent } from '@/types/pose';
import type { ExerciseSet, PlanExerciseTarget, SessionExercise } from '@/types/workout';

import { MAX_POSE_ISSUES, POSE_MODEL_NAME, POSE_MODEL_VERSION } from './constants';

export type AiSetInput = { rep_events: RepEvent[]; weight_kg?: number };

export type PoseAnalysisInput = {
  set_id: number;
  result: PoseSessionResult;
  mistakes: readonly Pick<ExerciseMistake, 'id' | 'code'>[];
  analyzed_at: string;
  /** Bài isometric không đếm rep nên gửi `detected_rep_count: null` (spec fe-ai-trainer-ux-v3 §2.5). */
  isIsometric?: boolean;
};

/** Không gửi `reps`: server tự điền bằng số phần tử `rep_events` (spec §6 ý 2). */
export function buildAiSetRequest({ rep_events, weight_kg }: AiSetInput): CreateAiSetRequest {
  const body: CreateAiRepSetRequest = { set_type: 'working', source: 'ai_realtime', rep_events };
  if (weight_kg !== undefined) body.weight_kg = weight_kg;
  return body;
}

/** Body tạo hiệp giữ isometric theo thời lượng (spec fe-ai-trainer-ux-v3 §2.5); không gửi `weight_kg` hay `reps`. */
export function buildAiHoldSetRequest(duration_seconds: number): CreateAiHoldSetRequest {
  return { set_type: 'working', source: 'ai_realtime', duration_seconds, rep_events: [] };
}

/** Đổi `mistake_code` sang `mistake_id` của bài; mã bài không có thì bỏ (backend sẽ từ chối id lạ). */
function toIssueInputs(issues: readonly DetectedIssue[], mistakes: PoseAnalysisInput['mistakes']): PostureIssueInput[] {
  const idByCode = new Map(mistakes.map((mistake) => [mistake.code, mistake.id]));
  const inputs: PostureIssueInput[] = [];
  for (const issue of [...issues].sort((a, b) => a.offset_ms - b.offset_ms)) {
    const mistakeId = idByCode.get(issue.mistake_code);
    if (mistakeId === undefined) continue;
    const { rep_no, severity, measured_angle_deg } = issue;
    // Backend khai báo `offset_ms` là `int`; `t_ms` theo `performance.now()` có phần lẻ (spec §2.3, AITR-23).
    const offset_ms = Math.max(0, Math.round(issue.offset_ms));
    inputs.push({ mistake_id: mistakeId, rep_no, offset_ms, severity, measured_angle_deg });
  }
  return inputs.slice(0, MAX_POSE_ISSUES);
}

/**
 * Body phân tích tư thế; không có `overall_score`, `feedback_summary`, `frame_index`, `mode` (spec §6 ý 7).
 * `correct_form_pct` bắt buộc ở backend; `null` nghĩa là không có khung nào được đánh giá (0 rep, spec §6 ý 2
 * cấm lưu), nên ném `RangeError` thay vì bịa một con số.
 */
export function buildPoseAnalysisRequest({
  set_id,
  result,
  mistakes,
  analyzed_at,
  isIsometric = false,
}: PoseAnalysisInput): CreatePoseAnalysisRequest {
  if (result.correct_form_pct === null) {
    throw new RangeError('buildPoseAnalysisRequest: correct_form_pct null, không có khung nào được đánh giá');
  }
  return {
    set_id,
    model_name: POSE_MODEL_NAME,
    model_version: POSE_MODEL_VERSION,
    correct_form_pct: result.correct_form_pct,
    detected_rep_count: isIsometric ? null : result.rep_count,
    analyzed_at,
    issues: toIssueInputs(result.issues, mistakes),
  };
}

/** Mức tạ điền sẵn: hiệp có `set_no` lớn nhất của bài, rồi mục tiêu giáo án; không có thì để trống (spec §6 ý 10). */
export function aiWeightPrefill(se: SessionExercise, target: PlanExerciseTarget | null): number | null {
  const latest = se.sets.reduce<ExerciseSet | null>(
    (best, set) => (best === null || set.set_no > best.set_no ? set : best),
    null,
  );
  return latest?.weight_kg ?? target?.target_weight_kg ?? null;
}

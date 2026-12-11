/**
 * Kiểu của module AI chỉnh tư thế (spec fe-ai-trainer §2.3).
 * Field giữ snake_case, khớp `backend/app/schemas/pose_analysis.py` và `workout.py`.
 */
import type { Landmark, Phase, PoseViolation, RepEvent, RepState, Severity, TempoSummary } from '@/types/pose';

/** Một khung hình từ camera; `landmarks` là 33 landmark MediaPipe chuẩn hoá, hoặc `[]` khi không thấy người. */
export type PoseFrame = { t_ms: number; landmarks: Landmark[]; width: number; height: number };

/** Khớp `CreatePostureIssueRequest`; không gửi `frame_index` (spec §6 ý 7). */
export type PostureIssueInput = {
  mistake_id: number;
  rep_no: number | null;
  offset_ms: number;
  severity: Severity;
  measured_angle_deg: number | null;
};

/** Khớp `CreatePoseAnalysisRequest`; không gửi `overall_score`, `feedback_summary` (spec §6 ý 7). */
export type CreatePoseAnalysisRequest = {
  set_id: number;
  model_name: string;
  model_version: string;
  correct_form_pct: number;
  detected_rep_count: number | null;
  analyzed_at: string;
  issues: PostureIssueInput[];
};

/** Khớp `PostureIssueSchema`. */
export type PostureIssue = PostureIssueInput & { id: number; frame_index: number | null };

export type AnalysisMode = 'realtime_edge' | 'video_server';

/** Khớp `PoseAnalysisResponse`; `id`, `session_id` là UUID dạng chuỗi. */
export type PoseAnalysis = {
  id: string;
  set_id: number;
  session_id: string;
  exercise_id: number;
  exercise_name: string;
  mode: AnalysisMode;
  model_name: string;
  model_version: string;
  overall_score: number | null;
  correct_form_pct: number | null;
  detected_rep_count: number | null;
  feedback_summary: string | null;
  keypoints_media_id: string | null;
  video_job_status: string | null;
  result_video_media_id: string | null;
  issue_count: number;
  critical_issue_count: number;
  analyzed_at: string | null;
  created_at: string;
  issues: PostureIssue[];
};

/** Query của `GET /ai/pose-analyses` (`PoseAnalysisFilter`). */
export type ListPoseAnalysesParams = {
  set_id?: number;
  exercise_id?: number;
  mode?: AnalysisMode;
  limit?: number;
  cursor?: string;
};

/** Body tạo hiệp AI cho bài đếm rep; không có `reps` vì server tự điền theo `rep_events` (spec fe-ai-trainer §6 ý 2). */
export type CreateAiRepSetRequest = {
  set_type: 'working';
  source: 'ai_realtime';
  weight_kg?: number;
  rep_events: RepEvent[];
};

/** Body tạo hiệp AI cho bài giữ isometric theo thời lượng (spec fe-ai-trainer-ux-v3 §2.5). */
export type CreateAiHoldSetRequest = {
  set_type: 'working';
  source: 'ai_realtime';
  duration_seconds: number;
  weight_kg?: never;
  rep_events: [];
};

/** Body tạo hiệp từ AI: nhánh đếm rep hoặc nhánh giữ isometric (spec fe-ai-trainer-ux-v3 §2.1, §2.5). */
export type CreateAiSetRequest = CreateAiRepSetRequest | CreateAiHoldSetRequest;

/** Lỗi phát hiện trên thiết bị, còn theo `mistake_code` trước khi đổi sang `mistake_id`. */
export type DetectedIssue = {
  mistake_code: string;
  rep_no: number | null;
  offset_ms: number;
  severity: Severity;
  measured_angle_deg: number | null;
};

/** Kết quả xử lý một khung của `createPoseSession` (spec §2.5). */
export type FrameResult = {
  is_body_visible: boolean;
  state: RepState;
  phase: Phase | null;
  rep_count: number;
  completed_rep: RepEvent | null;
  last_rep: RepEvent | null;
  partial_mistake_code: string | null;
  violations: PoseViolation[];
  new_violation_codes: string[];
};

/** Kết quả `finish` của `createPoseSession` (spec §2.5). */
export type PoseSessionResult = {
  rep_count: number;
  rep_events: RepEvent[];
  tempo: TempoSummary | null;
  evaluated_frames: number;
  violating_frames: number;
  correct_form_pct: number | null;
  issues: DetectedIssue[];
  stopped_at_ms: number;
};

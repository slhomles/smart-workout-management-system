/**
 * Kiểu của `/ai/video-jobs` và `/media/videos` (khớp `backend/app/schemas/video_job.py`, `workout.py`, `media.py`).
 * Giữ snake_case; UUID là chuỗi, ID hiệp/bài tập là số, thời gian là chuỗi ISO UTC (frontend-standards §3).
 */
import type { RepEvent, Severity, TempoSummary } from '@/types/pose';
import type { MediaFile } from '@/types/progress-gallery';

/** Enum `JobStatus` của backend. */
export type VideoJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

export type VideoJob = {
  id: string;
  pose_analysis_id: string;
  set_id: number;
  session_id: string;
  exercise_id: number;
  exercise_name: string;
  status: VideoJobStatus;
  source_video_media_id: string;
  result_video_media_id: string | null;
  model_name: string;
  model_version: string;
  overall_score: number | null;
  correct_form_pct: number | null;
  detected_rep_count: number | null;
  feedback_summary: string | null;
  queued_at: string;
  started_at: string | null;
  finished_at: string | null;
  analyzed_at: string | null;
  created_at: string;
};

export type VideoJobPostureIssue = {
  id: number;
  mistake_id: number;
  mistake_code: string;
  mistake_title: string;
  correction_cue: string | null;
  rep_no: number | null;
  offset_ms: number;
  frame_index: number | null;
  severity: Severity;
  measured_angle_deg: number | null;
};

export type VideoJobDetail = VideoJob & {
  tempo: TempoSummary | null;
  rep_events: RepEvent[];
  posture_issues: VideoJobPostureIssue[];
};

export type CreateVideoJobRequest =
  | { set_id: number; source_video_media_id: string }
  | { exercise_id: number; source_video_media_id: string };

export type ListVideoJobsParams = {
  set_id?: number;
  exercise_id?: number;
  status?: VideoJobStatus;
  limit?: number;
  cursor?: string;
};

export type VideoUploadFile = {
  uri: string;
  name: string;
  type: string;
  size?: number | null;
};

export type VideoUploadTarget =
  | { kind: 'set'; setId: number }
  | { kind: 'exercise'; exerciseId: number };

export type VideoMediaResponse = MediaFile;

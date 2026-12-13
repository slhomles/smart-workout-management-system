/**
 * Kiểu của `GET/POST /ai/video-jobs` (spec fe-video-analysis §2.3), khớp `backend/app/schemas/video_job.py`
 * (`VideoJobResponse`, `CreateVideoJobRequest`). Giữ snake_case; UUID là chuỗi, ID hiệp/bài tập là số,
 * thời gian là chuỗi ISO UTC (frontend-standards §3).
 */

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

export type CreateVideoJobRequest = { set_id: number; source_video_media_id: string };

export type VideoUploadFile = {
  uri: string;
  name: string;
  type: string;
  fileSize?: number;
  duration?: number;
  webFile?: File;
};

export type UploadVideoJobInput = {
  file: VideoUploadFile;
  setId?: number;
  exerciseId?: number;
};

export type ListVideoJobsParams = {
  set_id?: number;
  status?: VideoJobStatus;
  limit?: number;
  cursor?: string;
};

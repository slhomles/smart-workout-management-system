/** Kiểu dữ liệu cho feature giám sát AI, khớp AdminVideoJobResponse ở backend. */

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

export type AdminVideoJob = {
  id: string;
  user_id: string;
  status: JobStatus;
  attempt_count: number;
  max_attempts: number;
  error_message: string | null;
  queued_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AiJobFilters = {
  status?: JobStatus;
  from?: string;
  to?: string;
};

export type ParsedAiJobFilters = {
  filters: AiJobFilters;
  isDateRangeValid: boolean;
};

export type AdminVideoJobListParams = {
  scope: 'all';
  limit: number;
  cursor?: string;
  status?: JobStatus;
  created_from?: string;
  created_to?: string;
};

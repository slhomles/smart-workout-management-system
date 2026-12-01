/** Kiểu dữ liệu snake_case cho trang Tổng quan, khớp backend/app/schemas/system_report.py. */
import type { UserStatus } from '@/types/auth';

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

export type SystemUsers = {
  by_status: Record<UserStatus, number>;
  total: number;
  new_total: number;
};

export type SystemWorkouts = {
  completed_sessions_total: number;
  total_volume_kg: number;
};

export type SystemAiUsage = {
  pose_analyses_total: number;
  equipment_scans_total: number;
  video_jobs_total: number;
  video_jobs_by_status: Record<JobStatus, number>;
};

export type SystemDailyStat = {
  date: string;
  new_users: number;
  completed_sessions: number;
  total_volume_kg: number;
  pose_analyses: number;
  equipment_scans: number;
  video_jobs: number;
};

export type SystemSummaryResponse = {
  start_date: string;
  end_date: string;
  timezone: 'UTC';
  generated_at: string;
  users: SystemUsers;
  workouts: SystemWorkouts;
  ai_usage: SystemAiUsage;
  daily: SystemDailyStat[];
};

export type SystemSummaryParams = {
  from?: string;
  to?: string;
};

export type DateRangeValidationResult =
  | {
      isValid: true;
      params: SystemSummaryParams;
      dayCount: number | null;
      error: null;
    }
  | {
      isValid: false;
      params: SystemSummaryParams;
      dayCount: null;
      error: string;
    };

export type WorkoutChartPoint = {
  date: string;
  dateLabel: string;
  fullDateLabel: string;
  completed_sessions: number;
  total_volume_kg: number;
};

export type AiUsageChartPoint = {
  date: string;
  dateLabel: string;
  fullDateLabel: string;
  pose_analyses: number;
  equipment_scans: number;
  video_jobs: number;
};

/**
 * Dữ liệu giả và helper dùng chung cho test của `fe-video-analysis` (spec fe-video-analysis §5 "Quy ước chung",
 * "Dữ liệu giả"). Mọi job khớp `VideoJobResponse` (đủ 20 field); UUID là chuỗi tuỳ ý trong test.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test (jest.config.js là file core).
 * File test màn PHẢI tự gọi `jest.mock('@/services/auth')`, `jest.mock('@/services/video-jobs')` và mock `expo-router`.
 * Mọi giá trị theo persona seed, không phải người dùng thật.
 */
import type { Me } from '@/types/auth';
import type { Page } from '@/types/page';
import type { VideoJob, VideoJobDetail } from '@/types/video-jobs';

import { DEMO_ME, meWithout } from './fe-workout-fixtures';

// `apiError` theo chữ ký fe-dashboard `(status, code, details = [], message?)`: FEVA-06, FEVA-09 truyền details ở vị trí 3.
export { apiError, flushPromises, networkError, neverResolves } from './fe-dashboard-fixtures';
export { cleanupClients, renderWithClient } from './fe-workout-fixtures';

// --- /auth/me ---
const AI_USE = 'ai:use';

/** Có `ai:use`, `workout:manage_own` và `media:upload` (khớp role `user` trong `01_rbac.sql`). */
export const ME_AI: Me = {
  ...DEMO_ME,
  permissions: Array.from(new Set([...DEMO_ME.permissions, 'media:upload'])),
};
/** Có `workout:manage_own`, không có `ai:use`. */
export const ME_NO_AI: Me = meWithout(AI_USE, DEMO_ME);

// --- Params màn `/workout/video/[setId]` ---
export const SCREEN_PARAMS = { setId: '1024', set_no: '1', exercise_name: 'Squat với tạ đòn' };

// --- /ai/video-jobs ---
const JOB_ID_PREFIX = 'a1b2c3d4-0000-4000-8000-00000000000';

/** Job đang chờ mặc định; truyền `overrides` để đổi trạng thái/kết quả. */
export function videoJob(overrides: Partial<VideoJob> = {}): VideoJob {
  return {
    id: `${JOB_ID_PREFIX}1`,
    pose_analysis_id: 'b2c3d4e5-0000-4000-8000-000000000001',
    set_id: 1024,
    session_id: 'c3d4e5f6-0000-4000-8000-000000000001',
    exercise_id: 10,
    exercise_name: 'Squat với tạ đòn',
    status: 'queued',
    source_video_media_id: 'e7a2c9d1-3f48-4b5e-9c06-1d2e3f4a5b6c',
    result_video_media_id: null,
    model_name: 'yolov8_pose',
    model_version: '8.2.1',
    overall_score: null,
    correct_form_pct: null,
    detected_rep_count: null,
    feedback_summary: null,
    queued_at: '2026-11-26T03:20:00Z',
    started_at: null,
    finished_at: null,
    analyzed_at: null,
    created_at: '2026-11-26T03:20:00Z',
    ...overrides,
  };
}

export const JOB_DONE: VideoJob = videoJob({
  id: `${JOB_ID_PREFIX}1`,
  status: 'completed',
  result_video_media_id: 'f8b3d0e2-4a59-4c6f-8d17-2e3f4a5b6c7d',
  overall_score: 85,
  correct_form_pct: 90,
  detected_rep_count: 3,
  feedback_summary: 'Tempo đều, hạ chậm 3 giây',
  started_at: '2026-11-26T03:20:05Z',
  finished_at: '2026-11-26T03:21:00Z',
  analyzed_at: '2026-11-26T03:21:00Z',
});

export const JOB_DONE_DETAIL: VideoJobDetail = {
  ...JOB_DONE,
  tempo: {
    rep_count: 2,
    avg_eccentric_ms: 2100,
    avg_pause_bottom_ms: 200,
    avg_concentric_ms: 1000,
    avg_pause_top_ms: 300,
    time_under_tension_ms: 7200,
    full_rom_pct: 50,
  },
  rep_events: [
    {
      rep_no: 1,
      start_offset_ms: 500,
      eccentric_ms: 2200,
      pause_bottom_ms: 200,
      concentric_ms: 1000,
      pause_top_ms: 300,
      min_joint_angle_deg: 82,
      max_joint_angle_deg: 170,
      is_full_rom: true,
    },
    {
      rep_no: 2,
      start_offset_ms: 4300,
      eccentric_ms: 2000,
      pause_bottom_ms: 200,
      concentric_ms: 1000,
      pause_top_ms: 300,
      min_joint_angle_deg: 105,
      max_joint_angle_deg: 168,
      is_full_rom: false,
    },
  ],
  posture_issues: [
    {
      id: 1,
      mistake_id: 11,
      mistake_code: 'SQUAT_BACK_ROUNDING',
      mistake_title: 'Cong lưng dưới khi xuống sâu',
      correction_cue: 'Gồng chặt cơ bụng và giữ ngực ưỡn tự nhiên',
      rep_no: 2,
      offset_ms: 5200,
      frame_index: 156,
      severity: 'critical',
      measured_angle_deg: 35.5,
    },
  ],
};

export const JOB_FAILED: VideoJob = videoJob({
  id: `${JOB_ID_PREFIX}2`,
  status: 'failed',
  started_at: '2026-11-26T03:20:05Z',
  finished_at: '2026-11-26T03:20:40Z',
});

export const JOB_QUEUED: VideoJob = videoJob({ id: `${JOB_ID_PREFIX}3`, status: 'queued' });

export const JOB_PROC: VideoJob = videoJob({
  id: `${JOB_ID_PREFIX}4`,
  status: 'processing',
  started_at: '2026-11-26T03:20:05Z',
});

export function PAGE(jobs: VideoJob[], next_cursor: string | null = null): Page<VideoJob> {
  return { data: jobs, pagination: { next_cursor, has_more: next_cursor !== null } };
}

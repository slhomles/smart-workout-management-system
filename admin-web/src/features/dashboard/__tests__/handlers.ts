/** Fixture và MSW handler dùng chung cho feature dashboard (không sửa src/test/server.ts). */
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { apiUrl } from '@/test';
import type { SystemDailyStat, SystemSummaryResponse } from '../types';

export const SYSTEM_SUMMARY_ENDPOINT = '/reports/system-summary';

const DEFAULT_DAILY: SystemDailyStat[] = [
  {
    date: '2026-03-01',
    new_users: 1,
    completed_sessions: 10,
    total_volume_kg: 3200.5,
    pose_analyses: 3,
    equipment_scans: 2,
    video_jobs: 1,
  },
  {
    date: '2026-03-02',
    new_users: 0,
    completed_sessions: 15,
    total_volume_kg: 4300,
    pose_analyses: 2,
    equipment_scans: 3,
    video_jobs: 2,
  },
  {
    date: '2026-03-03',
    new_users: 1,
    completed_sessions: 17,
    total_volume_kg: 5000,
    pose_analyses: 3,
    equipment_scans: 1,
    video_jobs: 1,
  },
];

export function createSystemSummaryFixture(
  overrides: Partial<SystemSummaryResponse> = {},
): SystemSummaryResponse {
  return {
    start_date: '2026-03-01',
    end_date: '2026-03-03',
    timezone: 'UTC',
    generated_at: '2026-11-30T08:00:00Z',
    users: {
      by_status: {
        pending_verification: 1,
        active: 12,
        locked: 1,
        disabled: 1,
      },
      total: 15,
      new_total: 2,
    },
    workouts: {
      completed_sessions_total: 42,
      total_volume_kg: 12500.5,
    },
    ai_usage: {
      pose_analyses_total: 8,
      equipment_scans_total: 6,
      video_jobs_total: 4,
      video_jobs_by_status: {
        queued: 1,
        processing: 1,
        completed: 1,
        failed: 1,
        cancelled: 0,
      },
    },
    daily: DEFAULT_DAILY.map((item) => ({ ...item })),
    ...overrides,
  };
}

function createZeroDailyRange(startDay: number, count: number): SystemDailyStat[] {
  return Array.from({ length: count }, (_, idx) => {
    const day = String(startDay + idx).padStart(2, '0');
    return {
      date: `2026-03-${day}`,
      new_users: 0,
      completed_sessions: 0,
      total_volume_kg: 0,
      pose_analyses: 0,
      equipment_scans: 0,
      video_jobs: 0,
    };
  });
}

export function createEmptySystemSummaryFixture(
  overrides: Partial<SystemSummaryResponse> = {},
): SystemSummaryResponse {
  return createSystemSummaryFixture({
    start_date: '2026-03-01',
    end_date: '2026-03-07',
    users: {
      by_status: {
        pending_verification: 1,
        active: 12,
        locked: 1,
        disabled: 1,
      },
      total: 15,
      new_total: 0,
    },
    workouts: {
      completed_sessions_total: 0,
      total_volume_kg: 0,
    },
    ai_usage: {
      pose_analyses_total: 0,
      equipment_scans_total: 0,
      video_jobs_total: 0,
      video_jobs_by_status: {
        queued: 0,
        processing: 0,
        completed: 0,
        failed: 0,
        cancelled: 0,
      },
    },
    daily: createZeroDailyRange(1, 7),
    ...overrides,
  });
}

export function createSystemSummaryHandler(
  responseOrResolver?: SystemSummaryResponse | HttpResponseResolver,
) {
  if (typeof responseOrResolver === 'function') {
    return http.get(apiUrl(SYSTEM_SUMMARY_ENDPOINT), responseOrResolver);
  }
  const payload = responseOrResolver ?? createSystemSummaryFixture();
  return http.get(apiUrl(SYSTEM_SUMMARY_ENDPOINT), () => HttpResponse.json(payload));
}

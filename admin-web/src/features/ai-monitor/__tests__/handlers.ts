/** Fixture và MSW handler dùng chung cho bộ test của feature giám sát AI. */
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { saveSessionTokens } from '@/services/api/session';
import { apiUrl, server } from '@/test';
import type { Page, Pagination } from '@/types/api';
import type { MeResponse } from '@/types/auth';
import type { AdminVideoJob } from '../types';

export const AI_VIDEO_JOBS_ENDPOINT = '/ai/video-jobs';
export const AI_VIDEO_JOB_RETRY_ENDPOINT = '/ai/video-jobs/:jobId/retry';

export const JOB_FAILED: AdminVideoJob = {
  id: '8f0c2a4e-6b1d-4c3a-9e57-2d4b6f8a1c03',
  user_id: '5eed0000-0000-4000-8000-000000000003',
  status: 'failed',
  attempt_count: 1,
  max_attempts: 3,
  error_message: 'Không giải mã được video H.265',
  queued_at: '2026-11-30T08:00:00Z',
  started_at: '2026-11-30T08:00:05Z',
  finished_at: '2026-11-30T08:00:42Z',
  created_at: '2026-11-30T08:00:00Z',
  updated_at: '2026-11-30T08:00:42Z',
};

export const JOB_COMPLETED: AdminVideoJob = {
  id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  user_id: '5eed0000-0000-4000-8000-000000000004',
  status: 'completed',
  attempt_count: 1,
  max_attempts: 3,
  error_message: null,
  queued_at: '2026-11-30T09:00:00Z',
  started_at: '2026-11-30T09:00:10Z',
  finished_at: '2026-11-30T09:10:00Z',
  created_at: '2026-11-30T09:00:00Z',
  updated_at: '2026-11-30T09:10:00Z',
};

export const JOB_QUEUED: AdminVideoJob = {
  id: 'c41d7e2a-9f35-4b60-8e1c-5a2d3f4b6c71',
  user_id: '5eed0000-0000-4000-8000-000000000003',
  status: 'queued',
  attempt_count: 0,
  max_attempts: 3,
  error_message: null,
  queued_at: '2026-11-30T10:00:00Z',
  started_at: null,
  finished_at: null,
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
};

export function createJobsPage(
  data: AdminVideoJob[] = [JOB_FAILED],
  pagination: Partial<Pagination> = {},
): Page<AdminVideoJob> {
  return {
    data,
    pagination: {
      next_cursor: null,
      has_more: false,
      ...pagination,
    },
  };
}

export function createJobsHandler(
  resolver?: Page<AdminVideoJob> | HttpResponseResolver,
) {
  if (typeof resolver === 'function') {
    return http.get(apiUrl(AI_VIDEO_JOBS_ENDPOINT), resolver);
  }
  const payload = resolver ?? createJobsPage();
  return http.get(apiUrl(AI_VIDEO_JOBS_ENDPOINT), () => HttpResponse.json(payload));
}

export function createRetryHandler(
  resolver?: AdminVideoJob | HttpResponseResolver,
) {
  if (typeof resolver === 'function') {
    return http.post(apiUrl(AI_VIDEO_JOB_RETRY_ENDPOINT), resolver);
  }
  const payload: AdminVideoJob = resolver ?? {
    ...JOB_FAILED,
    status: 'queued',
    started_at: null,
    finished_at: null,
    error_message: null,
  };
  return http.post(apiUrl(AI_VIDEO_JOB_RETRY_ENDPOINT), () => HttpResponse.json(payload));
}

export function setupAuthenticatedSession(persona: MeResponse) {
  saveSessionTokens({
    access_token: `acc-${persona.id}`,
    refresh_token: `ref-${persona.id}`,
    device_id: `dev-${persona.id}`,
  });
  server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(persona)));
}

/** Persona và helper lỗi dùng chung cho test Vitest + MSW (docs/features/admin-core.md §5). */
import type { ApiErrorBody, ApiErrorDetail } from '@/services/api/errors';
import type { LoginResponse, MeResponse, TokenPairResponse } from '@/types/auth';

export const DEFAULT_DEVICE_ID = 'dev-00000000-0000-4000-8000-000000000001';

const EDITOR_PERMISSIONS: string[] = [
  'exercise:read',
  'exercise:create',
  'exercise:update',
  'exercise:delete',
  'exercise:publish',
  'equipment:read',
  'equipment:manage',
  'muscle_group:read',
  'muscle_group:manage',
  'plan_template:read',
  'plan_template:manage',
  'media:upload',
];

const USER_PERMISSIONS: string[] = [
  'exercise:read',
  'equipment:read',
  'muscle_group:read',
  'plan_template:read',
  'media:upload',
  'workout:manage_own',
  'body_metric:manage_own',
  'progress_photo:manage_own',
  'report:export_own',
  'ai:use',
];

const ADMIN_ALL_PERMISSIONS: string[] = [
  ...EDITOR_PERMISSIONS,
  'media:moderate',
  'workout:manage_own',
  'body_metric:manage_own',
  'progress_photo:manage_own',
  'report:export_own',
  'ai:use',
  'user:read',
  'user:update',
  'user:lock',
  'user:delete',
  'role:assign',
  'ai_job:read',
  'ai_job:retry',
  'system_report:read',
  'audit_log:read',
];

export const ADMIN_ME: MeResponse = {
  id: '5eed0000-0000-4000-8000-000000000001',
  email: 'admin@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-01T00:00:00Z',
  display_name: 'Admin',
  full_name: 'Quản trị viên',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['admin'],
  permissions: ADMIN_ALL_PERMISSIONS,
};

export const EDITOR_ME: MeResponse = {
  id: '5eed0000-0000-4000-8000-000000000002',
  email: 'editor@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-01T00:00:00Z',
  display_name: 'Editor',
  full_name: 'Biên tập viên',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['content_editor'],
  permissions: EDITOR_PERMISSIONS,
};

export const DEMO_ME: MeResponse = {
  id: '5eed0000-0000-4000-8000-000000000003',
  email: 'demo@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-01T00:00:00Z',
  display_name: 'An',
  full_name: 'Nguyễn Văn An',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['user'],
  permissions: USER_PERMISSIONS,
};

export function apiError(
  code: string,
  message: string,
  details: ApiErrorDetail[] = [],
): ApiErrorBody {
  return {
    error: {
      code,
      message,
      details,
    },
  };
}

export function createTokenPair(overrides: Partial<TokenPairResponse> = {}): TokenPairResponse {
  return {
    access_token: 'access-token-default',
    refresh_token: 'refresh-token-default',
    token_type: 'bearer',
    expires_in: 1800,
    device_id: DEFAULT_DEVICE_ID,
    ...overrides,
  };
}

export function createLoginResponse(
  persona: MeResponse = ADMIN_ME,
  overrides: Partial<TokenPairResponse> = {},
): LoginResponse {
  return {
    ...createTokenPair(overrides),
    user: {
      id: persona.id,
      email: persona.email,
      display_name: persona.display_name,
      roles: persona.roles,
    },
  };
}

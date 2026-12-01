/** Fixture và MSW handler dùng chung cho bộ test của feature users. */
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { saveSessionTokens } from '@/services/api/session';
import { apiUrl, server } from '@/test';
import type { Page, Pagination } from '@/types/api';
import type { MeResponse } from '@/types/auth';
import type { UserAdminOut } from '../types';

export const USERS_ENDPOINT = '/users';
export const USER_DETAIL_ENDPOINT = '/users/:userId';
export const USER_ROLES_ENDPOINT = '/users/:userId/roles';
export const USER_LOCK_ENDPOINT = '/users/:userId/lock';
export const USER_UNLOCK_ENDPOINT = '/users/:userId/unlock';

export const ADMIN_USER_ID = '5eed0000-0000-4000-8000-000000000001';
export const DEMO_USER_ID = '5eed0000-0000-4000-8000-000000000003';
export const EDITOR_USER_ID = '5eed0000-0000-4000-8000-000000000002';
export const PENDING_USER_ID = '5eed0000-0000-4000-8000-000000000011';
export const LOCKED_USER_ID = '5eed0000-0000-4000-8000-000000000012';
export const DISABLED_USER_ID = '5eed0000-0000-4000-8000-000000000013';

const DEFAULT_USER: UserAdminOut = {
  id: DEMO_USER_ID,
  email: 'demo@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-09-28T08:40:00Z',
  locked_until: null,
  display_name: 'An',
  full_name: 'Nguyễn Văn An',
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['user'],
  created_at: '2026-09-28T08:30:00Z',
};

export function createUserFixture(overrides: Partial<UserAdminOut> = {}): UserAdminOut {
  return {
    ...DEFAULT_USER,
    ...overrides,
    roles: overrides.roles ? [...overrides.roles] : [...DEFAULT_USER.roles],
  };
}

export function createUserPage(
  items: UserAdminOut[] = [createUserFixture()],
  pagination: Partial<Pagination> = {},
): Page<UserAdminOut> {
  return {
    data: items,
    pagination: {
      next_cursor: null,
      has_more: false,
      ...pagination,
    },
  };
}

export function createUsersHandler(
  responseOrResolver?: Page<UserAdminOut> | HttpResponseResolver,
) {
  if (typeof responseOrResolver === 'function') {
    return http.get(apiUrl(USERS_ENDPOINT), responseOrResolver);
  }
  const payload = responseOrResolver ?? createUserPage();
  return http.get(apiUrl(USERS_ENDPOINT), () => HttpResponse.json(payload));
}

export function createUserDetailHandler(
  userOrResolver?: UserAdminOut | HttpResponseResolver,
) {
  if (typeof userOrResolver === 'function') {
    return http.get(apiUrl(USER_DETAIL_ENDPOINT), userOrResolver);
  }
  const payload = userOrResolver ?? createUserFixture();
  return http.get(apiUrl(USER_DETAIL_ENDPOINT), () => HttpResponse.json(payload));
}

export function createUpdateRolesHandler(
  userOrResolver?: UserAdminOut | HttpResponseResolver,
) {
  if (typeof userOrResolver === 'function') {
    return http.put(apiUrl(USER_ROLES_ENDPOINT), userOrResolver);
  }
  const payload = userOrResolver ?? createUserFixture();
  return http.put(apiUrl(USER_ROLES_ENDPOINT), () => HttpResponse.json(payload));
}

export function createLockUserHandler(
  userOrResolver?: UserAdminOut | HttpResponseResolver,
) {
  if (typeof userOrResolver === 'function') {
    return http.post(apiUrl(USER_LOCK_ENDPOINT), userOrResolver);
  }
  const payload = userOrResolver ?? createUserFixture({ status: 'locked' });
  return http.post(apiUrl(USER_LOCK_ENDPOINT), () => HttpResponse.json(payload));
}

export function createUnlockUserHandler(
  userOrResolver?: UserAdminOut | HttpResponseResolver,
) {
  if (typeof userOrResolver === 'function') {
    return http.post(apiUrl(USER_UNLOCK_ENDPOINT), userOrResolver);
  }
  const payload =
    userOrResolver ?? createUserFixture({ status: 'active', locked_until: null });
  return http.post(apiUrl(USER_UNLOCK_ENDPOINT), () => HttpResponse.json(payload));
}

export function setupAuthenticatedSession(persona: MeResponse): void {
  saveSessionTokens({
    access_token: `acc-${persona.id}`,
    refresh_token: `ref-${persona.id}`,
    device_id: `dev-${persona.id}`,
  });
  server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(persona)));
}

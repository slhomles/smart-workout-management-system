/** Fixture và MSW handler dùng chung cho bộ test của feature audit-log. */
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { saveSessionTokens } from '@/services/api/session';
import { apiUrl, server } from '@/test';
import type { Page, Pagination } from '@/types/api';
import type { MeResponse } from '@/types/auth';
import type { AuditLog, AuditUserOption } from '../types';

export const AUDIT_LOGS_ENDPOINT = '/audit-logs';
export const USERS_ENDPOINT = '/users';

const DEFAULT_AUDIT_LOG: AuditLog = {
  id: 123,
  actor: {
    id: '5eed0000-0000-4000-8000-000000000001',
    email: 'admin@smartworkout.local',
    display_name: 'Admin',
  },
  action: 'user.lock',
  resource_type: 'user',
  resource_id: '5eed0000-0000-4000-8000-000000000003',
  changes: {
    before: { status: 'active' },
    after: { status: 'locked' },
  },
  ip_address: '127.0.0.1',
  request_id: 'req_audit001',
  created_at: '2026-11-30T08:30:00Z',
};

const DEFAULT_USER_OPTION: AuditUserOption = {
  id: '5eed0000-0000-4000-8000-000000000001',
  email: 'admin@smartworkout.local',
  display_name: 'Admin',
};

export function createAuditLogFixture(overrides: Partial<AuditLog> = {}): AuditLog {
  const actor =
    overrides.actor === undefined
      ? DEFAULT_AUDIT_LOG.actor
        ? { ...DEFAULT_AUDIT_LOG.actor }
        : null
      : overrides.actor;
  const changes =
    overrides.changes === undefined
      ? {
          before: { status: 'active' },
          after: { status: 'locked' },
        }
      : overrides.changes;

  return {
    ...DEFAULT_AUDIT_LOG,
    ...overrides,
    actor,
    changes,
  };
}

export function createAuditLogPage(
  items: AuditLog[] = [createAuditLogFixture()],
  pagination: Partial<Pagination> = {},
): Page<AuditLog> {
  return {
    data: items,
    pagination: {
      next_cursor: null,
      has_more: false,
      ...pagination,
    },
  };
}

export function createUserOptionFixture(
  overrides: Partial<AuditUserOption> = {},
): AuditUserOption {
  return {
    ...DEFAULT_USER_OPTION,
    ...overrides,
  };
}

export function createUsersPage(
  items: AuditUserOption[] = [createUserOptionFixture()],
  pagination: Partial<Pagination> = {},
): Page<AuditUserOption> {
  return {
    data: items,
    pagination: {
      next_cursor: null,
      has_more: false,
      ...pagination,
    },
  };
}

export function createAuditLogsHandler(
  responseOrResolver?: Page<AuditLog> | HttpResponseResolver,
) {
  if (typeof responseOrResolver === 'function') {
    return http.get(apiUrl(AUDIT_LOGS_ENDPOINT), responseOrResolver);
  }
  const payload = responseOrResolver ?? createAuditLogPage();
  return http.get(apiUrl(AUDIT_LOGS_ENDPOINT), () => HttpResponse.json(payload));
}

export function createUsersHandler(
  responseOrResolver?: Page<AuditUserOption> | HttpResponseResolver,
) {
  if (typeof responseOrResolver === 'function') {
    return http.get(apiUrl(USERS_ENDPOINT), responseOrResolver);
  }
  const payload = responseOrResolver ?? createUsersPage();
  return http.get(apiUrl(USERS_ENDPOINT), () => HttpResponse.json(payload));
}

export function setupAuthenticatedSession(persona: MeResponse) {
  saveSessionTokens({
    access_token: `acc-${persona.id}`,
    refresh_token: `ref-${persona.id}`,
    device_id: `dev-${persona.id}`,
  });
  server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(persona)));
}

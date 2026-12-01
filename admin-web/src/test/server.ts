/** MSW server dùng chung cho test Vitest (admin-web-standards.md §7). File core. */
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { LoginRequest, LogoutResponse, MeResponse } from '@/types/auth';
import {
  ADMIN_ME,
  DEFAULT_DEVICE_ID,
  DEMO_ME,
  EDITOR_ME,
  createLoginResponse,
  createTokenPair,
} from './fixtures';

export const API_URL = `${import.meta.env.VITE_API_URL || 'http://localhost:8000'}/api/v1`;

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_URL}${normalized}`;
}

function findPersonaByEmail(email: string | undefined): MeResponse {
  const normalized = email?.trim().toLowerCase();
  if (normalized === EDITOR_ME.email) return EDITOR_ME;
  if (normalized === DEMO_ME.email) return DEMO_ME;
  return ADMIN_ME;
}

export const defaultHandlers = [
  http.post(apiUrl('/auth/login'), async ({ request }) => {
    const body = (await request.json().catch(() => null)) as Partial<LoginRequest> | null;
    const persona = findPersonaByEmail(body?.email);
    const deviceId = body?.device?.device_id ?? DEFAULT_DEVICE_ID;
    return HttpResponse.json(createLoginResponse(persona, { device_id: deviceId }));
  }),

  http.post(apiUrl('/auth/refresh'), () => {
    return HttpResponse.json(
      createTokenPair({
        access_token: 'access-token-refreshed',
        refresh_token: 'refresh-token-refreshed',
      }),
    );
  }),

  http.post(apiUrl('/auth/logout'), () => {
    const body: LogoutResponse = { is_revoked: true };
    return HttpResponse.json(body);
  }),

  http.get(apiUrl('/auth/me'), () => {
    return HttpResponse.json(ADMIN_ME);
  }),
];

export const server = setupServer(...defaultHandlers);

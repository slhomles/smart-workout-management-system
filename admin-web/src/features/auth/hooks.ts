/** Hook TanStack Query cho xác thực: useMe, useLogin, useLogout (docs/features/admin-core.md §2.2). */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import {
  clearSession,
  getAccessToken,
  getDeviceId,
  getRefreshToken,
  saveSessionTokens,
} from '@/services/api/session';
import type { LoginRequest, MeResponse } from '@/types/auth';
import { fetchMe, login, logout } from './api';
import { NotAdminError } from './login-messages';
import { hasAnyAdminPermission } from './permissions';

export const ME_QUERY_KEY = ['auth', 'me'] as const;
const ADMIN_DEVICE_NAME = 'Admin web';
const ME_STALE_TIME_MS = 5 * 60 * 1000;

export type LoginCredentials = {
  email: string;
  password: string;
};

export function hasActiveSession(): boolean {
  return getAccessToken() !== null || getRefreshToken() !== null;
}

async function revokeSessionSafely(refreshToken: string): Promise<void> {
  try {
    await logout(refreshToken);
  } catch {
    // Bỏ qua lỗi mạng/API khi thu hồi token; bước gọi sẽ luôn dọn phiên cục bộ (doc 04 §7 ý 6).
  }
}

async function executeLoginFlow(
  credentials: LoginCredentials,
  queryClient: QueryClient,
): Promise<MeResponse> {
  const body: LoginRequest = {
    email: credentials.email.trim(),
    password: credentials.password,
    device: {
      device_id: getDeviceId(),
      platform: 'web',
      device_name: ADMIN_DEVICE_NAME,
    },
  };

  const loginRes = await login(body);
  saveSessionTokens({
    access_token: loginRes.access_token,
    refresh_token: loginRes.refresh_token,
    device_id: loginRes.device_id,
  });

  let me: MeResponse;
  try {
    me = await fetchMe();
  } catch (err) {
    clearSession();
    throw err;
  }

  if (!hasAnyAdminPermission(me.permissions)) {
    await revokeSessionSafely(loginRes.refresh_token);
    clearSession();
    queryClient.clear();
    throw new NotAdminError();
  }

  queryClient.setQueryData(ME_QUERY_KEY, me);
  return me;
}

export function useMe(options?: { enabled?: boolean }) {
  const isEnabled = options?.enabled ?? hasActiveSession();
  return useQuery<MeResponse>({
    queryKey: ME_QUERY_KEY,
    queryFn: fetchMe,
    enabled: isEnabled,
    staleTime: ME_STALE_TIME_MS,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation<MeResponse, unknown, LoginCredentials>({
    mutationFn: (credentials) => executeLoginFlow(credentials, queryClient),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation<void, unknown, void>({
    mutationFn: async () => {
      const refreshToken = getRefreshToken();
      try {
        if (refreshToken) {
          await revokeSessionSafely(refreshToken);
        }
      } finally {
        clearSession();
        queryClient.clear();
        navigate('/login', { replace: true });
      }
    },
  });
}

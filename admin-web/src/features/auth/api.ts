/** Hàm gọi API xác thực qua Axios client duy nhất (admin-web-standards.md §3–§4). */
import { api } from '@/services/api/client';
import type {
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  LogoutResponse,
  MeResponse,
} from '@/types/auth';

export async function login(body: LoginRequest): Promise<LoginResponse> {
  const res = await api.post<LoginResponse>('/auth/login', body);
  return res.data;
}

export async function fetchMe(): Promise<MeResponse> {
  const res = await api.get<MeResponse>('/auth/me');
  return res.data;
}

export async function logout(refreshToken: string): Promise<LogoutResponse> {
  const body: LogoutRequest = { refresh_token: refreshToken };
  const res = await api.post<LogoutResponse>('/auth/logout', body);
  return res.data;
}

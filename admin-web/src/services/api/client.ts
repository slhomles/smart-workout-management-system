/**
 * Axios client duy nhất cho admin-web (admin-web-standards.md §3–§4, doc 04 §7). File core.
 * - Tự hydration bằng refresh_token khi tải lại trang (access_token trong bộ nhớ là null).
 * - Gắn `Authorization: Bearer <token>` tự động qua request interceptor.
 * - `token_expired`: single-flight refresh bằng axios trần rồi retry đúng 1 lần.
 * - `token_invalid`, `token_reused`, `account_disabled` (khác `/auth/login`) hoặc refresh thất bại: xoá phiên và báo hết phiên.
 */
import axios, { isAxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { TokenPairResponse } from '@/types/auth';
import { getErrorCode } from './errors';
import {
  clearSession,
  getAccessToken,
  getDeviceId,
  getRefreshToken,
  saveSessionTokens,
} from './session';

export const API_BASE_URL = `${import.meta.env.VITE_API_URL || 'http://localhost:8000'}/api/v1`;

const SESSION_END_CODES: ReadonlySet<string> = new Set([
  'token_invalid',
  'token_reused',
  'account_disabled',
]);

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };
type AuthPublicPath = '/auth/login' | '/auth/refresh';

let sessionExpiredHandler: () => void = () => undefined;
let refreshPromise: Promise<string> | null = null;
// Đánh dấu lỗi đã được xử lý hết phiên trong performRefresh để tránh response interceptor gọi trùng handler khi hydration lỗi.
const handledSessionErrors = new WeakSet<object>();

export function setSessionExpiredHandler(handler: () => void): void {
  sessionExpiredHandler = handler;
}

function markSessionErrorHandled(err: unknown): void {
  if (typeof err === 'object' && err !== null) {
    handledSessionErrors.add(err);
  }
}

function isSessionErrorHandled(err: unknown): boolean {
  return typeof err === 'object' && err !== null && handledSessionErrors.has(err);
}

function handleSessionExpired(): void {
  clearSession();
  sessionExpiredHandler();
}

function extractPathname(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url, API_BASE_URL).pathname.replace(/\/+$/, '');
  } catch {
    return url.split('?')[0].replace(/\/+$/, '');
  }
}

function isAuthEndpoint(url: string | undefined, path: AuthPublicPath): boolean {
  const pathname = extractPathname(url);
  return pathname === path || pathname.endsWith(path);
}

async function performRefresh(): Promise<string> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    const error = new Error('missing_refresh_token');
    markSessionErrorHandled(error);
    handleSessionExpired();
    throw error;
  }

  try {
    // Dùng axios trần (không đi qua interceptor của `api`) để tránh lặp vô hạn khi refresh lỗi.
    const res = await axios.post<TokenPairResponse>(`${API_BASE_URL}/auth/refresh`, {
      refresh_token: refreshToken,
    });
    saveSessionTokens({
      access_token: res.data.access_token,
      refresh_token: res.data.refresh_token,
      device_id: res.data.device_id ?? getDeviceId() ?? '',
    });
    return res.data.access_token;
  } catch (err) {
    markSessionErrorHandled(err);
    handleSessionExpired();
    throw err;
  }
}

export function refreshAccessToken(): Promise<string> {
  refreshPromise ??= performRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

function shouldHydrateSession(url: string | undefined): boolean {
  return (
    getAccessToken() === null &&
    getRefreshToken() !== null &&
    !isAuthEndpoint(url, '/auth/login') &&
    !isAuthEndpoint(url, '/auth/refresh')
  );
}

async function attachAuthHeader(
  config: InternalAxiosRequestConfig,
): Promise<InternalAxiosRequestConfig> {
  const token = shouldHydrateSession(config.url) ? await refreshAccessToken() : getAccessToken();
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
}

function shouldRetryExpired(
  code: string | null,
  config: RetriableConfig | undefined,
): config is RetriableConfig {
  return (
    code === 'token_expired' &&
    Boolean(config) &&
    !config?._retried &&
    !isAuthEndpoint(config?.url, '/auth/refresh')
  );
}

function shouldEndSession(code: string | null, config: RetriableConfig | undefined): boolean {
  return (
    code !== null &&
    SESSION_END_CODES.has(code) &&
    !isAuthEndpoint(config?.url, '/auth/login')
  );
}

async function retryWithFreshToken(original: RetriableConfig): Promise<unknown> {
  original._retried = true;
  const newToken = await refreshAccessToken();
  original.headers.set('Authorization', `Bearer ${newToken}`);
  return api(original);
}

async function handleResponseError(error: unknown): Promise<unknown> {
  if (isSessionErrorHandled(error)) {
    return Promise.reject(error);
  }
  const code = getErrorCode(error);
  const original = isAxiosError(error) ? (error.config as RetriableConfig | undefined) : undefined;

  if (shouldRetryExpired(code, original)) {
    return retryWithFreshToken(original);
  }
  if (shouldEndSession(code, original)) {
    handleSessionExpired();
  }
  return Promise.reject(error);
}

export const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use(attachAuthHeader);
api.interceptors.response.use((response) => response, handleResponseError);

export default api;

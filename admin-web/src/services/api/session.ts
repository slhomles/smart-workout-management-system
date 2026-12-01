/**
 * Quản lý phiên đăng nhập cho admin-web (admin-web-standards.md §4, doc 04 §7 ý 1).
 * access_token chỉ giữ trong bộ nhớ tiến trình để giảm rủi ro XSS;
 * refresh_token và device_id nằm trong sessionStorage (đóng tab là hết phiên).
 */

const REFRESH_TOKEN_KEY = 'sw_admin_refresh_token';
const DEVICE_ID_KEY = 'sw_admin_device_id';

let accessToken: string | null = null;

export type SessionTokens = {
  access_token: string;
  refresh_token: string;
  device_id: string;
};

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function saveSessionTokens(tokens: SessionTokens): void {
  accessToken = tokens.access_token;
  sessionStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
  sessionStorage.setItem(DEVICE_ID_KEY, tokens.device_id);
}

export function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getDeviceId(): string | null {
  return sessionStorage.getItem(DEVICE_ID_KEY);
}

export function clearSession(): void {
  accessToken = null;
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(DEVICE_ID_KEY);
}

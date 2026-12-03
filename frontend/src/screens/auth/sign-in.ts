/**
 * Đăng nhập bằng email/mật khẩu hoặc Google rồi lưu phiên (doc 04 §4.3, §4.11, §7).
 * Dùng chung cho màn đăng nhập và đăng ký. Không điều hướng: màn hình tự quyết.
 */
import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';

import { getDeviceId } from '@/services/api/session-storage';
import { login, loginWithGoogle } from '@/services/auth';
import { useSession } from '@/store/session';
import type { DeviceInfo, LoginRequest, LoginResponse, OAuthLoginResponse } from '@/types/auth';
import { toDevicePlatform } from '@/utils/device';

/** Đọc Web Client ID cấu hình cho Google Sign-In; chuỗi rỗng nghĩa là chưa cấu hình (ẩn nút Google). */
export function getGoogleWebClientId(): string {
  return (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();
}

async function buildDeviceInfo(): Promise<DeviceInfo> {
  return {
    // Gửi lại device_id đã lưu để server dùng lại thiết bị cũ; `null` thì server tạo thiết bị mới.
    device_id: await getDeviceId(),
    platform: toDevicePlatform(Platform.OS),
    os_version: String(Platform.Version),
  };
}

async function persistSession(res: LoginResponse): Promise<void> {
  const tokens = { access_token: res.access_token, refresh_token: res.refresh_token };
  await useSession.getState().signIn(tokens, res.user, res.device_id);
}

/** `email` phải được trim trước khi gọi. Không gửi `push_token` (spec fe-auth §2.2). */
export async function signInWithPassword(email: string, password: string): Promise<LoginResponse> {
  const body: LoginRequest = { email, password, device: await buildDeviceInfo() };
  const res = await login(body);
  await persistSession(res);
  return res;
}

/**
 * Đăng nhập bằng Google trên mobile (doc 04 §4.11, §7 ý 9).
 * Trả `null` nếu người dùng bấm huỷ hoặc thiếu cấu hình client ID (không báo lỗi).
 */
export async function signInWithGoogle(): Promise<OAuthLoginResponse | null> {
  const webClientId = getGoogleWebClientId();
  if (!webClientId) return null;

  GoogleSignin.configure({ webClientId });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  let response;
  try {
    response = await GoogleSignin.signIn();
  } catch (err) {
    if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) return null;
    throw err;
  }

  if (isCancelledResponse(response)) return null;
  if (!isSuccessResponse(response) || !response.data.idToken) {
    throw new Error('GOOGLE_ID_TOKEN_MISSING');
  }

  const res = await loginWithGoogle({ id_token: response.data.idToken, device: await buildDeviceInfo() });
  await persistSession(res);
  return res;
}

/** Đăng xuất khỏi Google SDK để lần đăng nhập sau hiện lại bảng chọn tài khoản; luôn bỏ qua lỗi. */
export async function signOutGoogle(): Promise<void> {
  try {
    await GoogleSignin.signOut();
  } catch {
    // Bỏ qua lỗi (vd phiên không đăng nhập bằng Google hoặc môi trường chưa có Play Services).
  }
}

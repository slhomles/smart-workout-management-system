import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { AxiosError, AxiosHeaders } from 'axios';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';

import { useLogout } from '@/hooks/auth/useLogout';
import { GOOGLE_SIGN_IN_LABEL } from '@/screens/auth/GoogleSignInButton';
import LoginScreen from '@/screens/auth/LoginScreen';
import RegisterScreen from '@/screens/auth/RegisterScreen';
import { api } from '@/services/api/client';
import { getAccessToken, getDeviceId, getRefreshToken, saveTokens } from '@/services/api/session-storage';
import { loginWithGoogle, logout } from '@/services/auth';
import { useSession } from '@/store/session';
import type { OAuthLoginResponse } from '@/types/auth';
import { toDevicePlatform } from '@/utils/device';

jest.mock('@/services/auth', () => {
  const actual = jest.requireActual<typeof import('@/services/auth')>('@/services/auth');
  return { ...actual, loginWithGoogle: jest.fn(), logout: jest.fn() };
});
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));

jest.setTimeout(20_000);

const mockedLoginWithGoogle = jest.mocked(loginWithGoogle);
const mockedLogout = jest.mocked(logout);
const mockedConfigure = jest.mocked(GoogleSignin.configure);
const mockedHasPlayServices = jest.mocked(GoogleSignin.hasPlayServices);
const mockedSignIn = jest.mocked(GoogleSignin.signIn);
const mockedGoogleSignOut = jest.mocked(GoogleSignin.signOut);

const WEB_CLIENT_ID = 'test-web-client-id.apps.googleusercontent.com';
const OAUTH_RESPONSE: OAuthLoginResponse = {
  access_token: 'google-acc-1',
  refresh_token: 'google-ref-1',
  token_type: 'bearer',
  expires_in: 1800,
  device_id: 'dev-google-1',
  user: { id: '5eed0000-0000-4000-8000-000000000015', email: 'oauth@smartworkout.local', display_name: 'Vy', roles: ['user'] },
  is_new_user: false,
};

function apiError(status: number, code: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const data = { error: { code, message: `Server (${code})`, details: [], request_id: 'req-google' } };
  return new AxiosError('fail', 'ERR_BAD_RESPONSE', config, null, { status, statusText: '', headers: {}, config, data });
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const originalClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = WEB_CLIENT_ID;
  useSession.setState({ status: 'signedOut', user: null });
  mockedHasPlayServices.mockResolvedValue(true);
  mockedGoogleSignOut.mockResolvedValue(null);
});

afterAll(() => {
  if (originalClientId === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  else process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalClientId;
});

describe('Google Sign-In service', () => {
  afterEach(() => jest.restoreAllMocks());

  it('FEAUTH-G01 loginWithGoogle gọi POST /auth/oauth/google và trả res.data', async () => {
    const actualAuth = jest.requireActual<typeof import('@/services/auth')>('@/services/auth');
    const body = { id_token: 'id-tok-1', device: { device_id: null, platform: 'android' as const } };
    const spy = jest.spyOn(api, 'post').mockResolvedValue({ data: OAUTH_RESPONSE });

    await expect(actualAuth.loginWithGoogle(body)).resolves.toBe(OAUTH_RESPONSE);
    expect(spy).toHaveBeenCalledWith('/auth/oauth/google', body);
  });
});

describe('Google Sign-In trên màn Đăng nhập và Đăng ký', () => {
  it('FEAUTH-G02 thành công: cấu hình SDK, gọi API, lưu phiên và chuyển về trang chủ', async () => {
    await SecureStore.setItemAsync('device_id', 'dev-old');
    mockedSignIn.mockResolvedValue({
      type: 'success',
      data: {
        idToken: 'google-id-token-123',
        serverAuthCode: null,
        scopes: [],
        user: { id: '15', email: 'oauth@smartworkout.local', name: 'Vy', photo: null, familyName: null, givenName: null },
      },
    });
    mockedLoginWithGoogle.mockResolvedValue(OAUTH_RESPONSE);

    await renderWithQuery(<LoginScreen />);
    await fireEvent.press(screen.getByRole('button', { name: GOOGLE_SIGN_IN_LABEL }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(mockedConfigure).toHaveBeenCalledWith({ webClientId: WEB_CLIENT_ID });
    expect(mockedHasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
    expect(mockedLoginWithGoogle).toHaveBeenCalledWith({
      id_token: 'google-id-token-123',
      device: expect.objectContaining({ device_id: 'dev-old', platform: toDevicePlatform(Platform.OS) }),
    });
    expect(await getAccessToken()).toBe('google-acc-1');
    expect(await getRefreshToken()).toBe('google-ref-1');
    expect(await getDeviceId()).toBe('dev-google-1');
    expect(useSession.getState().status).toBe('signedIn');
    expect(useSession.getState().user).toEqual(OAUTH_RESPONSE.user);
  });

  it('FEAUTH-G03 bấm huỷ (cancelled response hoặc SIGN_IN_CANCELLED): không gọi API và không hiện lỗi', async () => {
    mockedSignIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
    await renderWithQuery(<LoginScreen />);

    await fireEvent.press(screen.getByRole('button', { name: GOOGLE_SIGN_IN_LABEL }));

    await waitFor(() => expect(mockedSignIn).toHaveBeenCalledTimes(1));
    expect(mockedLoginWithGoogle).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(useSession.getState().status).toBe('signedOut');

    mockedSignIn.mockRejectedValueOnce({ code: statusCodes.SIGN_IN_CANCELLED, message: 'Cancelled' });
    await fireEvent.press(screen.getByRole('button', { name: GOOGLE_SIGN_IN_LABEL }));

    await waitFor(() => expect(mockedSignIn).toHaveBeenCalledTimes(2));
    expect(mockedLoginWithGoogle).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('FEAUTH-G04 API trả oauth_token_invalid: hiện lỗi tiếng Việt, giữ signedOut', async () => {
    mockedSignIn.mockResolvedValue({
      type: 'success',
      data: {
        idToken: 'bad-id-token',
        serverAuthCode: null,
        scopes: [],
        user: { id: '15', email: 'oauth@smartworkout.local', name: 'Vy', photo: null, familyName: null, givenName: null },
      },
    });
    mockedLoginWithGoogle.mockRejectedValue(apiError(401, 'oauth_token_invalid'));

    await renderWithQuery(<RegisterScreen />);
    await fireEvent.press(screen.getByRole('button', { name: GOOGLE_SIGN_IN_LABEL }));

    expect(await screen.findByText('Đăng nhập Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.')).toBeTruthy();
    expect(useSession.getState().status).toBe('signedOut');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('FEAUTH-G05 nút bị khoá khi đang gửi và không gọi trùng', async () => {
    const pending = deferred<OAuthLoginResponse>();
    mockedSignIn.mockResolvedValue({
      type: 'success',
      data: {
        idToken: 'tok-lock',
        serverAuthCode: null,
        scopes: [],
        user: { id: '15', email: 'oauth@smartworkout.local', name: 'Vy', photo: null, familyName: null, givenName: null },
      },
    });
    mockedLoginWithGoogle.mockReturnValue(pending.promise);

    await renderWithQuery(<LoginScreen />);
    const button = screen.getByRole('button', { name: GOOGLE_SIGN_IN_LABEL });

    const firstPress = fireEvent.press(button);
    await waitFor(() => expect(mockedLoginWithGoogle).toHaveBeenCalledTimes(1));
    expect(button.props.accessibilityState).toEqual({ disabled: true, busy: true });

    await fireEvent.press(button);
    expect(mockedLoginWithGoogle).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(OAUTH_RESPONSE);
      await firstPress;
    });
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('FEAUTH-G06 ẩn nút Google khi thiếu EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = '';
    await renderWithQuery(<LoginScreen />);
    expect(screen.queryByRole('button', { name: GOOGLE_SIGN_IN_LABEL })).toBeNull();
  });
});

describe('Đăng xuất gọi GoogleSignin.signOut', () => {
  it('FEAUTH-G07 useLogout gọi GoogleSignin.signOut và vẫn đăng xuất kể cả khi Google signOut lỗi', async () => {
    await saveTokens({ access_token: 'acc-1', refresh_token: 'ref-1' }, 'dev-1');
    useSession.setState({ status: 'signedIn', user: OAUTH_RESPONSE.user });
    mockedLogout.mockResolvedValue({ is_revoked: true });
    mockedGoogleSignOut.mockRejectedValueOnce(new Error('not signed in'));

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = await renderHook(() => useLogout(), { wrapper });

    await act(async () => {
      await result.current.logout();
    });

    expect(mockedGoogleSignOut).toHaveBeenCalledTimes(1);
    expect(useSession.getState().status).toBe('signedOut');
    expect(router.replace).toHaveBeenCalledWith('/login');
  });
});

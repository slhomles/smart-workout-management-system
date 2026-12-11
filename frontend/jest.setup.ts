import { createElement as mockCreateElement } from 'react';
import { View as mockView } from 'react-native';

// Thiết lập chung cho jest (frontend-standards §6). File core.
// SecureStore giả bằng Map trong bộ nhớ: test không chạm Keychain/Keystore thật.
const mockSecureStore = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({ type: 'cancelled', data: null })),
    signOut: jest.fn(async () => null),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
  isSuccessResponse: (res: { type?: string } | null | undefined) => res?.type === 'success',
  isCancelledResponse: (res: { type?: string } | null | undefined) => res?.type === 'cancelled',
  isErrorWithCode: (err: unknown): err is { code: string } =>
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string',
}));

jest.mock('expo-video', () => ({
  useVideoPlayer: jest.fn(() => ({
    loop: false,
    currentTime: 0,
    seekBy: jest.fn(),
    play: jest.fn(),
    pause: jest.fn(),
  })),
  VideoView: (props: Record<string, unknown>) => mockCreateElement(mockView, props),
}));

beforeEach(() => {
  mockSecureStore.clear();
});

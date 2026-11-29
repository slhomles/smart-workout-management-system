/**
 * Layout `src/app/ai-trainer/_layout.tsx` (spec fe-ai-trainer §2.1, §6 ý 3, §5 AITR-08): chưa đăng nhập thì
 * chuyển về `/login`, đã đăng nhập thì dựng `Stack` ẩn header. `Redirect` và `Stack` là component giả ghi props.
 */
import { render } from '@testing-library/react-native';
import { Redirect, Stack } from 'expo-router';

import AiTrainerLayout from '@/app/ai-trainer/_layout';
import { AUTH_REQUIRED } from '@/constants/features';
import { useSession } from '@/store/session';

import { SESSION_USER } from '../test-utils/fe-workout-fixtures';

jest.mock('expo-router', () => ({
  Redirect: jest.fn(() => null),
  Stack: jest.fn(() => null),
}));

// Cố định cờ để test không phụ thuộc giá trị hiện tại của `features.ts`.
jest.mock('@/constants/features', () => ({ AUTH_REQUIRED: true }));

const mockedRedirect = jest.mocked(Redirect);
const mockedStack = jest.mocked(Stack);

function lastProps(component: jest.Mock): Record<string, unknown> {
  const call = component.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('ai-trainer/_layout (spec fe-ai-trainer §2.1)', () => {
  afterEach(() => {
    jest.clearAllMocks();
    useSession.setState({ status: 'loading', user: null });
  });

  it('AITR-08 chưa đăng nhập: render Redirect về /login, không render Stack', async () => {
    expect(AUTH_REQUIRED).toBe(true);
    useSession.setState({ status: 'signedOut', user: null });

    await render(<AiTrainerLayout />);

    expect(mockedRedirect).toHaveBeenCalled();
    expect(lastProps(mockedRedirect as unknown as jest.Mock).href).toBe('/login');
    expect(mockedStack).not.toHaveBeenCalled();
  });

  it('AITR-08 đã đăng nhập: render Stack với headerShown false, không Redirect', async () => {
    useSession.setState({ status: 'signedIn', user: SESSION_USER });

    await render(<AiTrainerLayout />);

    expect(mockedStack).toHaveBeenCalled();
    const screenOptions = lastProps(mockedStack as unknown as jest.Mock).screenOptions as { headerShown?: boolean };
    expect(screenOptions.headerShown).toBe(false);
    expect(mockedRedirect).not.toHaveBeenCalled();
  });
});

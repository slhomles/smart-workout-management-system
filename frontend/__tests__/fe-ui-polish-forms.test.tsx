/**
 * Form theo frontend-standards §10.2, §10.3 (spec fe-ui-polish §5 UIP-07, UIP-08, UIP-09): nút gửi khoá khi API
 * chưa trả, ô nhập đúng bàn phím và gợi ý tự điền, màn form bọc `KeyboardAvoidingView`, đăng xuất mọi thiết bị
 * phải qua hộp xác nhận.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import LoginScreen from '@/screens/auth/LoginScreen';
import RegisterScreen from '@/screens/auth/RegisterScreen';
import RecordWeightScreen from '@/screens/dashboard/RecordWeightScreen';
import ChangePasswordScreen from '@/screens/profile/ChangePasswordScreen';
import DevicesScreen from '@/screens/profile/DevicesScreen';
import { saveTokens } from '@/services/api/session-storage';
import { changePassword, getMe, login, logoutAll, register } from '@/services/auth';
import { createMeasurement } from '@/services/dashboard';
import { createSet } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import { useSession } from '@/store/session';

import {
  cleanupClients,
  deferred,
  DEMO_ME,
  flushPromises,
  networkError,
  neverResolves,
  renderWithClient,
  SESSION_USER,
} from '../test-utils/fe-dashboard-fixtures';
import {
  cleanupClients as cleanupWorkoutClients,
  fakeDateOnly,
  NOW,
  resetWorkoutState,
  TARGETS,
} from '../test-utils/fe-workout-fixtures';
import { mockSessionApi, renderSessionScreen, WAIT, waitForPrevious } from '../test-utils/fe-workout-session-screen';

jest.mock('@/services/auth');
jest.mock('@/services/dashboard');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test (cùng cách của test màn đang tập).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

// Dữ liệu giả theo persona seed "demo" (spec fe-auth §5); email đăng ký là địa chỉ mẫu, không phải người thật.
const DEMO_EMAIL = 'demo@smartworkout.local';
const DEMO_PASSWORD = 'Demo@123';
const NEW_EMAIL = 'moi.user@example.com';
const NEW_PASSWORD = 'Moi@12345';
const KEYBOARD_AVOIDING = 'keyboard-avoiding-view';

function button(name: string) {
  return screen.getByRole('button', { name });
}

function input(label: string) {
  return screen.getByLabelText(label);
}

async function fill(values: Record<string, string>): Promise<void> {
  for (const [label, text] of Object.entries(values)) await fireEvent.changeText(input(label), text);
}

type Pending = ReturnType<typeof deferred<never>>;

/** Sau lần bấm đầu (API, hàm đã `jest.mock`, còn treo): nút báo khoá và bấm lần hai không gọi API thêm. */
async function expectSecondPressIgnored(label: string, api: unknown): Promise<void> {
  expect(api).toHaveBeenCalledTimes(1);
  expect(button(label)).toBeDisabled();
  expect(button(label).props.accessibilityState).toMatchObject({ disabled: true, busy: true });

  await fireEvent.press(button(label));
  await flushPromises();
  expect(api).toHaveBeenCalledTimes(1);
}

/**
 * Form có hàm gửi bất đồng bộ: lần bấm đầu chờ tới khi API xong nên không await; cuối test cho API lỗi để
 * đóng lần bấm đó.
 */
async function expectLockedWhilePending(label: string, api: unknown, pending: Pending): Promise<void> {
  const firstPress = fireEvent.press(button(label));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(1), WAIT);

  await expectSecondPressIgnored(label, api);

  await act(async () => {
    pending.reject(networkError());
    await firstPress;
  });
}

/** Ô nhập phải nằm trong `KeyboardAvoidingView` của `Screen`. */
function expectInsideKeyboardAvoiding(label: string): void {
  expect(within(screen.getByTestId(KEYBOARD_AVOIDING)).getByLabelText(label)).toBeTruthy();
}

beforeEach(async () => {
  jest.clearAllMocks();
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  await saveTokens({ access_token: 'a', refresh_token: 'r-1' }, 'dev-9');
  jest.mocked(getMe).mockResolvedValue(DEMO_ME);
});

afterEach(async () => {
  // Hai bộ fixture giữ hai danh sách QueryClient riêng; xoá cả hai để timer `gcTime` không giữ jest.
  await cleanupClients();
  await cleanupWorkoutClients();
  jest.useRealTimers();
});

describe('UIP-07 nút gửi khoá khi API chưa trả về', () => {
  it('UIP-07 Đăng nhập: nút khoá khi login treo, bấm lần hai không gọi login thêm', async () => {
    const pending = deferred<never>();
    jest.mocked(login).mockReturnValue(pending.promise);
    await renderWithClient(<LoginScreen />);
    await fill({ Email: DEMO_EMAIL, 'Mật khẩu': DEMO_PASSWORD });

    expect(button('Đăng nhập')).not.toBeDisabled();
    await expectLockedWhilePending('Đăng nhập', login, pending);
  });

  it('UIP-07 Đăng ký: nút khoá khi register treo, bấm lần hai không gọi register thêm', async () => {
    const pending = deferred<never>();
    jest.mocked(register).mockReturnValue(pending.promise);
    await renderWithClient(<RegisterScreen />);
    await fill({
      Email: NEW_EMAIL,
      'Tên hiển thị': 'Mới',
      'Họ và tên': 'Người Dùng Mới',
      'Mật khẩu': NEW_PASSWORD,
      'Nhập lại mật khẩu': NEW_PASSWORD,
    });

    expect(button('Đăng ký')).not.toBeDisabled();
    await expectLockedWhilePending('Đăng ký', register, pending);
  });

  it('UIP-07 Đổi mật khẩu: nút khoá khi changePassword treo, bấm lần hai không gọi thêm', async () => {
    const pending = deferred<never>();
    jest.mocked(changePassword).mockReturnValue(pending.promise);
    await renderWithClient(<ChangePasswordScreen />);
    await fill({ 'Mật khẩu hiện tại': DEMO_PASSWORD, 'Mật khẩu mới': NEW_PASSWORD, 'Nhập lại mật khẩu mới': NEW_PASSWORD });

    expect(button('Đổi mật khẩu')).not.toBeDisabled();
    await expectLockedWhilePending('Đổi mật khẩu', changePassword, pending);
  });

  it('UIP-07 Ghi cân nặng: nút "Lưu" khoá khi createMeasurement treo, bấm lần hai không gọi thêm', async () => {
    const pending = deferred<never>();
    jest.mocked(createMeasurement).mockReturnValue(pending.promise);
    await renderWithClient(<RecordWeightScreen />);
    await screen.findByLabelText('Cân nặng', {}, WAIT);
    await fill({ 'Cân nặng': '70,5' });

    expect(button('Lưu')).not.toBeDisabled();
    await expectLockedWhilePending('Lưu', createMeasurement, pending);
  });

  it('UIP-07 Lưu hiệp: nút "Xác nhận hiệp 1" khoá khi createSet treo, bấm lần hai không gọi thêm', async () => {
    fakeDateOnly(NOW);
    resetWorkoutState();
    mockSessionApi();
    useActiveWorkout.setState({ sessionId: 'ws-cur', targets: TARGETS });
    jest.mocked(createSet).mockReturnValue(neverResolves());
    await renderSessionScreen();
    await waitForPrevious();
    await waitFor(() => expect(input('Mức tạ').props.value).toBe('60'), WAIT);

    expect(button('Xác nhận hiệp 1')).not.toBeDisabled();
    // Nút này gọi `mutate` đồng bộ nên lần bấm đầu xong ngay, await được; `isPending` của React Query về ở lượt
    // hẹn giờ kế tiếp nên xả trong `act` trước khi kiểm nút.
    await fireEvent.press(button('Xác nhận hiệp 1'));
    await flushPromises();
    await expectSecondPressIgnored('Xác nhận hiệp 1', createSet);
  });
});

describe('UIP-08 ô nhập đúng bàn phím, gợi ý tự điền và tránh bàn phím', () => {
  it('UIP-08 Đăng nhập: email và mật khẩu đúng loại, form trong KeyboardAvoidingView', async () => {
    await renderWithClient(<LoginScreen />);

    expect(input('Email').props).toMatchObject({
      keyboardType: 'email-address',
      autoCapitalize: 'none',
      autoComplete: 'email',
      textContentType: 'emailAddress',
    });
    expect(input('Mật khẩu').props).toMatchObject({ secureTextEntry: true, textContentType: 'password' });
    expectInsideKeyboardAvoiding('Email');
    expectInsideKeyboardAvoiding('Mật khẩu');
  });

  it('UIP-08 Đăng ký: email đúng loại, hai ô mật khẩu là mật khẩu mới, form trong KeyboardAvoidingView', async () => {
    await renderWithClient(<RegisterScreen />);

    expect(input('Email').props).toMatchObject({
      keyboardType: 'email-address',
      autoCapitalize: 'none',
      autoComplete: 'email',
      textContentType: 'emailAddress',
    });
    for (const label of ['Mật khẩu', 'Nhập lại mật khẩu']) {
      expect(input(label).props).toMatchObject({ secureTextEntry: true, textContentType: 'newPassword' });
      expectInsideKeyboardAvoiding(label);
    }
  });

  it('UIP-08 Đổi mật khẩu: ô hiện tại là password, hai ô mới là newPassword, trong KeyboardAvoidingView', async () => {
    await renderWithClient(<ChangePasswordScreen />);

    expect(input('Mật khẩu hiện tại').props).toMatchObject({ secureTextEntry: true, textContentType: 'password' });
    for (const label of ['Mật khẩu mới', 'Nhập lại mật khẩu mới']) {
      expect(input(label).props).toMatchObject({ secureTextEntry: true, textContentType: 'newPassword' });
    }
    expectInsideKeyboardAvoiding('Mật khẩu hiện tại');
  });

  it('UIP-08 Ghi cân nặng: ô cân nặng decimal-pad, trong KeyboardAvoidingView', async () => {
    await renderWithClient(<RecordWeightScreen />);
    await screen.findByLabelText('Cân nặng', {}, WAIT);

    expect(input('Cân nặng').props.keyboardType).toBe('decimal-pad');
    expectInsideKeyboardAvoiding('Cân nặng');
  });

  it('UIP-08 Lưu hiệp: số rep number-pad, mức tạ decimal-pad, trong KeyboardAvoidingView', async () => {
    fakeDateOnly(NOW);
    resetWorkoutState();
    mockSessionApi();
    await renderSessionScreen();
    await screen.findByLabelText('Số rep', {}, WAIT);

    expect(input('Số rep').props.keyboardType).toBe('number-pad');
    expect(input('Mức tạ').props.keyboardType).toBe('decimal-pad');
    expectInsideKeyboardAvoiding('Số rep');
    expectInsideKeyboardAvoiding('Mức tạ');
  });
});

describe('UIP-09 đăng xuất khỏi mọi thiết bị phải xác nhận', () => {
  let alertSpy: jest.SpiedFunction<typeof Alert.alert>;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.mocked(logoutAll).mockReturnValue(neverResolves());
  });

  afterEach(() => alertSpy.mockRestore());

  /** Bấm nút trên màn Thiết bị đăng nhập rồi trả mảng nút của hộp xác nhận (tham số thứ 3 của `Alert.alert`). */
  async function openConfirm(): Promise<AlertButton[]> {
    await renderWithClient(<DevicesScreen />);
    await fireEvent.press(button('Đăng xuất khỏi mọi thiết bị'));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    return alertSpy.mock.calls[0]?.[2] ?? [];
  }

  function confirmButton(buttons: AlertButton[]): AlertButton {
    const found = buttons.find((item) => item.style !== 'cancel');
    if (!found) throw new Error('Hộp xác nhận không có nút xác nhận');
    return found;
  }

  it('UIP-09 bấm nút: hiện hộp xác nhận có nút huỷ, chưa gọi API', async () => {
    const buttons = await openConfirm();

    expect(buttons.some((item) => item.style === 'cancel')).toBe(true);
    expect(logoutAll).not.toHaveBeenCalled();
  });

  it('UIP-09 chọn huỷ: không gọi logoutAll', async () => {
    const buttons = await openConfirm();
    const cancel = buttons.find((item) => item.style === 'cancel');

    await act(async () => {
      cancel?.onPress?.();
    });
    await flushPromises();

    expect(cancel).toBeDefined();
    expect(logoutAll).not.toHaveBeenCalled();
  });

  it('UIP-09 chọn xác nhận: gọi logoutAll đúng 1 lần', async () => {
    const buttons = await openConfirm();

    await act(async () => {
      confirmButton(buttons).onPress?.();
    });
    await flushPromises();

    expect(logoutAll).toHaveBeenCalledTimes(1);
  });
});

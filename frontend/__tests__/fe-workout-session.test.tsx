import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { createSet, getSession, listSessions } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';

import {
  apiError,
  cleanupClients,
  exerciseSet,
  fakeDateOnly,
  flushPromises,
  networkError,
  neverResolves,
  NOW,
  OTHER_ME,
  resetWorkoutState,
  TARGETS,
  WS_CUR,
  WS_DONE,
} from '../test-utils/fe-workout-fixtures';
import {
  mockSessionApi,
  renderSessionScreen,
  sessionWithSets,
  setRow,
  WAIT,
  waitForPrevious,
} from '../test-utils/fe-workout-session-screen';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test; mock trong file test theo spec §5 (không sửa jest.setup.ts).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedGetSession = jest.mocked(getSession);
const mockedListSessions = jest.mocked(listSessions);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const PUSH_NAME = 'Push – Ngực/Vai/Tay sau';
const BENCH_NAME = 'Đẩy ngực với tạ đòn';
const INCLINE_NAME = 'Đẩy ngực dốc lên tạ đơn';
const READY_TITLE = 'ĐÃ SẴN SÀNG TẬP!';

function button(label: string) {
  return screen.getByRole('button', { name: label });
}

function inputValue(label: string): unknown {
  return screen.getByLabelText(label).props.value;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Đang tập: trạng thái và chuyển màn (spec §2.2 "Đang tập")', () => {
  beforeEach(() => {
    fakeDateOnly(NOW);
    // `listSessions` (completed) trả [] cho mọi ca của FEWO-16 (spec §5).
    mockSessionApi({ previous: [] });
  });

  it('FEWO-16 (a) getSession còn chờ: có "Đang tải..."', async () => {
    mockedGetSession.mockReturnValue(neverResolves());
    await renderSessionScreen();
    // Cho `/auth/me` trả về trong act: màn vẫn chờ buổi tập.
    await flushPromises();

    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(screen.queryByText('Bài 1/2')).toBeNull();
  });

  it('FEWO-16 (b) 404 workout_session_not_found: "Không tìm thấy buổi tập", "Về trang chủ" gọi router.replace("/")', async () => {
    mockedGetSession.mockRejectedValue(apiError(404, 'workout_session_not_found'));
    await renderSessionScreen();

    expect(await screen.findByText('Không tìm thấy buổi tập', {}, WAIT)).toBeTruthy();

    await fireEvent.press(button('Về trang chủ'));

    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('FEWO-16 (c) lỗi mạng rồi bấm "Thử lại": hiện "Bài 1/2"', async () => {
    mockedGetSession.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(WS_CUR);
    await renderSessionScreen();

    expect(await screen.findByText('Không kết nối được máy chủ', {}, WAIT)).toBeTruthy();

    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByText('Bài 1/2', {}, WAIT)).toBeTruthy();
    expect(mockedGetSession).toHaveBeenCalledTimes(2);
    expect(mockedGetSession).toHaveBeenCalledWith('ws-cur');
  });

  it('FEWO-16 (d) buổi đã kết thúc: router.replace("/workout/summary/ws-cur")', async () => {
    mockedGetSession.mockResolvedValue(WS_DONE);
    await renderSessionScreen();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/summary/ws-cur'), WAIT);
    expect(screen.queryByText('Bài 1/2')).toBeNull();
  });

  it('FEWO-16 (e) ws-cur, store trống: tên buổi, "Bài 1/2", chip bài đầu được chọn, không có màn sẵn sàng, có "Xác nhận hiệp 1"', async () => {
    await renderSessionScreen();

    expect(await screen.findByText('Bài 1/2', {}, WAIT)).toBeTruthy();
    expect(screen.getByText(PUSH_NAME)).toBeTruthy();
    expect(button(BENCH_NAME).props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    expect(button(INCLINE_NAME).props.accessibilityState).toEqual(expect.objectContaining({ selected: false }));
    expect(screen.queryByText(READY_TITLE)).toBeNull();
    expect(button('Xác nhận hiệp 1')).toBeTruthy();
  });
});

describe('Đang tập: màn sẵn sàng (spec §2.2 "Sẵn sàng")', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    mockSessionApi({ previous: [] });
    useActiveWorkout.setState({ sessionId: 'ws-cur', targets: TARGETS, readyEndsAt: NOW.getTime() + 10_000 });
  });

  it('FEWO-17 (a) đếm ngược từ thời điểm kết thúc; "Bắt đầu ngay" xoá readyEndsAt và hiện bảng hiệp', async () => {
    await renderSessionScreen();

    expect(await screen.findByText(READY_TITLE, {}, WAIT)).toBeTruthy();
    expect(screen.getByText(BENCH_NAME)).toBeTruthy();
    expect(screen.getByLabelText('Còn 10 giây')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });

    expect(screen.getByLabelText('Còn 7 giây')).toBeTruthy();

    await fireEvent.press(button('Bắt đầu ngay'));

    expect(await screen.findByRole('button', { name: 'Xác nhận hiệp 1' }, WAIT)).toBeTruthy();
    expect(screen.queryByText(READY_TITLE)).toBeNull();
    expect(useActiveWorkout.getState().readyEndsAt).toBeNull();
  });

  it('FEWO-17 (b) hết 10 giây: tự về bảng hiệp, không còn "ĐÃ SẴN SÀNG TẬP!"', async () => {
    await renderSessionScreen();
    expect(await screen.findByText(READY_TITLE, {}, WAIT)).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });

    expect(await screen.findByRole('button', { name: 'Xác nhận hiệp 1' }, WAIT)).toBeTruthy();
    expect(screen.queryByText(READY_TITLE)).toBeNull();
    expect(useActiveWorkout.getState().readyEndsAt).toBeNull();
  });
});

describe('Đang tập: bảng hiệp mục tiêu / lần trước / hôm nay (spec §2.2 "Bảng hiệp")', () => {
  beforeEach(() => {
    fakeDateOnly(NOW);
    mockSessionApi();
    useActiveWorkout.setState({ sessionId: 'ws-cur', targets: TARGETS });
  });

  it('FEWO-18 (a) me demo: 4 hàng theo mục tiêu, lần trước của ws-prev, ô nhập điền sẵn 8 và 60 kg', async () => {
    await renderSessionScreen();
    await waitForPrevious();

    expect(mockedListSessions).toHaveBeenCalledWith({ status: 'completed', limit: 5 });
    for (const title of ['Hiệp', 'Mục tiêu', 'Lần trước', 'Hôm nay']) expect(screen.getByText(title)).toBeTruthy();
    for (const setNo of [1, 2, 3, 4]) expect(screen.getByLabelText(`Hiệp ${setNo}`)).toBeTruthy();
    expect(screen.queryByLabelText('Hiệp 5')).toBeNull();
    expect(setRow(1).getByText('6–8 rep')).toBeTruthy();
    expect(setRow(1).getByText('8 × 60 kg')).toBeTruthy();
    expect(setRow(3).getByText('7 × 60 kg')).toBeTruthy();
    expect(setRow(4).getAllByText('—').length).toBeGreaterThan(0);
    expect(setRow(4).queryByText(/× 60 kg/)).toBeNull();
    await waitFor(() => expect(inputValue('Mức tạ')).toBe('60'), WAIT);
    expect(inputValue('Số rep')).toBe('8');
    expect(screen.getByText('kg')).toBeTruthy();
    expect(screen.getByText('Đã ghi 0/4 hiệp')).toBeTruthy();
    expect(createSet).not.toHaveBeenCalled();
  });

  it('FEWO-18 (b) store trống (mở lại app): 3 hàng mặc định, cột mục tiêu "—"', async () => {
    useActiveWorkout.getState().reset();
    await renderSessionScreen();
    await waitForPrevious();

    for (const setNo of [1, 2, 3]) expect(screen.getByLabelText(`Hiệp ${setNo}`)).toBeTruthy();
    expect(screen.queryByLabelText('Hiệp 4')).toBeNull();
    // Hàng 1: "Lần trước" là "8 × 60 kg"; "Mục tiêu" và "Hôm nay" là "—".
    expect(setRow(1).getAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('6–8 rep')).toBeNull();
    expect(screen.getByText('Đã ghi 0/3 hiệp')).toBeTruthy();
  });

  it('FEWO-18 (c) se-1 đã ghi hiệp 1: "8 × 62,5 kg", nút "Xoá hiệp 1", ô nhập chuyển sang hiệp 2', async () => {
    const logged = exerciseSet({ id: 101, set_no: 1, reps: 8, weight_kg: 62.5 });
    mockSessionApi({ current: sessionWithSets({ 'se-1': [logged] }) });
    await renderSessionScreen();
    await waitForPrevious();

    expect(setRow(1).getByText('8 × 62,5 kg')).toBeTruthy();
    expect(setRow(1).getByRole('button', { name: 'Xoá hiệp 1' })).toBeTruthy();
    expect(button('Xác nhận hiệp 2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xác nhận hiệp 1' })).toBeNull();
    expect(screen.getByText('Đã ghi 1/4 hiệp')).toBeTruthy();
  });

  it('FEWO-18 (d) me imperial: suffix "lb", "Mức tạ" điền sẵn "132,3", lần trước "8 × 132,3 lb"', async () => {
    mockSessionApi({ me: OTHER_ME });
    await renderSessionScreen();
    await waitForPrevious('8 × 132,3 lb');

    expect(setRow(1).getByText('8 × 132,3 lb')).toBeTruthy();
    await waitFor(() => expect(inputValue('Mức tạ')).toBe('132,3'), WAIT);
    expect(screen.getByText('lb')).toBeTruthy();
    expect(screen.queryByText('kg')).toBeNull();
  });
});

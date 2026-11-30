import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { createSet, finishSession, getSession } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { ExerciseSet, WorkoutSession } from '@/types/workout';

import {
  apiError,
  cleanupClients,
  exerciseSet,
  fakeDateOnly,
  flushPromises,
  networkError,
  NOW,
  resetWorkoutState,
  TARGETS,
  WS_CUR,
  WS_DONE,
  WS_PREV,
} from '../test-utils/fe-workout-fixtures';
import {
  button,
  mockSessionApi,
  renderSessionScreen,
  sessionWithSets,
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

const mockedCreateSet = jest.mocked(createSet);
const mockedFinishSession = jest.mocked(finishSession);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.2, §2.4, §5.
const REST_TITLE = 'NGHỈ';
const NEXT_SET_2 = 'TIẾP THEO 1/2: Đẩy ngực với tạ đòn – hiệp 2';
const CONFIRM_PARTIAL = 'Còn 6 hiệp chưa ghi. Kết thúc và lưu phần đã tập?';
const CONFIRM_ABANDON = 'Bạn chưa ghi hiệp nào. Huỷ buổi tập này?';

function benchSet(setNo: number): ExerciseSet {
  return exerciseSet({ id: 100 + setNo, set_no: setNo, reps: 8, weight_kg: 60 });
}

/** `getSession("ws-cur")` lần đầu trả ws-cur, các lần sau trả ws-cur đã ghi hiệp 1 của se-1 (spec FEWO-20). */
function mockSessionAfterFirstSet(): void {
  const afterFirstSet = sessionWithSets({ 'se-1': [benchSet(1)] });
  let currentCalls = 0;
  jest.mocked(getSession).mockImplementation(async (id: string): Promise<WorkoutSession> => {
    if (id === WS_PREV.id) return WS_PREV;
    currentCalls += 1;
    return currentCalls === 1 ? WS_CUR : afterFirstSet;
  });
}

/** Cho mutation chạy hết chuỗi promise mà KHÔNG tiến đồng hồ giả (giữ `Date.now()` đứng yên). */
async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let step = 0; step < 20; step += 1) await Promise.resolve();
  });
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

/**
 * Render, chờ bảng hiệp, rồi đặt lại đồng hồ về `NOW` (các lần `findBy` khi tải đã tiến đồng hồ giả vài chục ms)
 * và xác nhận hiệp 1: đồng hồ nghỉ bắt đầu đúng tại `NOW`.
 */
async function confirmFirstSetAtNow() {
  const result = await renderSessionScreen();
  await waitForPrevious();
  jest.setSystemTime(NOW);
  await fireEvent.press(button('Xác nhận hiệp 1'));
  await flushMicrotasks();
  return result;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Đang tập: đồng hồ nghỉ (spec §2.2 "Nghỉ"; AGENT_RESOURCES.md §3.1)', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    mockSessionApi();
    mockSessionAfterFirstSet();
    mockedCreateSet.mockResolvedValue({ ...benchSet(1), rep_events: [] });
    useActiveWorkout.setState({ sessionId: 'ws-cur', targets: TARGETS });
  });

  it('FEWO-20 (a) nghỉ 02:30 lưu thời điểm kết thúc; +20s; render lại vẫn đúng giờ; hết giờ về bảng hiệp 2', async () => {
    const first = await confirmFirstSetAtNow();

    expect(useActiveWorkout.getState().restEndsAt).toBe(NOW.getTime() + 150_000);
    expect(screen.getByText(REST_TITLE)).toBeTruthy();
    expect(screen.getByText('02:30')).toBeTruthy();
    expect(await screen.findByText(NEXT_SET_2, {}, WAIT)).toBeTruthy();
    expect(screen.getByText('02:30')).toBeTruthy();

    await advance(60_000);
    expect(screen.getByText('01:30')).toBeTruthy();

    await fireEvent.press(button('Thêm 20 giây'));
    expect(screen.getByText('01:50')).toBeTruthy();
    expect(useActiveWorkout.getState().restEndsAt).toBe(NOW.getTime() + 170_000);

    await first.unmount();
    await renderSessionScreen();
    expect(await screen.findByText(REST_TITLE, {}, WAIT)).toBeTruthy();
    expect(screen.getByText('01:50')).toBeTruthy();

    await advance(110_000);

    expect(await screen.findByRole('button', { name: 'Xác nhận hiệp 2' }, WAIT)).toBeTruthy();
    expect(screen.queryByText(REST_TITLE)).toBeNull();
    expect(useActiveWorkout.getState().restEndsAt).toBeNull();
    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
  });

  it('FEWO-20 (b) bấm "Bỏ qua": xoá đồng hồ nghỉ, về bảng với "Xác nhận hiệp 2"', async () => {
    await confirmFirstSetAtNow();
    expect(await screen.findByText(NEXT_SET_2, {}, WAIT)).toBeTruthy();

    await fireEvent.press(button('Bỏ qua nghỉ'));

    expect(await screen.findByRole('button', { name: 'Xác nhận hiệp 2' }, WAIT)).toBeTruthy();
    expect(screen.queryByText(REST_TITLE)).toBeNull();
    expect(useActiveWorkout.getState().restEndsAt).toBeNull();
  });

  it('FEWO-20 (c) bài không có mục tiêu nghỉ: không bật đồng hồ', async () => {
    useActiveWorkout.setState({ targets: { 'se-2': TARGETS['se-2']! } });
    await confirmFirstSetAtNow();

    expect(await screen.findByRole('button', { name: 'Xác nhận hiệp 2' }, WAIT)).toBeTruthy();
    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(REST_TITLE)).toBeNull();
    expect(useActiveWorkout.getState().restEndsAt).toBeNull();
  });
});

describe('Đang tập: kết thúc buổi (spec §2.2 "Kết thúc")', () => {
  beforeEach(() => {
    fakeDateOnly(NOW);
    useActiveWorkout.setState({ sessionId: 'ws-cur', targets: TARGETS });
  });

  /** `mockSessionApi` xoá mock `finishSession`, nên đặt kết quả `finishSession` SAU hàm này. */
  function mockSessionWith(setsByExercise: Record<string, ExerciseSet[]>): void {
    mockSessionApi({ current: sessionWithSets(setsByExercise) });
  }

  async function renderUntilFinishButton() {
    const result = await renderSessionScreen();
    await screen.findByRole('button', { name: 'Kết thúc buổi tập' }, WAIT);
    return { ...result, invalidate: jest.spyOn(result.client, 'invalidateQueries') };
  }

  it('FEWO-22 (a) còn hiệp chưa ghi: hỏi xác nhận; "Tập tiếp" đóng khung; "Kết thúc" lưu, xoá store, sang tổng kết', async () => {
    mockSessionWith({ 'se-1': [benchSet(1)] });
    mockedFinishSession.mockResolvedValue(WS_DONE);
    const { invalidate } = await renderUntilFinishButton();

    await fireEvent.press(button('Kết thúc buổi tập'));
    expect(screen.getByText(CONFIRM_PARTIAL)).toBeTruthy();

    await fireEvent.press(button('Tập tiếp'));
    expect(screen.queryByText(CONFIRM_PARTIAL)).toBeNull();
    expect(mockedFinishSession).not.toHaveBeenCalled();

    await fireEvent.press(button('Kết thúc buổi tập'));
    await fireEvent.press(button('Kết thúc'));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/summary/ws-cur'), WAIT);
    expect(mockedFinishSession).toHaveBeenCalledTimes(1);
    expect(mockedFinishSession).toHaveBeenCalledWith('ws-cur', { status: 'completed' });
    expect(useActiveWorkout.getState().sessionId).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workout-sessions'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['scheduled-workouts'] });
  });

  it('FEWO-22 (b) đã ghi đủ mọi hàng: không hỏi, finishSession completed ngay', async () => {
    mockSessionWith({
      'se-1': [1, 2, 3, 4].map(benchSet),
      'se-2': [1, 2, 3].map((setNo) => exerciseSet({ id: 200 + setNo, set_no: setNo, reps: 10, weight_kg: 20 })),
    });
    mockedFinishSession.mockResolvedValue(WS_DONE);
    await renderUntilFinishButton();

    await fireEvent.press(button('Kết thúc buổi tập'));

    await waitFor(() => expect(mockedFinishSession).toHaveBeenCalledTimes(1), WAIT);
    expect(mockedFinishSession).toHaveBeenCalledWith('ws-cur', { status: 'completed' });
    expect(screen.queryByText(/hiệp chưa ghi/)).toBeNull();
    expect(screen.queryByText(CONFIRM_ABANDON)).toBeNull();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/summary/ws-cur'), WAIT);
  });

  it('FEWO-22 (c) chưa ghi hiệp nào: hỏi huỷ; "Huỷ buổi tập" gửi abandoned và về trang chủ', async () => {
    mockSessionWith({});
    mockedFinishSession.mockResolvedValue({ ...WS_DONE, status: 'abandoned' });
    await renderUntilFinishButton();

    await fireEvent.press(button('Kết thúc buổi tập'));
    expect(screen.getByText(CONFIRM_ABANDON)).toBeTruthy();

    await fireEvent.press(button('Huỷ buổi tập'));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'), WAIT);
    expect(mockedFinishSession).toHaveBeenCalledTimes(1);
    expect(mockedFinishSession).toHaveBeenCalledWith('ws-cur', { status: 'abandoned' });
    expect(useActiveWorkout.getState().sessionId).toBeNull();
    await flushPromises();
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('FEWO-22 (d) lỗi 409 thì tải lại buổi; lỗi mạng thì hiện thông điệp, không điều hướng', async () => {
    mockSessionWith({ 'se-1': [benchSet(1)] });
    mockedFinishSession
      .mockRejectedValueOnce(apiError(409, 'session_not_in_progress'))
      .mockRejectedValueOnce(networkError());
    const { invalidate } = await renderUntilFinishButton();

    await fireEvent.press(button('Kết thúc buổi tập'));
    await fireEvent.press(button('Kết thúc'));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workout-sessions', 'ws-cur'] }), WAIT);
    await flushPromises();

    await fireEvent.press(button('Kết thúc'));

    expect(await screen.findByText('Không kết nối được máy chủ', {}, WAIT)).toBeTruthy();
    expect(mockedFinishSession).toHaveBeenCalledTimes(2);
    expect(router.replace).not.toHaveBeenCalled();
    expect(useActiveWorkout.getState().sessionId).toBe('ws-cur');
  });
});

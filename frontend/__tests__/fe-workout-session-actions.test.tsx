import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { createSet, deleteSet, finishSession, startSession } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { ExerciseSetDetail, WorkoutSession } from '@/types/workout';

import {
  apiError,
  cleanupClients,
  deferred,
  exerciseSet,
  fakeDateOnly,
  flushPromises,
  networkError,
  neverResolves,
  NOW,
  OTHER_ME,
  PLANK,
  PLANK_TARGET,
  resetWorkoutState,
  sessionExercise,
  TARGETS,
  WS_CUR,
} from '../test-utils/fe-workout-fixtures';
import {
  button,
  inputValue,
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
const mockedDeleteSet = jest.mocked(deleteSet);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.3, §2.4 (không dùng lại hằng của code để bắt lỗi chính tả).
const REPS_ERROR = 'Số rep phải là số nguyên từ 1 đến 1000';
const WEIGHT_ERROR = 'Mức tạ phải từ 0 đến 1000 kg';
const DURATION_ERROR = 'Số giây phải là số nguyên từ 1 đến 86400';
const ENDED_ERROR = 'Buổi tập đã kết thúc, không ghi thêm được';

/** ws-cur thêm bài thứ ba `se-3` (PLANK, chưa ghi hiệp) cho FEWO-19 (d), (e). */
const WS_WITH_PLANK: WorkoutSession = {
  ...WS_CUR,
  exercise_count: 3,
  exercises: [...WS_CUR.exercises, sessionExercise({ id: 'se-3', exercise: PLANK, order_no: 3 })],
};

function setDetail(input: Parameters<typeof exerciseSet>[0]): ExerciseSetDetail {
  return { ...exerciseSet(input), rep_events: [] };
}

/** Body của lần gọi `createSet` thứ `index` (tham số thứ 3). */
function sentBody(index = 0): unknown {
  return mockedCreateSet.mock.calls[index]![2];
}

async function openPlank(): Promise<void> {
  await fireEvent.press(button('Plank'));
  await waitFor(() => expect(inputValue('Số giây')).toBe('30'), WAIT);
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Đang tập: xác nhận hiệp (spec §2.2 "Xác nhận hiệp")', () => {
  beforeEach(() => {
    fakeDateOnly(NOW);
    mockSessionApi();
    useActiveWorkout.setState({ sessionId: 'ws-cur', targets: TARGETS });
  });

  it('FEWO-19 (a) bấm 2 lần khi còn chờ: createSet đúng 1 lần với giá trị điền sẵn; resolve thì invalidate buổi', async () => {
    const pending = deferred<ExerciseSetDetail>();
    mockedCreateSet.mockReturnValue(pending.promise);
    const { client } = await renderSessionScreen();
    await waitForPrevious();
    await waitFor(() => expect(inputValue('Mức tạ')).toBe('60'), WAIT);
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    await fireEvent.press(button('Xác nhận hiệp 1'));
    await fireEvent.press(button('Xác nhận hiệp 1'));
    await flushPromises();

    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
    expect(mockedCreateSet).toHaveBeenCalledWith('ws-cur', 'se-1', {
      set_type: 'working',
      reps: 8,
      weight_kg: 60,
      source: 'manual',
    });
    expect(invalidate).not.toHaveBeenCalled();

    pending.resolve(setDetail({ id: 101, set_no: 1, reps: 8, weight_kg: 60 }));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workout-sessions', 'ws-cur'] }), WAIT);
    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
  });

  it('FEWO-19 (b) đổi "Số rep" 7, "Mức tạ" "62,5": body reps 7, weight_kg 62.5', async () => {
    mockedCreateSet.mockReturnValue(neverResolves());
    await renderSessionScreen();
    await waitForPrevious();
    await waitFor(() => expect(inputValue('Mức tạ')).toBe('60'), WAIT);

    await fireEvent.changeText(screen.getByLabelText('Số rep'), '7');
    await fireEvent.changeText(screen.getByLabelText('Mức tạ'), '62,5');
    await fireEvent.press(button('Xác nhận hiệp 1'));

    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
    expect(mockedCreateSet).toHaveBeenCalledWith('ws-cur', 'se-1', expect.anything());
    expect(sentBody()).toStrictEqual({ set_type: 'working', reps: 7, weight_kg: 62.5, source: 'manual' });
  });

  it('FEWO-19 (b) xoá trống "Mức tạ": body không có key weight_kg', async () => {
    mockedCreateSet.mockReturnValue(neverResolves());
    await renderSessionScreen();
    await waitForPrevious();
    await waitFor(() => expect(inputValue('Mức tạ')).toBe('60'), WAIT);

    await fireEvent.changeText(screen.getByLabelText('Mức tạ'), '');
    await fireEvent.press(button('Xác nhận hiệp 1'));

    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
    expect(sentBody()).toStrictEqual({ set_type: 'working', reps: 8, source: 'manual' });
    expect(sentBody()).not.toHaveProperty('weight_kg');
  });

  it('FEWO-19 (c) me imperial, "Mức tạ" "135": gửi weight_kg 61.23', async () => {
    mockSessionApi({ me: OTHER_ME });
    mockedCreateSet.mockReturnValue(neverResolves());
    await renderSessionScreen();
    await waitForPrevious('8 × 132,3 lb');
    await waitFor(() => expect(inputValue('Mức tạ')).toBe('132,3'), WAIT);

    await fireEvent.changeText(screen.getByLabelText('Mức tạ'), '135');
    await fireEvent.press(button('Xác nhận hiệp 1'));

    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
    expect(sentBody()).toStrictEqual({ set_type: 'working', reps: 8, weight_kg: 61.23, source: 'manual' });
  });

  it('FEWO-19 (d) bài plank: ô "Số giây" = "30", không có "Số rep"; body duration_seconds 30', async () => {
    mockSessionApi({ current: WS_WITH_PLANK });
    useActiveWorkout.setState({ targets: { ...TARGETS, 'se-3': PLANK_TARGET } });
    mockedCreateSet.mockReturnValue(neverResolves());
    await renderSessionScreen();
    await waitForPrevious();

    await openPlank();

    expect(screen.queryByLabelText('Số rep')).toBeNull();
    await fireEvent.press(button('Xác nhận hiệp 1'));

    expect(mockedCreateSet).toHaveBeenCalledTimes(1);
    expect(mockedCreateSet).toHaveBeenCalledWith('ws-cur', 'se-3', expect.anything());
    expect(sentBody()).toStrictEqual({ set_type: 'working', duration_seconds: 30, source: 'manual' });
  });

  it('FEWO-19 (e) rep "0", "abc", mức tạ "1001", số giây "0": hiện lỗi, không gọi createSet', async () => {
    mockSessionApi({ current: WS_WITH_PLANK });
    useActiveWorkout.setState({ targets: { ...TARGETS, 'se-3': PLANK_TARGET } });
    await renderSessionScreen();
    await waitForPrevious();

    await fireEvent.changeText(screen.getByLabelText('Số rep'), '0');
    await fireEvent.press(button('Xác nhận hiệp 1'));
    expect(await screen.findByText(REPS_ERROR, {}, WAIT)).toBeTruthy();

    // Rep hợp lệ, mức tạ quá giới hạn: lỗi rep mất, hiện lỗi mức tạ.
    await fireEvent.changeText(screen.getByLabelText('Số rep'), '8');
    await fireEvent.changeText(screen.getByLabelText('Mức tạ'), '1001');
    await fireEvent.press(button('Xác nhận hiệp 1'));
    expect(await screen.findByText(WEIGHT_ERROR, {}, WAIT)).toBeTruthy();
    expect(screen.queryByText(REPS_ERROR)).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Số rep'), 'abc');
    await fireEvent.press(button('Xác nhận hiệp 1'));
    expect(await screen.findByText(REPS_ERROR, {}, WAIT)).toBeTruthy();
    expect(screen.queryByText(WEIGHT_ERROR)).toBeNull();

    await openPlank();
    await fireEvent.changeText(screen.getByLabelText('Số giây'), '0');
    await fireEvent.press(button('Xác nhận hiệp 1'));
    expect(await screen.findByText(DURATION_ERROR, {}, WAIT)).toBeTruthy();

    expect(mockedCreateSet).not.toHaveBeenCalled();
  });

  it('FEWO-19 (f) createSet lỗi 409, 422, mạng: hiện thông điệp theo mã, không bật đồng hồ nghỉ', async () => {
    mockedCreateSet
      .mockRejectedValueOnce(apiError(409, 'session_not_in_progress'))
      .mockRejectedValueOnce(apiError(422, 'validation_error', 'Dữ liệu gửi lên không hợp lệ'))
      .mockRejectedValueOnce(networkError());
    await renderSessionScreen();
    await waitForPrevious();
    const messages = [ENDED_ERROR, 'Dữ liệu gửi lên không hợp lệ', 'Không kết nối được máy chủ'];

    for (const [index, message] of messages.entries()) {
      await fireEvent.press(button('Xác nhận hiệp 1'));
      expect(await screen.findByText(message, {}, WAIT)).toBeTruthy();
      expect(mockedCreateSet).toHaveBeenCalledTimes(index + 1);
      if (index > 0) expect(screen.queryByText(messages[index - 1]!)).toBeNull();
      expect(useActiveWorkout.getState().restEndsAt).toBeNull();
      // Chờ mutation kết thúc hẳn (onSettled mở khoá nút) trước lần bấm tiếp.
      await flushPromises();
    }
    expect(screen.queryByText('NGHỈ')).toBeNull();
  });
});

describe('Đang tập: xoá hiệp, thêm hiệp (spec §2.2 "Xoá hiệp", "Bảng hiệp")', () => {
  beforeEach(() => {
    fakeDateOnly(NOW);
    const logged = exerciseSet({ id: 101, set_no: 1, reps: 8, weight_kg: 62.5 });
    mockSessionApi({ current: sessionWithSets({ 'se-1': [logged] }) });
    useActiveWorkout.setState({
      sessionId: 'ws-cur',
      targets: TARGETS,
      readyEndsAt: null,
      restEndsAt: NOW.getTime() + 999_000_000,
    });
    useActiveWorkout.getState().clearRest();
  });

  it('FEWO-21 (a) xoá hiệp 1: deleteSet đúng 1 lần, invalidate buổi, không đổi mục tiêu và đồng hồ', async () => {
    mockedDeleteSet.mockResolvedValue(undefined);
    const { client } = await renderSessionScreen();
    await waitForPrevious();
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    await fireEvent.press(button('Xoá hiệp 1'));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workout-sessions', 'ws-cur'] }), WAIT);
    expect(mockedDeleteSet).toHaveBeenCalledTimes(1);
    expect(mockedDeleteSet).toHaveBeenCalledWith('ws-cur', 'se-1', 101);
    const state = useActiveWorkout.getState();
    expect(state.targets).toEqual(TARGETS);
    expect(Object.keys(state.targets).sort()).toEqual(['se-1', 'se-2']);
    expect(state.sessionId).toBe('ws-cur');
    expect(state.restEndsAt).toBeNull();
    expect(state.readyEndsAt).toBeNull();
    expect(startSession).not.toHaveBeenCalled();
    expect(finishSession).not.toHaveBeenCalled();
  });

  it('FEWO-21 (b) deleteSet lỗi 409 session_not_in_progress: hiện "Buổi tập đã kết thúc, không ghi thêm được"', async () => {
    mockedDeleteSet.mockRejectedValue(apiError(409, 'session_not_in_progress'));
    await renderSessionScreen();
    await waitForPrevious();

    await fireEvent.press(button('Xoá hiệp 1'));

    expect(await screen.findByText(ENDED_ERROR, {}, WAIT)).toBeTruthy();
    expect(mockedDeleteSet).toHaveBeenCalledTimes(1);
    expect(useActiveWorkout.getState().targets).toEqual(TARGETS);
  });

  it('FEWO-21 (c) bấm "Thêm hiệp": có hàng "Hiệp 5" và "Đã ghi 1/5 hiệp"', async () => {
    await renderSessionScreen();
    await waitForPrevious();
    expect(screen.queryByLabelText('Hiệp 5')).toBeNull();
    expect(screen.getByText('Đã ghi 1/4 hiệp')).toBeTruthy();

    await fireEvent.press(button('Thêm hiệp'));

    expect(screen.getByLabelText('Hiệp 5')).toBeTruthy();
    expect(screen.getByText('Đã ghi 1/5 hiệp')).toBeTruthy();
    expect(mockedCreateSet).not.toHaveBeenCalled();
  });
});

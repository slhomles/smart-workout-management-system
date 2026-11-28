import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import PlanDetailScreen from '@/screens/workout/PlanDetailScreen';
import { startPlanDay, type StartPlanDayDeps } from '@/screens/workout/start-plan-day';
import { getMe } from '@/services/auth';
import { addSessionExercise, listExerciseAlternatives, listSessions, listWorkoutPlans, startSession } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { SessionExercise, WorkoutSession } from '@/types/workout';

import {
  apiError,
  BENCH,
  cleanupClients,
  DAY_PUSH,
  deferred,
  DEMO_ME,
  DUMBBELL_PRESS,
  fakeDateOnly,
  flushPromises,
  INCLINE,
  MACHINE_PRESS,
  networkError,
  NOW,
  page,
  PE_1,
  PE_2,
  PLAN_PPL,
  renderWithClient,
  resetWorkoutState,
  sessionExercise,
  toSummary,
  WS_CUR,
  withSafeArea,
} from '../test-utils/fe-workout-fixtures';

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

const mockedGetMe = jest.mocked(getMe);
const mockedParams = jest.mocked(useLocalSearchParams);
const mockedListWorkoutPlans = jest.mocked(listWorkoutPlans);
const mockedListAlternatives = jest.mocked(listExerciseAlternatives);
const mockedListSessions = jest.mocked(listSessions);
const mockedStartSession = jest.mocked(startSession);
const mockedAddExercise = jest.mocked(addSessionExercise);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const PUSH_NAME = 'Push – Ngực/Vai/Tay sau';
const START = 'Bắt đầu';
const WAIT = { timeout: 5000 };
const SESSIONS_KEY = { queryKey: ['workout-sessions'] };

const WS_NEW: WorkoutSession = { ...WS_CUR, id: 'ws-new', exercises: [] };
const SE_1: SessionExercise = sessionExercise({ id: 'se-1', exercise: BENCH, order_no: 1 });
const SE_2: SessionExercise = sessionExercise({ id: 'se-2', exercise: INCLINE, order_no: 2 });
const MACHINE_PRESS_REF = {
  id: MACHINE_PRESS.id,
  slug: MACHINE_PRESS.slug,
  name: MACHINE_PRESS.name,
  supports_ai_tracking: false,
};

async function renderReadyDetail() {
  const result = await renderWithClient(withSafeArea(<PlanDetailScreen />));
  await screen.findByText('PPL của An', {}, WAIT);
  const invalidate = jest.spyOn(result.client, 'invalidateQueries');
  return { ...result, invalidate };
}

function pressStart() {
  return fireEvent.press(screen.getByRole('button', { name: START }));
}

async function swapBenchToMachinePress() {
  await fireEvent.press(screen.getByRole('button', { name: 'Đổi bài Đẩy ngực với tạ đòn' }));
  const panel = within(await screen.findByTestId('alternatives-panel', {}, WAIT));
  await fireEvent.press(await panel.findByRole('button', { name: 'Đẩy ngực máy' }, WAIT));
}

/** Mọi ca lỗi: không điều hướng, không bắt đầu buổi trong store, và "Bắt đầu" bấm lại được. */
async function expectStoppedAndRetryable(message: string) {
  expect(router.replace).not.toHaveBeenCalled();
  expect(useActiveWorkout.getState().sessionId).toBeNull();
  const calls = mockedStartSession.mock.calls.length;
  await pressStart();
  await waitFor(() => expect(mockedStartSession).toHaveBeenCalledTimes(calls + 1), WAIT);
  expect(await screen.findByText(message, {}, WAIT)).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.clearAllMocks();
  fakeDateOnly(NOW);
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedParams.mockReturnValue({ id: 'plan-ppl' });
  mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
  mockedListAlternatives.mockResolvedValue(page([MACHINE_PRESS, DUMBBELL_PRESS]));
  mockedListSessions.mockResolvedValue(page([]));
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Bắt đầu buổi tập từ giáo án: thành công (spec §2.2 "`startPlanDay`")', () => {
  it('FEWO-12 bấm 2 lần chỉ tạo 1 buổi; thêm bài tuần tự; store begin; invalidate; chuyển màn đang tập', async () => {
    const started = deferred<WorkoutSession>();
    const first = deferred<SessionExercise>();
    const second = deferred<SessionExercise>();
    mockedStartSession.mockReturnValue(started.promise);
    mockedAddExercise.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { invalidate } = await renderReadyDetail();

    await pressStart();
    await pressStart();
    expect(mockedStartSession).toHaveBeenCalledTimes(1);
    expect(mockedStartSession).toHaveBeenCalledWith({ name: PUSH_NAME });

    await act(async () => started.resolve(WS_NEW));
    await waitFor(() => expect(mockedAddExercise).toHaveBeenCalledTimes(1), WAIT);
    await flushPromises();
    // Lần 2 chưa được gọi khi lần 1 chưa resolve (thêm bài tuần tự, spec §6 ý 5).
    expect(mockedAddExercise).toHaveBeenCalledTimes(1);
    expect(mockedAddExercise).toHaveBeenNthCalledWith(1, 'ws-new', { exercise_id: 26, added_via: 'manual' });

    await act(async () => first.resolve(SE_1));
    await waitFor(() => expect(mockedAddExercise).toHaveBeenCalledTimes(2), WAIT);
    expect(mockedAddExercise).toHaveBeenNthCalledWith(2, 'ws-new', { exercise_id: 28, added_via: 'manual' });
    expect(router.replace).not.toHaveBeenCalled();

    await act(async () => second.resolve(SE_2));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/session/ws-new'), WAIT);

    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(mockedStartSession).toHaveBeenCalledTimes(1);
    expect(mockedAddExercise).toHaveBeenCalledTimes(2);
    const state = useActiveWorkout.getState();
    expect(state.sessionId).toBe('ws-new');
    expect(state.planId).toBe('plan-ppl');
    expect(state.planDayId).toBe('day-push');
    expect(state.targets['se-1']?.target_sets).toBe(4);
    expect(state.targets['se-1']?.rest_seconds).toBe(150);
    expect(state.targets['se-2']?.target_sets).toBe(3);
    expect(state.readyEndsAt).toBe(NOW.getTime() + 10000);
    expect(state.restEndsAt).toBeNull();
    expect(invalidate).toHaveBeenCalledWith(SESSIONS_KEY);
  });

  it('FEWO-12 đã đổi Đẩy ngực với tạ đòn sang "Đẩy ngực máy": gửi exercise_id 29 kèm notes, mục tiêu vẫn của bài gốc', async () => {
    mockedStartSession.mockResolvedValue(WS_NEW);
    mockedAddExercise
      .mockResolvedValueOnce(sessionExercise({ id: 'se-1', exercise: MACHINE_PRESS_REF, order_no: 1 }))
      .mockResolvedValueOnce(SE_2);
    const { invalidate } = await renderReadyDetail();
    await swapBenchToMachinePress();

    await pressStart();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/session/ws-new'), WAIT);

    expect(mockedAddExercise).toHaveBeenCalledTimes(2);
    expect(mockedAddExercise).toHaveBeenNthCalledWith(1, 'ws-new', {
      exercise_id: 29,
      added_via: 'manual',
      notes: 'Thay cho Đẩy ngực với tạ đòn',
    });
    expect(mockedAddExercise).toHaveBeenNthCalledWith(2, 'ws-new', { exercise_id: 28, added_via: 'manual' });
    expect(useActiveWorkout.getState().targets['se-1']?.target_sets).toBe(4);
    expect(useActiveWorkout.getState().targets['se-1']?.rest_seconds).toBe(150);
    expect(invalidate).toHaveBeenCalledWith(SESSIONS_KEY);
  });

  it('FEWO-12 startPlanDay thêm bài theo order_no dù giáo án trả lệch thứ tự', async () => {
    const calls: string[] = [];
    const deps: StartPlanDayDeps = {
      startSession: jest.fn(async () => WS_NEW),
      addSessionExercise: jest.fn(async (_sessionId, body) => {
        calls.push(`add:${body.exercise_id}`);
        return body.exercise_id === 26 ? SE_1 : SE_2;
      }),
      begin: jest.fn(() => calls.push('begin')),
      invalidateSessions: jest.fn(() => calls.push('invalidate')),
      navigate: jest.fn((href: string) => calls.push(`navigate:${href}`)),
      now: () => NOW.getTime(),
    };
    const day = { ...DAY_PUSH, exercises: [PE_2, PE_1] };

    await startPlanDay({ planId: 'plan-ppl', day, swaps: {} }, deps);

    expect(calls).toEqual(['add:26', 'add:28', 'begin', 'invalidate', 'navigate:/workout/session/ws-new']);
    expect(deps.begin).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'ws-new', planId: 'plan-ppl', planDayId: 'day-push', now: NOW.getTime() }),
    );
  });
});

describe('Bắt đầu buổi tập từ giáo án: lỗi (spec §2.2 "`startPlanDay`", §2.4)', () => {
  it('FEWO-13 (a) 409 session_already_in_progress: thông điệp, nút "Tiếp tục buổi dở" mở buổi dở', async () => {
    mockedStartSession.mockRejectedValue(apiError(409, 'session_already_in_progress'));
    mockedListSessions.mockResolvedValue(page([toSummary(WS_CUR)]));
    await renderReadyDetail();

    await pressStart();

    expect(await screen.findByText('Bạn đang có một buổi tập chưa kết thúc', {}, WAIT)).toBeTruthy();
    expect(mockedAddExercise).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByRole('button', { name: 'Tiếp tục buổi dở' }, WAIT));
    expect(mockedListSessions).toHaveBeenCalledWith({ status: 'in_progress', limit: 1 });
    expect(router.push).toHaveBeenCalledWith('/workout/session/ws-cur');
    await expectStoppedAndRetryable('Bạn đang có một buổi tập chưa kết thúc');
  });

  it('FEWO-13 (b) bài thứ 2 lỗi 404 exercise_not_found: thông điệp, vẫn invalidate, không begin', async () => {
    mockedStartSession.mockResolvedValue(WS_NEW);
    mockedAddExercise.mockResolvedValueOnce(SE_1).mockRejectedValueOnce(apiError(404, 'exercise_not_found'));
    const { invalidate } = await renderReadyDetail();

    await pressStart();

    expect(await screen.findByText('Một bài tập trong giáo án không còn dùng được', {}, WAIT)).toBeTruthy();
    expect(mockedAddExercise).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith(SESSIONS_KEY);
    expect(useActiveWorkout.getState().sessionId).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tiếp tục buổi dở' })).toBeNull();
    mockedAddExercise.mockRejectedValue(apiError(404, 'exercise_not_found'));
    await expectStoppedAndRetryable('Một bài tập trong giáo án không còn dùng được');
  });

  it('FEWO-13 (c) 403 permission_denied: "Bạn không có quyền thực hiện thao tác này"', async () => {
    mockedStartSession.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderReadyDetail();

    await pressStart();

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này', {}, WAIT)).toBeTruthy();
    expect(mockedAddExercise).not.toHaveBeenCalled();
    await expectStoppedAndRetryable('Bạn không có quyền thực hiện thao tác này');
  });

  it('FEWO-13 (d) lỗi mạng: "Không kết nối được máy chủ"', async () => {
    mockedStartSession.mockRejectedValue(networkError());
    await renderReadyDetail();

    await pressStart();

    expect(await screen.findByText('Không kết nối được máy chủ', {}, WAIT)).toBeTruthy();
    expect(mockedAddExercise).not.toHaveBeenCalled();
    await expectStoppedAndRetryable('Không kết nối được máy chủ');
  });
});

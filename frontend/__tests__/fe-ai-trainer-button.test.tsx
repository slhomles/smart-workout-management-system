import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { WorkoutSession } from '@/types/workout';

import { WS } from '../test-utils/fe-ai-trainer-fixtures';
import { cleanupClients, exerciseSet, INCLINE, meWithout, resetWorkoutState } from '../test-utils/fe-workout-fixtures';
import { mockSessionApi, renderSessionScreen, sessionWithSets, WAIT } from '../test-utils/fe-workout-session-screen';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test (như fe-workout-session-actions.test.tsx).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

jest.setTimeout(20_000);

// Chuỗi kỳ vọng chép nguyên từ spec fe-ai-trainer §2.2, §5 AITR-21.
const LABEL = 'AI đếm rep và chỉnh tư thế';
const SQUAT_HREF = '/ai-trainer/barbell-back-squat?session_id=ws-1&session_exercise_id=se-1';

/** `WS` với `se-1` là bài bật cờ AI nhưng chưa có luật tư thế (`incline-dumbbell-press`). */
const WS_NO_RULE: WorkoutSession = {
  ...WS,
  exercises: WS.exercises.map((item) => ({ ...item, exercise: { ...INCLINE, supports_ai_tracking: true } })),
};

/** Store sạch nên không có mục tiêu: bảng có 3 hàng mặc định; thêm hiệp 3 là ghi đủ mọi hàng. */
const WS_ALL_LOGGED = sessionWithSets(
  { 'se-1': [...WS.exercises[0]!.sets, exerciseSet({ id: 203, set_no: 3, reps: 8, weight_kg: 60 })] },
  WS,
);

async function waitForSetTable(): Promise<void> {
  expect(await screen.findByLabelText('Hiệp 1', {}, WAIT)).toBeTruthy();
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
});

describe('AiTrainerButton trên màn đang tập (spec fe-ai-trainer §2.2)', () => {
  it('AITR-21 bài squat còn hiệp chưa ghi, có ai:use: hiện nút, bấm thì mở AI chế độ hiệp', async () => {
    mockSessionApi({ current: WS });
    await renderSessionScreen();
    await waitForSetTable();

    const aiButton = await screen.findByRole('button', { name: LABEL }, WAIT);
    await fireEvent.press(aiButton);

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(SQUAT_HREF);
  });

  it.each([
    ['bài đang chọn chưa có luật (incline-dumbbell-press)', { current: WS_NO_RULE }],
    ['me thiếu ai:use', { current: WS, me: meWithout('ai:use') }],
    ['mọi hàng của se-1 đã ghi', { current: WS_ALL_LOGGED }],
  ])('AITR-21 %s: không có nút AI, bảng hiệp vẫn hiện', async (_case, api) => {
    mockSessionApi(api);
    await renderSessionScreen();
    await waitForSetTable();

    expect(screen.queryByRole('button', { name: LABEL })).toBeNull();
    expect(screen.getByLabelText('Hiệp 1')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});

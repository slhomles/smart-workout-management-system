/**
 * Lối vào "Phân tích video hiệp N" trên bảng hiệp của màn đang tập (spec fe-video-analysis §2.2 "Lối vào (bảng
 * hiệp)", §5 FEVA-16, FEVA-17). Dùng lại fixture màn đang tập của fe-workout.
 */
import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { buildSetRows } from '@/screens/workout/set-logic';
import { SetTable } from '@/screens/workout/SetTable';
import type { ExerciseView } from '@/screens/workout/useSessionView';
import { createSet, deleteSet } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { Me } from '@/types/auth';
import type { ExerciseRef, PlanExerciseTarget, WorkoutSession } from '@/types/workout';

import { ME_AI, ME_NO_AI } from '../test-utils/fe-video-analysis-fixtures';
import {
  cleanupClients,
  exerciseSet,
  renderWithClient,
  resetWorkoutState,
  PE_1,
  sessionExercise,
  toTarget,
  WS_CUR,
} from '../test-utils/fe-workout-fixtures';
import { button, mockSessionApi, renderSessionScreen, sessionWithSets, WAIT } from '../test-utils/fe-workout-session-screen';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test; mock trong file test theo spec fe-workout §5 (không sửa jest.setup.ts).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

// Chuỗi kỳ vọng chép nguyên từ spec §2.2, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const SQUAT_NAME = 'Squat với tạ đòn';
const ANALYZE_1 = 'Phân tích video hiệp 1';
const ANALYZE_2 = 'Phân tích video hiệp 2';
const SE_ID = 'se-squat';

function squat(supportsAi: boolean): ExerciseRef {
  return { id: 10, slug: 'barbell-back-squat', name: SQUAT_NAME, supports_ai_tracking: supportsAi };
}

const SQUAT_TARGET: PlanExerciseTarget = { ...toTarget(PE_1), target_sets: 3 };
const LOGGED_SET = exerciseSet({ id: 501, set_no: 1, reps: 5, weight_kg: 80 });

/** Buổi `in_progress` chỉ có bài squat, đã ghi hiệp 501 (spec §5 FEVA-16). */
function squatSession(supportsAi: boolean): WorkoutSession {
  const base: WorkoutSession = {
    ...WS_CUR,
    exercise_count: 1,
    exercises: [sessionExercise({ id: SE_ID, exercise: squat(supportsAi), order_no: 1 })],
  };
  return sessionWithSets({ [SE_ID]: [LOGGED_SET] }, base);
}

/** `ExerciseView` của bài squat có AI, đã ghi hiệp 501, như `useSessionView` dựng cho `SetTable`. */
function squatView(): ExerciseView {
  const item = sessionExercise({ id: SE_ID, exercise: squat(true), order_no: 1, sets: [LOGGED_SET] });
  const rows = buildSetRows({ targetSets: SQUAT_TARGET.target_sets, logged: item.sets, previous: [] });
  return { item, target: SQUAT_TARGET, rows };
}

async function renderSquatSession({ me, supportsAi }: { me: Me; supportsAi: boolean }): Promise<void> {
  mockSessionApi({ me, current: squatSession(supportsAi), previous: [] });
  useActiveWorkout.setState({ sessionId: 'ws-cur', targets: { [SE_ID]: SQUAT_TARGET } });
  await renderSessionScreen();
  await screen.findByLabelText('Hiệp 1', {}, WAIT);
}

function expectEntryHidden(): void {
  expect(screen.queryByLabelText(ANALYZE_1)).toBeNull();
  expect(button('Xoá hiệp 1')).toBeTruthy();
  expect(button('Xác nhận hiệp 2')).toBeTruthy();
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
});

describe('Lối vào phân tích video trên bảng hiệp (spec §2.2 "Lối vào (bảng hiệp)")', () => {
  it('FEVA-16 có ai:use và bài hỗ trợ AI: nút trên hàng đã ghi mở màn phân tích video của hiệp', async () => {
    await renderSquatSession({ me: ME_AI, supportsAi: true });

    const entry = screen.getByLabelText(ANALYZE_1);
    expect(entry.props.accessibilityRole).toBe('button');
    expect(button(ANALYZE_1)).toBeTruthy();
    expect(screen.queryByLabelText(ANALYZE_2)).toBeNull();

    fireEvent.press(entry);

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/workout/video/[setId]',
      params: { setId: '501', set_no: '1', exercise_name: SQUAT_NAME },
    });
    expect(createSet).not.toHaveBeenCalled();
    expect(deleteSet).not.toHaveBeenCalled();
  });

  it('FEVA-17 (a) bài không hỗ trợ AI: không có nút phân tích video', async () => {
    await renderSquatSession({ me: ME_AI, supportsAi: false });

    expectEntryHidden();
  });

  it('FEVA-17 (b) thiếu quyền ai:use: không có nút phân tích video', async () => {
    await renderSquatSession({ me: ME_NO_AI, supportsAi: true });

    expectEntryHidden();
  });

  it('FEVA-17 (c) SetTable không nhận onAnalyzeVideo: không có nút phân tích video', async () => {
    await renderWithClient(
      <SetTable
        exercise={squatView()}
        unit="metric"
        isSaving={false}
        actionError={null}
        onConfirm={jest.fn()}
        onDelete={jest.fn()}
      />,
    );

    expectEntryHidden();
    expect(router.push).not.toHaveBeenCalled();
  });
});

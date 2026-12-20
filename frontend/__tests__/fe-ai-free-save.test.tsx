// Test của spec fe-ai-free-save §5: lưu hiệp AI ở chế độ tự do và lối vào "Lịch sử" ở tab Tập luyện.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { WeekGoalSection } from '@/screens/home/WeekGoalSection';
import { resolveFreeSaveTarget } from '@/screens/ai-trainer/free-save-target';
import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';
import { addSessionExercise, getSession, listSchedules, listSessions, startSession } from '@/services/workout';
import type { WorkoutSession } from '@/types/workout';

import { page } from '../test-utils/fe-dashboard-fixtures';
import { makePoseAnalysis, ME_AI, SAVED_SET, WS } from '../test-utils/fe-ai-trainer-fixtures';
import {
  button,
  finishSeq,
  mockTrainerApi,
  renderTrainer,
  runToTracking,
  WAIT,
} from '../test-utils/fe-ai-trainer-screen';
import {
  apiError,
  cleanupClients,
  meWithout,
  renderWithClient,
  resetWorkoutState,
} from '../test-utils/fe-workout-fixtures';
import { sessionExercise } from '../test-utils/fe-workout-session-data';
import { SQUAT } from '../test-utils/fe-workout-plan-data';

jest.mock('@/services/ai-trainer');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/workout');
jest.mock('@/services/auth');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(30_000);

// Chuỗi chép nguyên từ spec fe-ai-free-save §2.1, §5.
const FREE_SAVE_NOTICE = 'Hiệp sẽ được lưu vào buổi đang tập. Chưa có buổi thì tạo buổi mới.';
const OLD_NOTICE = 'Kết quả chưa được lưu. Mở AI từ một hiệp trong buổi tập để lưu vào sổ tập.';

const NEW_SESSION: WorkoutSession = { ...WS, id: 'ws-new', name: 'Tập với AI', exercises: [] };
const OTHER_SESSION: WorkoutSession = { ...WS, id: 'ws-cur', exercises: [] };
const NEW_SE = sessionExercise({ id: 'se-new', exercise: SQUAT, order_no: 1, sets: [] });

function mockNoSession(): void {
  jest.mocked(listSessions).mockReset().mockResolvedValue(page([]));
  jest.mocked(startSession).mockReset().mockResolvedValue(NEW_SESSION);
  jest.mocked(addSessionExercise).mockReset().mockResolvedValue(NEW_SE);
}

function mockCurrentSession(session: WorkoutSession): void {
  jest.mocked(listSessions).mockReset().mockResolvedValue(page([session]));
  jest.mocked(getSession).mockReset().mockResolvedValue(session);
  jest.mocked(startSession).mockReset();
  jest.mocked(addSessionExercise).mockReset().mockResolvedValue({ ...NEW_SE, id: 'se-added' });
}

async function renderFreeSummary(): Promise<void> {
  await renderTrainer();
  await runToTracking();
  await finishSeq();
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockTrainerApi();
});

afterEach(async () => {
  await cleanupClients();
});

describe('Tổng kết chế độ tự do (spec fe-ai-free-save §2.1)', () => {
  it('AIFS-01 đủ quyền: có thông báo lưu, ô "Mức tạ" rỗng và các nút', async () => {
    await renderFreeSummary();

    expect(screen.getByText(FREE_SAVE_NOTICE)).toBeTruthy();
    expect(screen.queryByText(OLD_NOTICE)).toBeNull();
    expect(screen.getByLabelText('Mức tạ').props.value).toBe('');
    expect(button('Lưu hiệp')).toBeTruthy();
    expect(button('Tập lại')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Quay lại' }).length).toBeGreaterThanOrEqual(1);
    expect(listSessions).not.toHaveBeenCalled();
  });

  it('AIFS-05 lưu thành công vào buổi mới rồi mở buổi tập', async () => {
    mockNoSession();
    jest.mocked(createAiSet).mockResolvedValue({ ...SAVED_SET, set_no: 1 });
    jest.mocked(createPoseAnalysis).mockResolvedValue(makePoseAnalysis());
    await renderFreeSummary();

    await fireEvent.changeText(screen.getByLabelText('Mức tạ'), '60');
    await fireEvent.press(button('Lưu hiệp'));

    expect(await screen.findByText('Đã lưu hiệp 1 vào buổi tập', {}, WAIT)).toBeTruthy();
    expect(createAiSet).toHaveBeenCalledWith('ws-new', 'se-new', expect.objectContaining({ weight_kg: 60 }));
    expect(createPoseAnalysis).toHaveBeenCalledTimes(1);
    await fireEvent.press(button('Mở buổi tập'));
    expect(router.replace).toHaveBeenCalledWith('/workout/session/ws-new');
  });

  it('AIFS-06 (a) mức tạ sai thì không gọi API', async () => {
    mockNoSession();
    await renderFreeSummary();

    await fireEvent.changeText(screen.getByLabelText('Mức tạ'), 'abc');
    await fireEvent.press(button('Lưu hiệp'));

    expect(listSessions).not.toHaveBeenCalled();
    expect(createAiSet).not.toHaveBeenCalled();
  });

  it('AIFS-06 (b) tạo buổi lỗi: hiện lỗi, không tạo hiệp, bấm lại được', async () => {
    mockNoSession();
    jest.mocked(startSession).mockRejectedValueOnce(apiError(500, 'internal_error'));
    await renderFreeSummary();

    await fireEvent.press(button('Lưu hiệp'));
    await waitFor(() => expect(startSession).toHaveBeenCalledTimes(1), WAIT);
    await waitFor(() => expect(button('Lưu hiệp').props.accessibilityState?.disabled).toBeFalsy(), WAIT);

    expect(createAiSet).not.toHaveBeenCalled();
    expect(screen.queryByText(/Đã lưu hiệp/)).toBeNull();
    await fireEvent.press(button('Lưu hiệp'));
    await waitFor(() => expect(startSession).toHaveBeenCalledTimes(2), WAIT);
  });

  it('AIFS-07 thiếu workout:manage_own: giữ thông báo cũ, không có "Lưu hiệp"', async () => {
    mockTrainerApi({ me: meWithout('workout:manage_own', ME_AI) });
    await renderFreeSummary();

    expect(screen.getByText(OLD_NOTICE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưu hiệp' })).toBeNull();
    expect(screen.queryByText(FREE_SAVE_NOTICE)).toBeNull();
  });
});

describe('resolveFreeSaveTarget (spec fe-ai-free-save §2.1 "Xác định hiệp đích")', () => {
  it('AIFS-02 chưa có buổi đang tập: tạo buổi "Tập với AI" rồi thêm bài', async () => {
    mockNoSession();

    await expect(resolveFreeSaveTarget(15)).resolves.toEqual({
      sessionId: 'ws-new',
      sessionExerciseId: 'se-new',
      isNewSession: true,
    });
    expect(listSessions).toHaveBeenCalledWith({ status: 'in_progress', limit: 1 });
    expect(startSession).toHaveBeenCalledWith({ name: 'Tập với AI' });
    expect(addSessionExercise).toHaveBeenCalledWith('ws-new', { exercise_id: 15, added_via: 'wiki' });
  });

  it('AIFS-03 buổi đang tập đã có bài: dùng lại dòng cuối, không thêm, không tạo buổi', async () => {
    const second = sessionExercise({ id: 'se-2', exercise: SQUAT, order_no: 2, sets: [] });
    mockCurrentSession({ ...WS, exercises: [...WS.exercises, second] });

    await expect(resolveFreeSaveTarget(15)).resolves.toEqual({
      sessionId: 'ws-1',
      sessionExerciseId: 'se-2',
      isNewSession: false,
    });
    expect(startSession).not.toHaveBeenCalled();
    expect(addSessionExercise).not.toHaveBeenCalled();
  });

  it('AIFS-04 buổi đang tập chưa có bài: thêm bài với added_via wiki', async () => {
    mockCurrentSession(OTHER_SESSION);

    await expect(resolveFreeSaveTarget(15)).resolves.toEqual({
      sessionId: 'ws-cur',
      sessionExerciseId: 'se-added',
      isNewSession: false,
    });
    expect(addSessionExercise).toHaveBeenCalledWith('ws-cur', { exercise_id: 15, added_via: 'wiki' });
    expect(startSession).not.toHaveBeenCalled();
  });
});

describe('Lối vào lịch sử ở tab Tập luyện (spec fe-ai-free-save §2.2)', () => {
  it('AIFS-08 bấm "Lịch sử" ở "Mục tiêu tuần" mở /workout/history', async () => {
    jest.mocked(listSchedules).mockReset().mockResolvedValue(page([]));
    await renderWithClient(<WeekGoalSection />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Lịch sử' }, WAIT));
    expect(router.push).toHaveBeenCalledWith('/workout/history');
  });
});

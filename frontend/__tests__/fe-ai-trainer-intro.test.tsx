import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { listPoseAnalyses } from '@/services/ai-trainer';
import { getMe } from '@/services/auth';
import { getExercise } from '@/services/exercise-wiki';
import { getSession } from '@/services/workout';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import type { WorkoutSession } from '@/types/workout';

import { makePoseAnalysis, ME_AI, SQ_DETAIL, WS } from '../test-utils/fe-ai-trainer-fixtures';
import {
  button,
  FREE_PARAMS,
  mockTrainerApi,
  renderTrainer,
  SESSION_PARAMS,
  START_LABEL,
  WAIT,
} from '../test-utils/fe-ai-trainer-screen';
import {
  apiError,
  BENCH,
  cleanupClients,
  flushPromises,
  meWithout,
  neverResolves,
  resetWorkoutState,
} from '../test-utils/fe-workout-fixtures';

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
// Camera native và MediaPipe không chạy trong jest: thay nguyên module (spec fe-ai-trainer §5, §6 ý 5).
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
// Chỉ `getPoseRules` là giả (trả `TR`, đặt trong `mockTrainerApi`); `canUseAiTrainer` dùng bảng luật thật.
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

// Lần render đầu của suite nạp lười module React Native; chạy song song có thể vượt 5s mặc định.
jest.setTimeout(20_000);

// Chuỗi kỳ vọng chép nguyên từ spec fe-ai-trainer §2.2, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const NO_AI = 'Bạn không có quyền dùng AI chỉnh tư thế';
const NO_WORKOUT = 'Bạn không có quyền ghi buổi tập';
const GUIDE = 'Đặt điện thoại ngang người, lùi lại để thấy toàn thân';
const LOADING = 'Đang tải...';

/** Bài có cờ AI nhưng chưa có luật tư thế (spec Q1). */
const GOBLET_DETAIL: ExerciseDetail = { ...SQ_DETAIL, id: 31, slug: 'goblet-squat', name: 'Goblet squat', mistakes: [] };

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
});

function queryStart() {
  return screen.queryByRole('button', { name: START_LABEL });
}

describe('Quyền vào màn AI (spec fe-ai-trainer §2.2 "Quyền")', () => {
  it('AITR-09 (a) thiếu ai:use: báo không có quyền, không gọi API bài tập/phân tích/buổi tập', async () => {
    mockTrainerApi({ me: meWithout('ai:use', ME_AI) });
    await renderTrainer();

    expect(await screen.findByText(NO_AI, {}, WAIT)).toBeTruthy();
    await flushPromises();
    expect(getExercise).not.toHaveBeenCalled();
    expect(listPoseAnalyses).not.toHaveBeenCalled();
    expect(getSession).not.toHaveBeenCalled();
    expect(queryStart()).toBeNull();
    await fireEvent.press(button('Quay lại'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('AITR-09 (b) chế độ hiệp thiếu workout:manage_own: báo không có quyền ghi, không gọi getSession', async () => {
    mockTrainerApi({ me: meWithout('workout:manage_own', ME_AI), params: SESSION_PARAMS });
    await renderTrainer();

    expect(await screen.findByText(NO_WORKOUT, {}, WAIT)).toBeTruthy();
    await flushPromises();
    expect(getSession).not.toHaveBeenCalled();
    expect(queryStart()).toBeNull();
  });

  it('AITR-09 (c) getMe treo thì hiện LoadingState', async () => {
    mockTrainerApi();
    jest.mocked(getMe).mockReturnValueOnce(neverResolves());
    await renderTrainer();

    expect(screen.getByLabelText(LOADING)).toBeTruthy();
    expect(getExercise).not.toHaveBeenCalled();
  });

  it('AITR-09 (c) getMe lỗi 500: ErrorState có "Thử lại", bấm thì gọi lại getMe', async () => {
    mockTrainerApi();
    jest.mocked(getMe).mockRejectedValueOnce(apiError(500, 'internal_error'));
    await renderTrainer();

    const retry = await screen.findByRole('button', { name: 'Thử lại' }, WAIT);
    // Trước khi bấm chỉ có lần gọi lỗi ban đầu: lần gọi sau đó chắc chắn do "Thử lại".
    const callsBeforeRetry = jest.mocked(getMe).mock.calls.length;
    expect(callsBeforeRetry).toBe(1);
    await fireEvent.press(retry);
    // Không đếm đúng 2: khi intro hiện, `useLastPoseAnalysis` mount thêm observer `useMe` và refetch `me` đã cũ
    // (staleTime 0), nên số lần gọi có thể đã là 3 trước lần kiểm đầu tiên của `waitFor`.
    await waitFor(() => expect(jest.mocked(getMe).mock.calls.length).toBeGreaterThan(callsBeforeRetry), WAIT);
    expect(await screen.findByText(SQ_DETAIL.name, {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});

describe('Intro chế độ tự do (spec fe-ai-trainer §2.2 "Giai đoạn intro")', () => {
  it('AITR-10 (a) getExercise treo thì hiện LoadingState', async () => {
    mockTrainerApi();
    jest.mocked(getExercise).mockReturnValueOnce(neverResolves());
    await renderTrainer();

    await waitFor(() => expect(getExercise).toHaveBeenCalledTimes(1), WAIT);
    expect(screen.getByLabelText(LOADING)).toBeTruthy();
    expect(queryStart()).toBeNull();
  });

  it('AITR-10 (b) getExercise lỗi 500: bấm "Thử lại" thì gọi getExercise lần 2', async () => {
    mockTrainerApi();
    jest.mocked(getExercise).mockRejectedValueOnce(apiError(500, 'internal_error'));
    await renderTrainer();

    await fireEvent.press(await screen.findByRole('button', { name: 'Thử lại' }, WAIT));
    await waitFor(() => expect(getExercise).toHaveBeenCalledTimes(2), WAIT);
    expect(await screen.findByRole('button', { name: START_LABEL }, WAIT)).toBeTruthy();
  });

  it('AITR-10 (c) 404 exercise_not_found: "Không tìm thấy bài tập", "Quay lại" gọi router.back', async () => {
    mockTrainerApi();
    jest.mocked(getExercise).mockRejectedValueOnce(apiError(404, 'exercise_not_found'));
    await renderTrainer();

    expect(await screen.findByText('Không tìm thấy bài tập', {}, WAIT)).toBeTruthy();
    expect(queryStart()).toBeNull();
    await fireEvent.press(button('Quay lại'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('AITR-10 (d) có dữ liệu: tên bài, hướng dẫn, dòng lần trước, nút bắt đầu; gọi API đúng tham số', async () => {
    mockTrainerApi({ analyses: [makePoseAnalysis()] });
    await renderTrainer();

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(screen.getByText(GUIDE)).toBeTruthy();
    expect(await screen.findByText('Lần trước: 76 % đúng form • 8 rep • 26/11/2026', {}, WAIT)).toBeTruthy();
    expect(button(START_LABEL)).toBeTruthy();
    expect(getExercise).toHaveBeenCalledWith('barbell-back-squat');
    expect(listPoseAnalyses).toHaveBeenCalledWith({ exercise_id: 15, mode: 'realtime_edge', limit: 1 });
    expect(getSession).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Hiệp /)).toBeNull();
  });

  it('AITR-10 (e) chưa có lần phân tích nào', async () => {
    mockTrainerApi({ analyses: [] });
    await renderTrainer();

    expect(await screen.findByText('Chưa có lần phân tích nào', {}, WAIT)).toBeTruthy();
    expect(button(START_LABEL)).toBeTruthy();
  });

  it('AITR-10 (f) listPoseAnalyses lỗi: báo chưa tải được, nút bắt đầu vẫn có', async () => {
    mockTrainerApi();
    jest.mocked(listPoseAnalyses).mockRejectedValueOnce(apiError(500, 'internal_error'));
    await renderTrainer();

    expect(await screen.findByText('Chưa tải được lần phân tích trước', {}, WAIT)).toBeTruthy();
    expect(button(START_LABEL)).toBeTruthy();
  });

  it('AITR-10 (g) bài chưa có luật: báo chưa hỗ trợ, không nút bắt đầu, không gọi listPoseAnalyses', async () => {
    mockTrainerApi({ params: { slug: 'goblet-squat' }, detail: GOBLET_DETAIL, rule: null });
    await renderTrainer();

    expect(await screen.findByText('Bài này chưa hỗ trợ AI chỉnh tư thế', {}, WAIT)).toBeTruthy();
    await flushPromises();
    expect(getExercise).toHaveBeenCalledWith('goblet-squat');
    expect(queryStart()).toBeNull();
    expect(listPoseAnalyses).not.toHaveBeenCalled();
  });
});

describe('Intro chế độ hiệp (spec fe-ai-trainer §2.2 "Chế độ hiệp")', () => {
  const ENDED = 'Buổi tập đã kết thúc, không ghi thêm được';
  const NOT_IN_SESSION = 'Không tìm thấy bài trong buổi tập';

  async function expectBlocked(text: string): Promise<void> {
    await renderTrainer();
    expect(await screen.findByText(text, {}, WAIT)).toBeTruthy();
    expect(queryStart()).toBeNull();
  }

  it('AITR-11 (a) buổi hợp lệ: gọi getSession("ws-1"), hiện "Hiệp 3" và nút bắt đầu', async () => {
    mockTrainerApi({ params: SESSION_PARAMS });
    await renderTrainer();

    expect(await screen.findByText('Hiệp 3', {}, WAIT)).toBeTruthy();
    expect(getSession).toHaveBeenCalledWith('ws-1');
    expect(screen.getByText('Squat với tạ đòn')).toBeTruthy();
    expect(button(START_LABEL)).toBeTruthy();
  });

  it('AITR-11 (b) 404 workout_session_not_found: "Không tìm thấy buổi tập", không nút bắt đầu', async () => {
    mockTrainerApi({ params: SESSION_PARAMS });
    jest.mocked(getSession).mockRejectedValueOnce(apiError(404, 'workout_session_not_found'));
    await expectBlocked('Không tìm thấy buổi tập');
  });

  it('AITR-11 (c) session_exercise_id không có trong buổi: "Không tìm thấy bài trong buổi tập"', async () => {
    mockTrainerApi({ params: { ...SESSION_PARAMS, session_exercise_id: 'se-x' } });
    await expectBlocked(NOT_IN_SESSION);
  });

  it('AITR-11 (d) se-1 là bài khác slug của route: "Không tìm thấy bài trong buổi tập"', async () => {
    const wsBench: WorkoutSession = { ...WS, exercises: WS.exercises.map((item) => ({ ...item, exercise: BENCH })) };
    mockTrainerApi({ params: SESSION_PARAMS, session: wsBench });
    await expectBlocked(NOT_IN_SESSION);
  });

  it('AITR-11 (e) buổi đã kết thúc: "Buổi tập đã kết thúc, không ghi thêm được"', async () => {
    mockTrainerApi({ params: SESSION_PARAMS, session: { ...WS, status: 'completed' } });
    await expectBlocked(ENDED);
  });

  it('chế độ hiệp thiếu session_exercise_id thì là chế độ tự do, không gọi getSession', async () => {
    mockTrainerApi({ params: { ...FREE_PARAMS, session_id: 'ws-1' } });
    await renderTrainer();

    expect(await screen.findByRole('button', { name: START_LABEL }, WAIT)).toBeTruthy();
    expect(getSession).not.toHaveBeenCalled();
  });
});

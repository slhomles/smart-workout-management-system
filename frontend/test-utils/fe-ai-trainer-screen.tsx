/**
 * Helper dựng sẵn cho test màn `AiTrainerScreen` (spec fe-ai-trainer §5 "Quy ước chung", "Chạy tới tracking").
 * File test PHẢI tự `jest.mock` các module: `@/services/ai-trainer`, `@/services/exercise-wiki`,
 * `@/services/workout`, `@/services/auth`, `expo-router`, `@/screens/ai-trainer/camera` (PoseCamera giả) và
 * `@/utils/pose` (`getPoseRules: jest.fn()`); helper dùng lại các mock đó qua `jest.mocked`.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test.
 */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import AiTrainerScreen from '@/screens/ai-trainer/AiTrainerScreen';
import { PoseCamera, useCameraAccess, type CameraAccess, type PoseCameraProps } from '@/screens/ai-trainer/camera';
import { createAiSet, createPoseAnalysis, listPoseAnalyses } from '@/services/ai-trainer';
import { getMe } from '@/services/auth';
import { getExercise } from '@/services/exercise-wiki';
import { getSession } from '@/services/workout';
import { useActiveWorkout } from '@/store/active-workout';
import type { PoseAnalysis, PoseFrame } from '@/types/ai-trainer';
import type { Me } from '@/types/auth';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import type { WorkoutSession } from '@/types/workout';
import { getPoseRules, type ExerciseRule } from '@/utils/pose';

import { ME_AI, seqFrame, sq, SQ_DETAIL, TARGET_SE1, TR, WS } from './fe-ai-trainer-fixtures';
import { page, renderWithClient, withSafeArea, type WorkoutRender } from './fe-workout-fixtures';

export const WAIT = { timeout: 5000 };
export const START_LABEL = 'Bắt đầu tập với AI';

export const FREE_PARAMS = { slug: 'barbell-back-squat' };
export const SESSION_PARAMS = { slug: 'barbell-back-squat', session_id: 'ws-1', session_exercise_id: 'se-1' };

type TrainerApi = {
  me?: Me;
  params?: Record<string, string>;
  detail?: ExerciseDetail;
  analyses?: PoseAnalysis[];
  session?: WorkoutSession;
  rule?: ExerciseRule | null;
};

/** Quyền camera đã cấp (`request`, `openSettings` là mock). */
export function grantedAccess(): CameraAccess {
  return { status: 'granted', request: jest.fn(async () => undefined), openSettings: jest.fn() };
}

/**
 * Xoá hàng đợi `…Once` của test trước (`clearAllMocks` không xoá) rồi đặt mặc định: `ME_AI`, chế độ tự do,
 * `SQ_DETAIL`, `listPoseAnalyses` rỗng, `getSession` trả `WS`, rule `TR`, camera đã cấp quyền.
 */
export function mockTrainerApi(api: TrainerApi = {}): void {
  const { me = ME_AI, params = FREE_PARAMS, detail = SQ_DETAIL, analyses = [], session = WS, rule = TR } = api;
  for (const fn of [createAiSet, createPoseAnalysis]) jest.mocked(fn).mockReset();
  jest.mocked(useLocalSearchParams).mockReturnValue(params);
  jest.mocked(getMe).mockReset().mockResolvedValue(me);
  jest.mocked(getExercise).mockReset().mockResolvedValue(detail);
  jest.mocked(listPoseAnalyses).mockReset().mockResolvedValue(page(analyses));
  jest.mocked(getSession).mockReset().mockResolvedValue(session);
  jest.mocked(getPoseRules).mockReset().mockReturnValue(rule);
  jest.mocked(useCameraAccess).mockReset().mockReturnValue(grantedAccess());
}

export function renderTrainer(): Promise<WorkoutRender> {
  return renderWithClient(withSafeArea(<AiTrainerScreen />));
}

export function button(label: string) {
  return screen.getByRole('button', { name: label });
}

/** Props lần render cuối của `PoseCamera` giả. */
export function cameraProps(): PoseCameraProps {
  const props = jest.mocked(PoseCamera).mock.calls.at(-1)?.[0];
  if (props === undefined) throw new Error('PoseCamera chưa được render');
  return props;
}

export async function sendFrame(frame: PoseFrame): Promise<void> {
  await act(async () => {
    cameraProps().onPose(frame);
  });
}

/** Chờ intro rồi bấm "Bắt đầu tập với AI". */
export async function pressStart(): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name: START_LABEL }, WAIT));
}

/**
 * "Chạy tới tracking" (spec §5): camera đã cấp quyền, bấm bắt đầu, gửi `sq(t,170,170)` với t = 6000…9000;
 * khung 9000 làm `is_done` nên được đưa vào phiên.
 */
export async function runToTracking(): Promise<void> {
  await pressStart();
  for (const t of [6000, 7000, 8000, 9000]) await sendFrame(sq(t, 170, 170));
}

/** Gửi lần lượt Fn…Fm của `SEQ`. */
export async function sendSeq(from: number, to: number): Promise<void> {
  for (let n = from; n <= to; n += 1) await sendFrame(seqFrame(n));
}

/** Gửi F2–F13 của `SEQ` (3 rep như AITR-03) rồi bấm "Dừng" để sang tổng kết. */
export async function finishSeq(): Promise<void> {
  await sendSeq(2, 13);
  await fireEvent.press(screen.getByRole('button', { name: 'Dừng' }));
}

/** Chế độ hiệp với `WS` và store `useActiveWorkout` như quy ước spec §5 ("Fixture"). */
export function mockSessionMode(api: Omit<TrainerApi, 'params'> = {}): void {
  mockTrainerApi({ ...api, params: SESSION_PARAMS });
  useActiveWorkout.setState({ sessionId: 'ws-1', targets: { 'se-1': TARGET_SE1 } });
}

/** Chế độ hiệp: render, "Chạy tới tracking", gửi F2–F13, bấm "Dừng"; trả kết quả render (có `client`). */
export async function renderSessionSummary(): Promise<WorkoutRender> {
  const view = await renderTrainer();
  await runToTracking();
  await finishSeq();
  return view;
}

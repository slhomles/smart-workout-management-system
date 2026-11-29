/**
 * Helper dựng sẵn cho test màn đang tập `WorkoutSessionScreen` (spec fe-workout §5 FEWO-16 → FEWO-22).
 * File test PHẢI tự `jest.mock('@/services/auth')`, `jest.mock('@/services/workout')`, mock `expo-router` và
 * `react-native-body-highlighter`; helper dùng lại các mock đó qua `jest.mocked`.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test.
 */
import { screen, waitFor, within } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import WorkoutSessionScreen from '@/screens/workout/WorkoutSessionScreen';
import { getMe } from '@/services/auth';
import { createSet, deleteSet, finishSession, getSession, listSessions } from '@/services/workout';
import type { Me } from '@/types/auth';
import type { ExerciseSet, WorkoutSession } from '@/types/workout';

import { DEMO_ME, page, renderWithClient, toSummary, WS_CUR, WS_PREV, type WorkoutRender } from './fe-workout-fixtures';

export const WAIT = { timeout: 5000 };

/** ws-cur với các hiệp đã ghi theo `session_exercise_id` (vd `{ 'se-1': [...] }`). */
export function sessionWithSets(setsByExercise: Record<string, ExerciseSet[]>, base: WorkoutSession = WS_CUR): WorkoutSession {
  return {
    ...base,
    exercises: base.exercises.map((item) => ({ ...item, sets: setsByExercise[item.id] ?? item.sets })),
  };
}

type SessionApi = {
  me?: Me;
  /** Buổi trả về cho `getSession('ws-cur')`. */
  current?: WorkoutSession;
  /** Các buổi `completed` của `listSessions` (lần trước); `getSession` trả đúng buổi theo id. */
  previous?: WorkoutSession[];
};

/**
 * Xoá hàng đợi `…Once` của test trước (`clearAllMocks` không xoá) rồi đặt API mặc định: `getMe`, `getSession`
 * theo id, `listSessions` (completed) trả danh sách tóm tắt của `previous`.
 */
export function mockSessionApi({ me = DEMO_ME, current = WS_CUR, previous = [WS_PREV] }: SessionApi = {}): void {
  for (const fn of [createSet, deleteSet, finishSession]) jest.mocked(fn).mockReset();
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'ws-cur' });
  jest.mocked(getMe).mockReset().mockResolvedValue(me);
  jest.mocked(listSessions).mockReset().mockResolvedValue(page(previous.map(toSummary)));
  jest
    .mocked(getSession)
    .mockReset()
    .mockImplementation(async (id: string) => previous.find((session) => session.id === id) ?? current);
}

export function renderSessionScreen(): Promise<WorkoutRender> {
  return renderWithClient(<WorkoutSessionScreen />);
}

/** Phạm vi một hàng của bảng hiệp (`View` có `accessibilityLabel="Hiệp {n}"`). */
export function setRow(setNo: number) {
  return within(screen.getByLabelText(`Hiệp ${setNo}`));
}

/** Nút theo `accessibilityLabel` (spec §2.4: nhãn = chữ trên nút). */
export function button(label: string) {
  return screen.getByRole('button', { name: label });
}

/** Giá trị hiện tại của ô nhập theo nhãn ("Số rep", "Mức tạ", "Số giây"). */
export function inputValue(label: string): unknown {
  return screen.getByLabelText(label).props.value;
}

/** Chờ bảng hiệp hiện và cột "Lần trước" của hàng 1 có giá trị (ws-prev đã tải). */
export async function waitForPrevious(text = '8 × 60 kg'): Promise<void> {
  await screen.findByLabelText('Hiệp 1', {}, WAIT);
  await waitFor(() => expect(setRow(1).getByText(text)).toBeTruthy(), WAIT);
}

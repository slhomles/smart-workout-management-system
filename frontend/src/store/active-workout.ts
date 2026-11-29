/**
 * Buổi tập đang chạy (spec fe-workout §2.3, §6 ý 6): mục tiêu theo giáo án và hai đồng hồ (sẵn sàng, nghỉ).
 * Chỉ giữ trong bộ nhớ (Q4). Đồng hồ lưu thời điểm kết thúc (ms) thay vì đếm ngược, để app chạy nền hay
 * đổi màn vẫn đúng giờ (`AGENT_RESOURCES.md` §3.1).
 */
import { create } from 'zustand';

import { READY_SECONDS } from '@/screens/workout/set-logic';
import type { PlanExerciseTarget } from '@/types/workout';

const MS_PER_SECOND = 1000;

export type BeginWorkoutInput = {
  sessionId: string;
  planId: string | null;
  planDayId: string | null;
  /** Khoá là `session_exercise_id`. */
  targets: Record<string, PlanExerciseTarget>;
  now: number;
};

type ActiveWorkoutData = {
  sessionId: string | null;
  planId: string | null;
  planDayId: string | null;
  targets: Record<string, PlanExerciseTarget>;
  readyEndsAt: number | null;
  restEndsAt: number | null;
};

type ActiveWorkoutState = ActiveWorkoutData & {
  begin: (input: BeginWorkoutInput) => void;
  clearReady: () => void;
  startRest: (seconds: number, now: number) => void;
  addRest: (seconds: number) => void;
  clearRest: () => void;
  reset: () => void;
};

function initialData(): ActiveWorkoutData {
  return { sessionId: null, planId: null, planDayId: null, targets: {}, readyEndsAt: null, restEndsAt: null };
}

export const useActiveWorkout = create<ActiveWorkoutState>((set) => ({
  ...initialData(),
  begin: ({ sessionId, planId, planDayId, targets, now }) =>
    set({ sessionId, planId, planDayId, targets, readyEndsAt: now + READY_SECONDS * MS_PER_SECOND, restEndsAt: null }),
  clearReady: () => set({ readyEndsAt: null }),
  startRest: (seconds, now) => set({ restEndsAt: now + seconds * MS_PER_SECOND }),
  // Không có đồng hồ nghỉ đang chạy thì không có gì để cộng thêm.
  addRest: (seconds) =>
    set((state) => (state.restEndsAt === null ? {} : { restEndsAt: state.restEndsAt + seconds * MS_PER_SECOND })),
  clearRest: () => set({ restEndsAt: null }),
  reset: () => set(initialData()),
}));

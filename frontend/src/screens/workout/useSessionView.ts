/**
 * Dữ liệu hiển thị của màn đang tập (spec fe-workout §2.2 "Đang tập"): mục tiêu, lần trước và hôm nay của
 * từng bài, bài đang chọn, số hàng thêm theo bài. Mục tiêu chỉ lấy từ store khi store đang giữ đúng buổi này.
 */
import { useState } from 'react';

import { usePreviousSessions } from '@/hooks/workout/usePreviousSessions';
import { useActiveWorkout } from '@/store/active-workout';
import type { PlanExerciseTarget, SessionExercise, WorkoutSession } from '@/types/workout';

import { buildSetRows, findPreviousSets, nextPending, type SetRow } from './set-logic';

export type ExerciseView = { item: SessionExercise; target: PlanExerciseTarget | null; rows: SetRow[] };

type ExerciseViewsInput = {
  session: WorkoutSession;
  targets: Record<string, PlanExerciseTarget> | null;
  previousSessions: WorkoutSession[];
  extraRows: Record<string, number>;
};

function buildExerciseViews({ session, targets, previousSessions, extraRows }: ExerciseViewsInput): ExerciseView[] {
  return [...session.exercises]
    .sort((a, b) => a.order_no - b.order_no)
    .map((item) => {
      const target = targets?.[item.id] ?? null;
      const rows = buildSetRows({
        targetSets: target?.target_sets ?? null,
        logged: item.sets,
        previous: findPreviousSets(previousSessions, item.exercise.id, session.id),
        extraRows: extraRows[item.id] ?? 0,
      });
      return { item, target, rows };
    });
}

export function useSessionView(session: WorkoutSession) {
  const targets = useActiveWorkout((state) => (state.sessionId === session.id ? state.targets : null));
  const previousSessions = usePreviousSessions();
  // Khoá là `session_exercise_id`; nút "Thêm hiệp" tăng số hàng của riêng bài đó.
  const [extraRows, setExtraRows] = useState<Record<string, number>>({});
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const exercises = buildExerciseViews({ session, targets, previousSessions, extraRows });
  // Chưa chọn thì là bài đầu tiên còn hiệp chưa ghi; ghi hết thì bài đầu.
  const defaultIndex = nextPending(exercises.map((view) => view.rows), 0)?.exerciseIndex ?? 0;
  const selectedIndex = pickedIndex !== null && pickedIndex < exercises.length ? pickedIndex : defaultIndex;
  const addRow = (sessionExerciseId: string) =>
    setExtraRows((current) => ({ ...current, [sessionExerciseId]: (current[sessionExerciseId] ?? 0) + 1 }));
  return { exercises, selectedIndex, selected: exercises[selectedIndex], select: setPickedIndex, addRow };
}

export type SessionView = ReturnType<typeof useSessionView>;

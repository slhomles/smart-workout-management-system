import { FullscreenTimer } from '@/components/common';
import { useCountdown } from '@/hooks/workout/useCountdown';
import { useActiveWorkout } from '@/store/active-workout';

import { nextPending, type PendingSet } from './set-logic';
import type { ExerciseView, SessionView } from './useSessionView';

// Nút "+20s" của ảnh mẫu 10 (spec fe-workout §2.2 "Nghỉ", §2.4).
const ADD_REST_SECONDS = 20;

/** "TIẾP THEO {i}/{n}: {tên bài} – hiệp {set_no}", hoặc "TIẾP THEO: Kết thúc buổi tập" khi đã ghi hết (spec §2.2 "Nghỉ"). */
export function restNextLabel(next: PendingSet | null, exercises: ExerciseView[]): string {
  if (next === null) return 'TIẾP THEO: Kết thúc buổi tập';
  const name = exercises[next.exerciseIndex]?.item.exercise.name ?? '';
  return `TIẾP THEO ${next.exerciseIndex + 1}/${exercises.length}: ${name} – hiệp ${next.set_no}`;
}

type Props = { endsAt: number; view: SessionView };

/**
 * Màn "NGHỈ" toàn màn xanh (ảnh mẫu 10; spec fe-workout §2.2 "Nghỉ"), thay cho bảng hiệp. Số giây còn lại tính
 * lại mỗi giây từ thời điểm kết thúc trong store (`AGENT_RESOURCES.md` §3.1), nên rời màn rồi quay lại vẫn đúng giờ.
 * Bỏ qua hoặc hết giờ thì xoá đồng hồ nghỉ và chuyển sang bài của hiệp kế tiếp.
 */
export function RestView({ endsAt, view }: Props) {
  const clearRest = useActiveWorkout((state) => state.clearRest);
  const addRest = useActiveWorkout((state) => state.addRest);
  const next = nextPending(
    view.exercises.map((exercise) => exercise.rows),
    view.selectedIndex,
  );
  const finishRest = () => {
    if (next !== null) view.select(next.exerciseIndex);
    clearRest();
  };
  const remaining = useCountdown(endsAt, finishRest);
  return (
    <FullscreenTimer
      title="NGHỈ"
      secondsLeft={remaining}
      nextLabel={restNextLabel(next, view.exercises)}
      onAdd={() => addRest(ADD_REST_SECONDS)}
      onSkip={finishRest}
    />
  );
}

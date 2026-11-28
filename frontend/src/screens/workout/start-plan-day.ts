/**
 * Bắt đầu buổi tập từ một buổi của giáo án (spec fe-workout §2.2 "`startPlanDay`", §6 ý 5).
 * Dependency truyền vào rõ ràng để hàm không phụ thuộc React, router hay store cụ thể.
 */
import type { BeginWorkoutInput } from '@/store/active-workout';
import type {
  AddSessionExerciseRequest,
  ExerciseAlternative,
  PlanDay,
  PlanExercise,
  PlanExerciseTarget,
  SessionExercise,
  StartSessionRequest,
  WorkoutSession,
} from '@/types/workout';

/** Bài đã đổi cho buổi sắp bắt đầu, khoá là `PlanExercise.id` (state cục bộ, không sửa giáo án). */
export type ExerciseSwaps = Record<string, ExerciseAlternative>;

export type StartPlanDayInput = { planId: string; day: PlanDay; swaps: ExerciseSwaps };

export type StartPlanDayDeps = {
  startSession: (body: StartSessionRequest) => Promise<WorkoutSession>;
  addSessionExercise: (sessionId: string, body: AddSessionExerciseRequest) => Promise<SessionExercise>;
  begin: (input: BeginWorkoutInput) => void;
  invalidateSessions: () => void;
  navigate: (href: string) => void;
  now: () => number;
};

/** Ghi chú của bài thay, theo `AGENT_RESOURCES.md` §3.1 "ghi lại bài gốc và bài thay". */
export function swapNote(original: PlanExercise): string {
  return `Thay cho ${original.exercise.name}`;
}

export function toPlanTarget(ex: PlanExercise): PlanExerciseTarget {
  const { target_sets, target_reps_min, target_reps_max, target_duration_seconds, target_weight_kg, rest_seconds } = ex;
  return { target_sets, target_reps_min, target_reps_max, target_duration_seconds, target_weight_kg, rest_seconds };
}

function sessionExerciseBody(ex: PlanExercise, swap: ExerciseAlternative | undefined): AddSessionExerciseRequest {
  // `added_via` chỉ nhận manual | wiki | equipment_scan (schemas/workout.py), chưa có 'plan' (spec §6 ý 5, Q1).
  if (!swap) return { exercise_id: ex.exercise.id, added_via: 'manual' };
  return { exercise_id: swap.id, added_via: 'manual', notes: swapNote(ex) };
}

/** Thêm từng bài, chờ lần trước xong, để `order_no` của server khớp thứ tự giáo án (spec §6 ý 5). */
async function addExercises(
  sessionId: string,
  input: StartPlanDayInput,
  deps: StartPlanDayDeps,
): Promise<Record<string, PlanExerciseTarget>> {
  const targets: Record<string, PlanExerciseTarget> = {};
  const ordered = [...input.day.exercises].sort((a, b) => a.order_no - b.order_no);
  for (const ex of ordered) {
    const added = await deps.addSessionExercise(sessionId, sessionExerciseBody(ex, input.swaps[ex.id]));
    // Mục tiêu luôn là của bài gốc trong giáo án, kể cả khi đã đổi bài.
    targets[added.id] = toPlanTarget(ex);
  }
  return targets;
}

/**
 * Lỗi ở bước tạo buổi hay thêm bài thì dừng: không `begin`, không điều hướng, ném lỗi cho màn hiện thông điệp.
 * Lỗi khi thêm bài vẫn invalidate `['workout-sessions']` vì buổi đã tạo trên server (trang chủ hiện thẻ buổi dở).
 */
export async function startPlanDay(input: StartPlanDayInput, deps: StartPlanDayDeps): Promise<WorkoutSession> {
  const session = await deps.startSession({ name: input.day.name });
  let targets: Record<string, PlanExerciseTarget>;
  try {
    targets = await addExercises(session.id, input, deps);
  } catch (err) {
    deps.invalidateSessions();
    throw err;
  }
  deps.begin({ sessionId: session.id, planId: input.planId, planDayId: input.day.id, targets, now: deps.now() });
  deps.invalidateSessions();
  deps.navigate('/workout/session/' + session.id);
  return session;
}

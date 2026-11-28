/**
 * Dữ liệu giả bài tập, giáo án, giáo án mẫu và lịch tập của `fe-workout` (spec fe-workout §5 "Dữ liệu giả";
 * seed `05_plan_templates.sql`, `03_exercises.sql`). Tách khỏi `fe-workout-fixtures.tsx` để mỗi file ≤ 300 dòng;
 * test import qua `fe-workout-fixtures.tsx`.
 */
import type { Page } from '@/types/page';
import type {
  ExerciseAlternative,
  ExerciseRef,
  PlanDay,
  PlanExercise,
  PlanExerciseTarget,
  PlanTemplate,
  ScheduledPlanDay,
  ScheduledWorkout,
  WorkoutPlan,
} from '@/types/workout';

import { page } from './fe-dashboard-fixtures';

// --- Bài tập (ExerciseRefSchema) ---
export const BENCH: ExerciseRef = { id: 26, slug: 'barbell-bench-press', name: 'Đẩy ngực với tạ đòn', supports_ai_tracking: true };
export const INCLINE: ExerciseRef = { id: 28, slug: 'incline-dumbbell-press', name: 'Đẩy ngực dốc lên tạ đơn', supports_ai_tracking: false };
export const PULLUP: ExerciseRef = { id: 38, slug: 'pull-up', name: 'Hít xà đơn', supports_ai_tracking: true };
export const SQUAT: ExerciseRef = { id: 15, slug: 'barbell-back-squat', name: 'Squat với tạ đòn', supports_ai_tracking: true };
export const PLANK: ExerciseRef = { id: 50, slug: 'plank', name: 'Plank', supports_ai_tracking: true };

// --- /workout-plans ---
type PlanExerciseInput = Pick<PlanExercise, 'id' | 'order_no' | 'exercise' | 'target_sets'> & Partial<PlanExercise>;

export function planExercise(input: PlanExerciseInput): PlanExercise {
  return {
    target_reps_min: null,
    target_reps_max: null,
    target_duration_seconds: null,
    target_weight_kg: null,
    target_rpe: null,
    rest_seconds: null,
    tempo_eccentric_s: null,
    tempo_pause_bottom_s: null,
    tempo_concentric_s: null,
    tempo_pause_top_s: null,
    notes: null,
    ...input,
  };
}

/** Mục tiêu của một bài giáo án, đúng các field store `useActiveWorkout` giữ. */
export function toTarget(ex: PlanExercise): PlanExerciseTarget {
  const { target_sets, target_reps_min, target_reps_max, target_duration_seconds, target_weight_kg, rest_seconds } = ex;
  return { target_sets, target_reps_min, target_reps_max, target_duration_seconds, target_weight_kg, rest_seconds };
}

export const PE_1 = planExercise({
  id: 'pe-1',
  order_no: 1,
  exercise: BENCH,
  target_sets: 4,
  target_reps_min: 6,
  target_reps_max: 8,
  target_rpe: 8,
  rest_seconds: 150,
  tempo_eccentric_s: 3,
  tempo_pause_bottom_s: 1,
  tempo_concentric_s: 1,
  tempo_pause_top_s: 0,
});
export const PE_2 = planExercise({
  id: 'pe-2',
  order_no: 2,
  exercise: INCLINE,
  target_sets: 3,
  target_reps_min: 8,
  target_reps_max: 10,
  rest_seconds: 120,
});
export const PE_PULLUP = planExercise({
  id: 'pe-3',
  order_no: 1,
  exercise: PULLUP,
  target_sets: 4,
  target_reps_min: 6,
  target_reps_max: 8,
  rest_seconds: 120,
});
export const PE_SQUAT = planExercise({
  id: 'pe-4',
  order_no: 1,
  exercise: SQUAT,
  target_sets: 4,
  target_reps_min: 6,
  target_reps_max: 8,
  rest_seconds: 180,
});

/** Mục tiêu bài theo thời gian (FEWO-01, FEWO-19 d). */
export const PLANK_TARGET: PlanExerciseTarget = {
  target_sets: 3,
  target_reps_min: null,
  target_reps_max: null,
  target_duration_seconds: 30,
  target_weight_kg: null,
  rest_seconds: 60,
};

export const DAY_PUSH: PlanDay = { id: 'day-push', day_no: 1, name: 'Push – Ngực/Vai/Tay sau', notes: null, exercises: [PE_1, PE_2] };
export const DAY_PULL: PlanDay = { id: 'day-pull', day_no: 2, name: 'Pull – Lưng/Tay trước', notes: null, exercises: [PE_PULLUP] };
export const DAY_LEGS: PlanDay = { id: 'day-legs', day_no: 3, name: 'Legs – Chân/Mông', notes: null, exercises: [PE_SQUAT] };

export const PLAN_PPL: WorkoutPlan = {
  id: 'plan-ppl',
  name: 'PPL của An',
  description: 'Chia nhóm cơ theo kiểu đẩy – kéo – chân, 3 hoặc 6 buổi/tuần, tập trung tăng cơ.',
  source_plan_id: '5eed1000-0000-4000-8000-000000000002',
  goal_type_id: 2,
  difficulty_level_id: 2,
  duration_weeks: 12,
  status: 'active',
  days: [DAY_PUSH, DAY_PULL, DAY_LEGS],
  created_at: '2026-10-14T04:05:56Z',
  updated_at: '2026-10-14T04:05:56Z',
};

export const PLAN_OLD: WorkoutPlan = { ...PLAN_PPL, id: 'plan-old', name: 'PPL (giai đoạn trước)', status: 'archived' };

export const PLAN_DRAFT: WorkoutPlan = {
  ...PLAN_PPL,
  id: 'plan-draft',
  name: 'Giáo án cho khách mới (nháp)',
  description: null,
  source_plan_id: null,
  duration_weeks: null,
  status: 'draft',
  days: [{ ...DAY_LEGS, id: 'day-draft', day_no: 1, exercises: [{ ...PE_SQUAT, id: 'pe-draft' }] }],
};

// --- /plan-templates ---
export const T1: PlanTemplate = {
  id: '5eed1000-0000-4000-8000-000000000001',
  name: 'Full Body cho người mới',
  description: 'Hai buổi toàn thân luân phiên, 2–3 buổi/tuần. Dùng tạ đơn, máy và trọng lượng cơ thể; ưu tiên học kỹ thuật.',
  goal_type_id: null,
  difficulty: { id: 1, code: 'beginner', name: 'Cơ bản', rank: 1 },
  duration_weeks: 8,
  day_count: 2,
  created_at: '2026-01-01T00:00:00Z',
};

export const T2: PlanTemplate = {
  ...T1,
  id: '5eed1000-0000-4000-8000-000000000002',
  name: 'Push / Pull / Legs',
  description: 'Chia nhóm cơ theo kiểu đẩy – kéo – chân, 3 hoặc 6 buổi/tuần, tập trung tăng cơ.',
  difficulty: { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 },
  duration_weeks: 12,
  day_count: 3,
};

// --- /scheduled-workouts (tuần 23–29/11/2026) ---
export const PUSH_REF: ScheduledPlanDay = {
  id: 'day-push',
  plan_id: 'plan-ppl',
  plan_name: 'PPL của An',
  day_no: 1,
  name: 'Push – Ngực/Vai/Tay sau',
};
export const LEGS_REF: ScheduledPlanDay = { ...PUSH_REF, id: 'day-legs', day_no: 3, name: 'Legs – Chân/Mông' };

type ScheduleInput = Pick<ScheduledWorkout, 'id' | 'scheduled_date'> & Partial<ScheduledWorkout>;

export function schedule(input: ScheduleInput): ScheduledWorkout {
  return {
    title: null,
    notes: null,
    status: 'planned',
    plan_day: null,
    recovery_warning_ack_at: null,
    workout_session_id: null,
    is_completed: false,
    created_at: '2026-11-20T01:00:00Z',
    ...input,
  };
}

export const SC_1 = schedule({
  id: 'sc-1',
  scheduled_date: '2026-11-23',
  plan_day: PUSH_REF,
  is_completed: true,
  workout_session_id: 'ws-old',
});
export const SC_2 = schedule({ id: 'sc-2', scheduled_date: '2026-11-24', status: 'skipped', notes: 'Bận việc đột xuất' });
export const SC_3 = schedule({
  id: 'sc-3',
  scheduled_date: '2026-11-26',
  title: 'Tập bù Push',
  plan_day: PUSH_REF,
  recovery_warning_ack_at: '2026-11-25T02:00:00Z',
});
export const SC_4 = schedule({ id: 'sc-4', scheduled_date: '2026-11-26', title: 'Chạy bộ công viên' });
export const SC_5 = schedule({ id: 'sc-5', scheduled_date: '2026-11-28', plan_day: LEGS_REF });

export const WEEK_SCHEDULES: Page<ScheduledWorkout> = page([SC_1, SC_2, SC_3, SC_4, SC_5]);

// --- /exercises/{id}/alternatives (FEWO-11, FEWO-12) ---
export const MACHINE_PRESS: ExerciseAlternative = {
  id: 29,
  slug: 'machine-chest-press',
  name: 'Đẩy ngực máy',
  difficulty_rank: 1,
  is_curated: true,
  muscle_overlap: 1,
  score: 1.55,
};
export const DUMBBELL_PRESS: ExerciseAlternative = {
  id: 27,
  slug: 'dumbbell-bench-press',
  name: 'Đẩy ngực tạ đơn',
  difficulty_rank: 2,
  is_curated: false,
  muscle_overlap: 1,
  score: 1.2,
};

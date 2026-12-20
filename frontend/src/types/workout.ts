/**
 * Kiểu dữ liệu tab Tập luyện (spec fe-workout §2.3), khớp `backend/app/schemas/workout.py`, `workout_routine.py`,
 * `schedule.py`, `recovery.py`, `catalog.py`. Giữ snake_case như JSON; UUID là `string`, ID danh mục và
 * `ExerciseSet.id` là `number` (frontend-standards §3); ngày là `yyyy-mm-dd`, thời điểm là chuỗi ISO; đơn vị SI.
 */
import type {
  ListMuscleRecoveryParams as DashboardRecoveryParams,
  MuscleRecoveryStatus,
  RecoveryStatus,
} from '@/types/dashboard';
import type { AlternativesParams, ExerciseAlternative } from '@/types/exercise-wiki';

// Dùng lại kiểu đã có của fe-dashboard và fe-exercise-wiki (cùng schema backend), không định nghĩa lại.
export type { AlternativesParams, ExerciseAlternative, MuscleRecoveryStatus, RecoveryStatus };

// --- Bài tập (ExerciseRefSchema) ---
export type ExerciseRef = {
  id: number;
  slug: string;
  name: string;
  supports_ai_tracking: boolean;
};

// --- /workout-plans ---
export type PlanExercise = {
  id: string;
  order_no: number;
  exercise: ExerciseRef;
  target_sets: number;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_duration_seconds: number | null;
  target_weight_kg: number | null;
  target_rpe: number | null;
  rest_seconds: number | null;
  tempo_eccentric_s: number | null;
  tempo_pause_bottom_s: number | null;
  tempo_concentric_s: number | null;
  tempo_pause_top_s: number | null;
  notes: string | null;
};

export type PlanExerciseTarget = Pick<
  PlanExercise,
  'target_sets' | 'target_reps_min' | 'target_reps_max' | 'target_duration_seconds' | 'target_weight_kg' | 'rest_seconds'
>;

export type PlanDay = {
  id: string;
  day_no: number;
  name: string;
  notes: string | null;
  exercises: PlanExercise[];
};

export type PlanStatus = 'draft' | 'active' | 'archived';

export type WorkoutPlan = {
  id: string;
  name: string;
  description: string | null;
  source_plan_id: string | null;
  goal_type_id: number | null;
  difficulty_level_id: number | null;
  duration_weeks: number | null;
  status: PlanStatus;
  days: PlanDay[];
  created_at: string;
  updated_at: string;
};

/** Chỉ nhân bản giáo án mẫu; tự soạn giáo án ngoài phạm vi (spec §3). */
export type CreateWorkoutPlanRequest = {
  source_plan_id: string;
  name?: string;
  status?: 'draft' | 'active';
};

export type ListWorkoutPlansParams = {
  status?: PlanStatus;
  limit?: number;
  cursor?: string;
};

// --- /plan-templates (PlanTemplateSummaryResponse) ---
export type Difficulty = {
  id: number;
  code: string;
  name: string;
  rank: number;
};

export type PlanTemplate = {
  id: string;
  name: string;
  description: string | null;
  goal_type_id: number | null;
  difficulty: Difficulty | null;
  duration_weeks: number | null;
  day_count: number;
  created_at: string;
};

export type ListPlanTemplatesParams = {
  goal_type_id?: number;
  difficulty_level_id?: number;
  limit?: number;
  cursor?: string;
};

// --- /scheduled-workouts ---
export type ScheduleStatus = 'planned' | 'skipped' | 'cancelled';

export type ScheduledPlanDay = {
  id: string;
  plan_id: string;
  plan_name: string;
  day_no: number;
  name: string;
};

export type ScheduledWorkout = {
  id: string;
  scheduled_date: string;
  title: string | null;
  notes: string | null;
  status: ScheduleStatus;
  /** `null` = buổi tự do. */
  plan_day: ScheduledPlanDay | null;
  recovery_warning_ack_at: string | null;
  workout_session_id: string | null;
  is_completed: boolean;
  created_at: string;
};

export type CreateScheduleRequest = {
  scheduled_date: string;
  plan_day_id?: string;
  title?: string;
  notes?: string;
  acknowledge_recovery_warning?: boolean;
};

export type ListSchedulesParams = {
  from?: string;
  to?: string;
  status?: ScheduleStatus;
  limit?: number;
  cursor?: string;
};

// --- /recovery ---
/** Thêm bộ lọc `recovery_status` (MuscleRecoveryListQuery) cho màn xếp lịch. */
export type ListMuscleRecoveryParams = DashboardRecoveryParams & { recovery_status?: RecoveryStatus };

export type RecoveryPrediction = {
  session_id: string;
  session_name: string | null;
  trained_at: string;
  muscle_group_id: number;
  muscle_code: string;
  muscle_name: string;
  model_version: string;
  fatigue_score: number;
  recovered_at: string;
  predicted_at: string;
};

/** Buổi không có tải phục hồi thì `model_version` null và `predictions` rỗng. */
export type PredictRecoveryResponse = {
  session_id: string;
  model_version: string | null;
  predictions: RecoveryPrediction[];
};

// --- /workout-sessions ---
export type SessionStatus = 'in_progress' | 'completed' | 'abandoned';
export type SetType = 'warmup' | 'working' | 'drop' | 'failure';
export type LogSource = 'manual' | 'ai_realtime' | 'ai_video';
export type AddedVia = 'plan' | 'manual' | 'wiki' | 'equipment_scan';

export type ExerciseSet = {
  id: number;
  set_no: number;
  set_type: SetType;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
  rpe: number | null;
  rest_seconds: number | null;
  source: LogSource;
  completed_at: string | null;
  volume_kg: number | null;
  est_1rm_kg: number | null;
  /** Tempo do AI đo; màn tập luyện không đọc field này. */
  tempo: unknown | null;
};

export type ExerciseSetDetail = ExerciseSet & { rep_events: unknown[] };

export type SessionExercise = {
  id: string;
  exercise: ExerciseRef;
  order_no: number;
  added_via: AddedVia;
  notes: string | null;
  sets: ExerciseSet[];
};

export type WorkoutSessionSummary = {
  id: string;
  name: string | null;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  duration_minutes: number | null;
  exercise_count: number;
  completed_set_count: number;
  total_reps: number;
  total_volume_kg: number;
  est_calories_kcal: number | null;
};

export type WorkoutSession = WorkoutSessionSummary & {
  session_rpe: number | null;
  notes: string | null;
  exercises: SessionExercise[];
};

export type ListSessionsParams = {
  status?: SessionStatus;
  limit?: number;
  cursor?: string;
};

export type StartSessionRequest = { name?: string; notes?: string };

/**
 * `added_via`: `manual` (fe-workout), `equipment_scan` (fe-equipment-scanner) và `wiki` (lưu AI ở chế độ tự do,
 * fe-ai-free-save §6 ý 2); backend nhận manual | wiki | equipment_scan, chưa có `plan` (spec fe-workout §6 ý 5, Q1).
 */
export type AddSessionExerciseRequest = {
  exercise_id: number;
  added_via: 'manual' | 'equipment_scan' | 'wiki';
  notes?: string;
};

export type CreateSetRequest = {
  set_type: 'working';
  source: 'manual';
  reps?: number;
  weight_kg?: number;
  duration_seconds?: number;
};

export type FinishSessionRequest = { status: 'completed' | 'abandoned' };

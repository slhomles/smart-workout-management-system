/**
 * Dữ liệu giả cho test của `fe-ai-trainer` (spec fe-ai-trainer §5 "Fixture"; seed `03_exercises.sql`):
 * `SQ_DETAIL`, buổi `WS`, mục tiêu `TARGET_SE1`, hiệp đã lưu `SAVED_SET`. Rule và khung hình ở
 * `fe-ai-trainer-pose-data.ts`. Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test.
 */
import type { Me } from '@/types/auth';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import type { RepEvent } from '@/types/pose';
import type { ExerciseSetDetail, PlanExerciseTarget, WorkoutSession } from '@/types/workout';

import { DEMO_ME } from './fe-workout-fixtures';
import { SQUAT } from './fe-workout-plan-data';
import { exerciseSet, sessionExercise } from './fe-workout-session-data';

export * from './fe-ai-trainer-pose-data';

const INTERMEDIATE = { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 };

/** `me` của màn AI (spec §5 "Fixture"): `ai:use`, `workout:manage_own`, `exercise:read`, hệ mét. */
export const ME_AI: Me = {
  ...DEMO_ME,
  unit_system: 'metric',
  permissions: ['exercise:read', 'workout:manage_own', 'ai:use'],
};

/** `barbell-back-squat` theo seed; chỉ giữ 3 lỗi spec dùng (id 1, 2, 4). */
export const SQ_DETAIL: ExerciseDetail = {
  id: SQUAT.id,
  slug: SQUAT.slug,
  name: SQUAT.name,
  name_en: 'Barbell Back Squat',
  description: 'Bài đa khớp nền tảng cho thân dưới, tạ đặt trên lưng trên.',
  category: 'strength',
  mechanic: 'compound',
  force_type: 'push',
  is_unilateral: false,
  met_value: 5,
  supports_ai_tracking: true,
  difficulty: INTERMEDIATE,
  muscles: [
    { muscle_group_id: 20, code: 'quads', name: 'Đùi trước', name_en: null, role: 'primary', activation_ratio: 1 },
    { muscle_group_id: 22, code: 'glutes', name: 'Mông', name_en: null, role: 'primary', activation_ratio: 0.8 },
  ],
  equipment: [{ equipment_id: 1, code: 'barbell', name: 'Tạ đòn', name_en: null, is_optional: false }],
  instructions: [
    { step_no: 1, content: 'Đặt tạ trên phần cơ cầu vai, hai tay nắm thanh rộng hơn vai, chân rộng bằng vai.' },
    { step_no: 2, content: 'Hít sâu, siết bụng, đẩy hông ra sau và gập gối hạ người xuống.' },
  ],
  mistakes: [
    {
      id: 1,
      code: 'SQUAT_BACK_ROUNDING',
      title: 'Cong lưng dưới',
      description: 'Lưng dưới bị cong (butt wink) ở đáy squat, tăng áp lực lên đĩa đệm.',
      correction_cue: 'Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.',
      at_risk_joint: 'spine',
      is_ai_detectable: true,
      display_order: 1,
    },
    {
      id: 2,
      code: 'SQUAT_KNEE_VALGUS',
      title: 'Gối chụm vào trong',
      description: 'Gối đổ vào trong khi đứng lên.',
      correction_cue: 'Đẩy gối hướng theo mũi chân, siết mông.',
      at_risk_joint: 'knee',
      is_ai_detectable: true,
      display_order: 2,
    },
    {
      id: 4,
      code: 'SQUAT_SHALLOW_DEPTH',
      title: 'Xuống chưa đủ sâu',
      description: 'Đùi chưa song song sàn.',
      correction_cue: 'Hạ thêm đến khi hông ngang hoặc thấp hơn gối.',
      at_risk_joint: null,
      is_ai_detectable: true,
      display_order: 4,
    },
  ],
  media: [],
};

/** Buổi `ws-1` đang tập: `se-1` là squat với 2 hiệp đã ghi (55 kg, 60 kg). */
export const WS: WorkoutSession = {
  id: 'ws-1',
  name: 'Legs – Chân/Mông',
  status: 'in_progress',
  started_at: '2026-11-29T02:00:00Z',
  ended_at: null,
  duration_minutes: null,
  exercise_count: 1,
  completed_set_count: 2,
  total_reps: 16,
  total_volume_kg: 920,
  est_calories_kcal: null,
  session_rpe: null,
  notes: null,
  exercises: [
    sessionExercise({
      id: 'se-1',
      exercise: SQUAT,
      order_no: 1,
      sets: [
        exerciseSet({ id: 201, set_no: 1, reps: 8, weight_kg: 55, completed_at: '2026-11-29T02:10:00Z' }),
        exerciseSet({ id: 202, set_no: 2, reps: 8, weight_kg: 60, completed_at: '2026-11-29T02:15:00Z' }),
      ],
    }),
  ],
};

/** Mục tiêu của `se-1` trong store `useActiveWorkout` (spec §5 "Fixture"). */
export const TARGET_SE1: PlanExerciseTarget = {
  target_sets: 4,
  target_reps_min: 6,
  target_reps_max: 8,
  target_duration_seconds: null,
  target_weight_kg: 50,
  rest_seconds: 120,
};

/** Ba rep mà `createPoseSession({ rule: TR })` đếm được trên `SEQ` (AITR-03). */
export const SEQ_REP_EVENTS: RepEvent[] = [
  {
    rep_no: 1,
    start_offset_ms: 1000,
    eccentric_ms: 1000,
    pause_bottom_ms: 1000,
    concentric_ms: 500,
    pause_top_ms: 1000,
    min_joint_angle_deg: 95,
    max_joint_angle_deg: 165,
    is_full_rom: true,
  },
  {
    rep_no: 2,
    start_offset_ms: 4500,
    eccentric_ms: 1000,
    pause_bottom_ms: 500,
    concentric_ms: 500,
    pause_top_ms: 500,
    min_joint_angle_deg: 95,
    max_joint_angle_deg: 165,
    is_full_rom: true,
  },
  {
    rep_no: 3,
    start_offset_ms: 7000,
    eccentric_ms: 500,
    pause_bottom_ms: 0,
    concentric_ms: 1000,
    pause_top_ms: 0,
    min_joint_angle_deg: 125,
    max_joint_angle_deg: 165,
    is_full_rom: false,
  },
];

/** Hiệp 3 server trả sau `createAiSet` (`ExerciseSetDetail`). */
export const SAVED_SET: ExerciseSetDetail = {
  ...exerciseSet({
    id: 101,
    set_no: 3,
    reps: 3,
    weight_kg: 60,
    source: 'ai_realtime',
    completed_at: '2026-11-29T03:00:00Z',
  }),
  rep_events: SEQ_REP_EVENTS,
};

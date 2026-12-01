/** Fixtures khớp seed 02_reference.sql, 05_plan_templates.sql, 91_test_catalog.sql (spec §5). */
import type { Page } from '@/types/api';
import type {
  EquipmentAdmin,
  ExerciseOption,
  GoalType,
  MuscleGroup,
  MuscleGroupAdmin,
  PlanExerciseDetail,
  PlanTemplateDetail,
  PlanTemplateSummary,
} from '../types';

export function page<T>(data: T[], next_cursor: string | null = null): Page<T> {
  return { data, pagination: { next_cursor, has_more: next_cursor !== null } };
}

// --- Thiết bị ---
export const CABLE_CROSSOVER_EQUIPMENT: EquipmentAdmin = {
  id: 9,
  code: 'cable_crossover',
  name: 'Máy kéo cáp đôi',
  name_en: 'Cable Crossover Machine',
  description: 'Hai tháp cáp điều chỉnh độ cao, tập ép ngực, kéo cáp, face pull.',
  category: { id: 3, code: 'cable', name: 'Hệ thống cáp' },
  image_media_id: null,
  synonyms: ['máy cáp', 'tạ cáp'],
  aliases: [
    { id: 14, alias: 'máy cáp', alias_type: 'synonym' },
    { id: 15, alias: 'tạ cáp', alias_type: 'synonym' },
    { id: 13, alias: 'cable_crossover_machine', alias_type: 'ai_label' },
  ],
  created_at: '2026-11-30T09:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
};

export const AB_WHEEL_EQUIPMENT: EquipmentAdmin = {
  id: 27,
  code: 'ab_wheel',
  name: 'Con lăn tập bụng',
  name_en: 'Ab Wheel',
  description: 'Con lăn tập cơ bụng và core.',
  category: { id: 7, code: 'accessory', name: 'Phụ kiện' },
  image_media_id: null,
  synonyms: ['bánh xe tập bụng'],
  aliases: [
    { id: 271, alias: 'bánh xe tập bụng', alias_type: 'synonym' },
    { id: 272, alias: 'ab_wheel', alias_type: 'ai_label' },
  ],
  created_at: '2026-11-30T09:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
};

export const EQUIPMENT_FIXTURES: EquipmentAdmin[] = [
  CABLE_CROSSOVER_EQUIPMENT,
  AB_WHEEL_EQUIPMENT,
];

// --- Nhóm cơ ---
export const LATS_MUSCLE_NODE: MuscleGroup = {
  id: 7, code: 'lats', name: 'Lưng xô', name_en: 'Latissimus Dorsi',
  parent_id: 2, body_region: null, heatmap_region_key: 'lats',
  base_recovery_hours: 60, display_order: 1, description: null, children: [],
};

export const UPPER_BACK_MUSCLE_NODE: MuscleGroup = {
  id: 9, code: 'upper_back', name: 'Lưng giữa', name_en: 'Rhomboids',
  parent_id: 2, body_region: null, heatmap_region_key: null,
  base_recovery_hours: 48, display_order: 2, description: null, children: [],
};

export const BACK_MUSCLE_NODE: MuscleGroup = {
  id: 2, code: 'back', name: 'Lưng', name_en: 'Back',
  parent_id: null, body_region: { id: 1, code: 'upper_body', name: 'Thân trên' },
  heatmap_region_key: null, base_recovery_hours: 48, display_order: 2, description: null,
  children: [LATS_MUSCLE_NODE, UPPER_BACK_MUSCLE_NODE],
};

export const CHEST_MUSCLE_NODE: MuscleGroup = {
  id: 1, code: 'chest', name: 'Ngực', name_en: 'Chest',
  parent_id: null, body_region: { id: 1, code: 'upper_body', name: 'Thân trên' },
  heatmap_region_key: 'chest', base_recovery_hours: 48, display_order: 1,
  description: null, children: [],
};

export const MUSCLE_GROUP_TREE_FIXTURE: MuscleGroup[] = [BACK_MUSCLE_NODE, CHEST_MUSCLE_NODE];

export function toMuscleGroupAdmin(node: MuscleGroup): MuscleGroupAdmin {
  return {
    id: node.id, code: node.code, name: node.name, name_en: node.name_en,
    parent_id: node.parent_id, body_region: node.body_region,
    heatmap_region_key: node.heatmap_region_key,
    base_recovery_hours: node.base_recovery_hours,
    display_order: node.display_order, description: node.description,
    created_at: '2026-11-30T09:00:00Z', updated_at: '2026-11-30T10:00:00Z',
  };
}

export const BACK_MUSCLE_ADMIN: MuscleGroupAdmin = toMuscleGroupAdmin(BACK_MUSCLE_NODE);
export const LATS_MUSCLE_ADMIN: MuscleGroupAdmin = toMuscleGroupAdmin(LATS_MUSCLE_NODE);
export const UPPER_BACK_MUSCLE_ADMIN: MuscleGroupAdmin = toMuscleGroupAdmin(UPPER_BACK_MUSCLE_NODE);
export const CHEST_MUSCLE_ADMIN: MuscleGroupAdmin = toMuscleGroupAdmin(CHEST_MUSCLE_NODE);

// --- Loại mục tiêu & bài tập ---
export const GOAL_TYPES_FIXTURE: GoalType[] = [
  { id: 3, code: 'recomposition', name: 'Tái cấu trúc cơ thể', description: 'Giảm mỡ và tăng cơ song song.' },
  { id: 2, code: 'gain_muscle', name: 'Tăng cơ', description: 'Tăng khối lượng cơ bắp.' },
];

export const DUMBBELL_ROW_OPTION: ExerciseOption = {
  id: 10, slug: 'dumbbell-row', name: 'Chèo tạ đơn một tay', name_en: 'One-Arm Dumbbell Row',
  category: 'strength', difficulty_code: 'beginner', difficulty_name: 'Cơ bản',
  difficulty_rank: 1, thumbnail_media_id: null,
};

export const PLANK_OPTION: ExerciseOption = {
  id: 40, slug: 'plank', name: 'Plank', name_en: 'Plank',
  category: 'strength', difficulty_code: 'beginner', difficulty_name: 'Cơ bản',
  difficulty_rank: 1, thumbnail_media_id: null,
};

export const EXERCISE_OPTIONS_FIXTURE: ExerciseOption[] = [DUMBBELL_ROW_OPTION, PLANK_OPTION];

// --- Giáo án mẫu ---
export const PLAN_ACTIVE_ID = '5eed1000-0000-4000-8000-000000000001';
export const PLAN_DRAFT_ID = '5eed1000-0000-4000-8000-000000000007';

const BEGINNER_DIFFICULTY = { id: 1, code: 'beginner', name: 'Cơ bản', rank: 1 };

const EMPTY_TEMPO = {
  tempo_eccentric_s: null,
  tempo_pause_bottom_s: null,
  tempo_concentric_s: null,
  tempo_pause_top_s: null,
};

const DUMBBELL_ROW_PLAN_EX: PlanExerciseDetail = {
  id: '5eed1200-0000-4000-8000-000000000001',
  order_no: 1,
  exercise: { id: 10, slug: 'dumbbell-row', name: 'Chèo tạ đơn một tay', supports_ai_tracking: true },
  target_sets: 3, target_reps_min: 8, target_reps_max: 10,
  target_duration_seconds: null, target_weight_kg: 15, target_rpe: 8, rest_seconds: 90,
  ...EMPTY_TEMPO, notes: null,
};

const PLANK_PLAN_EX: PlanExerciseDetail = {
  id: '5eed1200-0000-4000-8000-000000000002',
  order_no: 1,
  exercise: { id: 40, slug: 'plank', name: 'Plank', supports_ai_tracking: true },
  target_sets: 3, target_reps_min: null, target_reps_max: null,
  target_duration_seconds: 45, target_weight_kg: null, target_rpe: null, rest_seconds: 60,
  ...EMPTY_TEMPO, notes: null,
};

export const PLAN_ACTIVE_SUMMARY: PlanTemplateSummary = {
  id: PLAN_ACTIVE_ID,
  name: 'Full Body cho người mới',
  description: 'Giáo án toàn thân 2 buổi/tuần dành cho người mới bắt đầu.',
  goal_type_id: 3, difficulty: BEGINNER_DIFFICULTY, duration_weeks: 8, day_count: 2,
  status: 'active', created_at: '2026-11-20T08:00:00Z', updated_at: '2026-11-30T10:00:00Z',
};

export const PLAN_DRAFT_SUMMARY: PlanTemplateSummary = {
  id: PLAN_DRAFT_ID,
  name: '[TEST] Giáo án mẫu nháp',
  description: 'Đang soạn, không hiển thị cho người dùng.',
  goal_type_id: 3, difficulty: BEGINNER_DIFFICULTY, duration_weeks: 4, day_count: 1,
  status: 'draft', created_at: '2026-11-25T08:00:00Z', updated_at: '2026-11-30T10:00:00Z',
};

export const PLAN_ACTIVE_DETAIL: PlanTemplateDetail = {
  id: PLAN_ACTIVE_ID,
  name: 'Full Body cho người mới',
  description: 'Giáo án toàn thân 2 buổi/tuần dành cho người mới bắt đầu.',
  goal_type_id: 3, difficulty: BEGINNER_DIFFICULTY, duration_weeks: 8, status: 'active',
  days: [
    {
      id: '5eed1100-0000-4000-8000-000000000001', day_no: 1,
      name: 'Buổi 1 – Toàn thân A', notes: 'Khởi động 10 phút trước khi tập.',
      exercises: [DUMBBELL_ROW_PLAN_EX],
    },
    {
      id: '5eed1100-0000-4000-8000-000000000002', day_no: 2,
      name: 'Buổi 2 – Toàn thân B', notes: null,
      exercises: [PLANK_PLAN_EX],
    },
  ],
  created_at: '2026-11-20T08:00:00Z', updated_at: '2026-11-30T10:00:00Z',
};

export const PLAN_DRAFT_DETAIL: PlanTemplateDetail = {
  id: PLAN_DRAFT_ID,
  name: '[TEST] Giáo án mẫu nháp',
  description: 'Đang soạn, không hiển thị cho người dùng.',
  goal_type_id: 3, difficulty: BEGINNER_DIFFICULTY, duration_weeks: 4, status: 'draft',
  days: [
    {
      id: '5eed1100-0000-4000-8000-000000000007', day_no: 1, name: 'Ngày 1', notes: null,
      exercises: [{ ...DUMBBELL_ROW_PLAN_EX, id: '5eed1200-0000-4000-8000-000000000007', target_rpe: null }],
    },
  ],
  created_at: '2026-11-25T08:00:00Z', updated_at: '2026-11-30T10:00:00Z',
};

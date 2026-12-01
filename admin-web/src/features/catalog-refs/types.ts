/**
 * Kiểu dữ liệu TypeScript cho feature catalog-refs, giữ nguyên snake_case khớp schema backend:
 * catalog.py, catalog_refs_admin.py, muscle_group_admin.py, plan_template_admin.py,
 * workout_routine.py, workout.py (ExerciseRefSchema), body.py (GoalTypeResponse).
 */
export type { Page, Pagination } from '@/types/api';

export type AliasType = 'synonym' | 'ai_label';

export interface EquipmentAlias {
  id: number;
  alias: string;
  alias_type: AliasType;
}

export interface EquipmentAliasInput {
  alias: string;
  alias_type: AliasType;
}

export interface EquipmentCategory {
  id: number;
  code: string;
  name: string;
}

export interface EquipmentAdmin {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  description: string | null;
  category: EquipmentCategory;
  image_media_id: string | null;
  synonyms: string[];
  aliases: EquipmentAlias[];
  created_at: string;
  updated_at: string;
}

export interface EquipmentCreate {
  code: string;
  name: string;
  name_en?: string | null;
  description?: string | null;
  category_id: number;
  aliases: EquipmentAliasInput[];
}

export interface EquipmentUpdate {
  code?: string;
  name?: string;
  name_en?: string | null;
  description?: string | null;
  category_id?: number;
  aliases?: EquipmentAliasInput[];
}

export interface EquipmentFormValues {
  code: string;
  name: string;
  name_en?: string | null;
  description?: string | null;
  category_id: number;
  synonyms?: string[];
  ai_labels?: string[];
}

export interface EquipmentListParams {
  category_id?: number;
  cursor?: string;
}

export interface BodyRegion {
  id: number;
  code: string;
  name: string;
}

export interface MuscleGroup {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  parent_id: number | null;
  body_region: BodyRegion | null;
  heatmap_region_key: string | null;
  base_recovery_hours: number;
  display_order: number;
  description: string | null;
  children: MuscleGroup[];
}

export interface MuscleGroupAdmin {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  parent_id: number | null;
  body_region: BodyRegion | null;
  heatmap_region_key: string | null;
  base_recovery_hours: number;
  display_order: number;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface MuscleGroupCreate {
  code: string;
  name: string;
  name_en?: string | null;
  parent_id?: number | null;
  body_region_id?: number | null;
  heatmap_region_key?: string | null;
  base_recovery_hours: number;
  display_order: number;
  description?: string | null;
}

export interface MuscleGroupUpdate {
  code?: string;
  name?: string;
  name_en?: string | null;
  parent_id?: number | null;
  body_region_id?: number | null;
  heatmap_region_key?: string | null;
  base_recovery_hours?: number;
  display_order?: number;
  description?: string | null;
}

export type MuscleGroupNodeType = 'root' | 'child';

export interface MuscleGroupFormValues {
  code: string;
  name: string;
  name_en?: string | null;
  node_type: MuscleGroupNodeType;
  body_region_id?: number | null;
  parent_id?: number | null;
  heatmap_region_key?: string | null;
  base_recovery_hours: number;
  display_order: number;
  description?: string | null;
}

export interface ParentOption {
  value: number;
  label: string;
}

export const PLAN_TEMPLATE_STATUSES = ['draft', 'active', 'archived'] as const;
export type PlanTemplateStatus = (typeof PLAN_TEMPLATE_STATUSES)[number];

export interface Difficulty {
  id: number;
  code: string;
  name: string;
  rank: number;
}

export interface PlanTemplateSummary {
  id: string;
  name: string;
  description: string | null;
  goal_type_id: number | null;
  difficulty: Difficulty | null;
  duration_weeks: number | null;
  day_count: number;
  created_at: string;
  status: PlanTemplateStatus;
  updated_at: string;
}

export interface ExerciseRef {
  id: number;
  slug: string;
  name: string;
  supports_ai_tracking: boolean;
}

export interface PlanExerciseDetail {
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
}

export interface PlanDayDetail {
  id: string;
  day_no: number;
  name: string;
  notes: string | null;
  exercises: PlanExerciseDetail[];
}

export interface PlanTemplateDetail {
  id: string;
  name: string;
  description: string | null;
  goal_type_id: number | null;
  difficulty: Difficulty | null;
  duration_weeks: number | null;
  status: PlanTemplateStatus;
  days: PlanDayDetail[];
  created_at: string;
  updated_at: string;
}

export interface PlanExerciseInput {
  exercise_id: number;
  target_sets: number;
  target_reps_min?: number;
  target_reps_max?: number;
  target_duration_seconds?: number;
  target_weight_kg?: number;
  target_rpe?: number;
  rest_seconds?: number;
  tempo_eccentric_s?: number;
  tempo_pause_bottom_s?: number;
  tempo_concentric_s?: number;
  tempo_pause_top_s?: number;
  notes?: string;
}

export interface PlanDayInput {
  name: string;
  notes?: string;
  exercises: PlanExerciseInput[];
}

export interface PlanTemplateCreate {
  name: string;
  description?: string;
  goal_type_id?: number;
  difficulty_level_id?: number;
  duration_weeks?: number;
  status: PlanTemplateStatus;
  days: PlanDayInput[];
}

export interface PlanTemplateUpdate {
  name?: string;
  description?: string | null;
  goal_type_id?: number | null;
  difficulty_level_id?: number | null;
  duration_weeks?: number | null;
  status?: PlanTemplateStatus;
  days?: PlanDayInput[];
}

export interface PlanExerciseFormValue {
  exercise_id?: number | null;
  target_sets?: number | null;
  target_reps_min?: number | null;
  target_reps_max?: number | null;
  target_duration_seconds?: number | null;
  target_weight_kg?: number | null;
  target_rpe?: number | null;
  rest_seconds?: number | null;
  tempo_eccentric_s?: number | null;
  tempo_pause_bottom_s?: number | null;
  tempo_concentric_s?: number | null;
  tempo_pause_top_s?: number | null;
  notes?: string | null;
}

export interface PlanDayFormValue {
  name?: string | null;
  notes?: string | null;
  exercises?: PlanExerciseFormValue[];
}

export interface PlanTemplateFormValues {
  name: string;
  description?: string | null;
  goal_type_id?: number | null;
  difficulty_level_id?: number | null;
  duration_weeks?: number | null;
  status?: PlanTemplateStatus;
  days: PlanDayFormValue[];
}

export interface PlanTemplateListParams {
  status: PlanTemplateStatus;
  cursor?: string;
}

export interface GoalType {
  id: number;
  code: string;
  name: string;
  description: string | null;
}

export interface ExerciseOption {
  id: number;
  slug: string;
  name: string;
  name_en: string | null;
  category: string;
  difficulty_code: string;
  difficulty_name: string;
  difficulty_rank: number;
  thumbnail_media_id: string | null;
}

export type AntdNamePath = Array<string | number>;

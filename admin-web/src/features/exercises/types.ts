/**
 * Kiểu dữ liệu TypeScript cho feature exercises, giữ nguyên snake_case khớp 100% schema backend:
 * exercise_admin.py, exercise_admin_list.py, exercise_media.py, media.py, catalog.py, enums.py.
 */

export const CONTENT_STATUSES = ['draft', 'published', 'archived'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const EXERCISE_CATEGORIES = ['strength', 'cardio', 'stretching', 'plyometric', 'mobility'] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

export const MECHANIC_TYPES = ['compound', 'isolation'] as const;
export type MechanicType = (typeof MECHANIC_TYPES)[number];

export const FORCE_TYPES = ['push', 'pull', 'static'] as const;
export type ForceType = (typeof FORCE_TYPES)[number];

export const MUSCLE_ROLES = ['primary', 'secondary', 'stabilizer'] as const;
export type MuscleRole = (typeof MUSCLE_ROLES)[number];

export const JOINT_TYPES = [
  'neck', 'shoulder', 'elbow', 'wrist', 'spine', 'hip', 'knee', 'ankle',
] as const;
export type JointType = (typeof JOINT_TYPES)[number];

export const MEDIA_ROLES = ['thumbnail', 'gif', 'video', 'image'] as const;
export type MediaRole = (typeof MEDIA_ROLES)[number];

export const EXERCISE_UPLOAD_MEDIA_ROLES = ['thumbnail', 'gif', 'image'] as const;
export type ExerciseUploadMediaRole = (typeof EXERCISE_UPLOAD_MEDIA_ROLES)[number];

export type ExerciseEditorTabKey =
  | 'general' | 'muscles' | 'equipment' | 'instructions' | 'mistakes' | 'alternatives' | 'media';

export interface ExerciseSummaryResponse {
  id: number;
  slug: string;
  name: string;
  name_en: string | null;
  category: ExerciseCategory;
  difficulty_code: string;
  difficulty_name: string;
  difficulty_rank: number;
  thumbnail_media_id: string | null;
}

export interface ExerciseAdminSummaryResponse extends ExerciseSummaryResponse {
  status: ContentStatus;
  published_at: string | null;
  updated_at: string;
}

/** Kiểu thống nhất cho cả 2 nhánh GET /exercises (có status và không có status). */
export interface ExerciseListItem extends ExerciseSummaryResponse {
  status?: ContentStatus;
  published_at?: string | null;
  updated_at?: string;
}

export interface DifficultySchema {
  id: number;
  code: string;
  name: string;
  rank: number;
}

export interface ExerciseMuscleSchema {
  muscle_group_id: number;
  code: string;
  name: string;
  name_en: string | null;
  role: MuscleRole;
  activation_ratio: number;
}

export interface ExerciseEquipmentSchema {
  equipment_id: number;
  code: string;
  name: string;
  name_en: string | null;
  is_optional: boolean;
}

export interface ExerciseInstructionSchema {
  step_no: number;
  content: string;
}

export interface ExerciseMistakeSchema {
  id: number;
  code: string;
  title: string;
  description: string | null;
  correction_cue: string | null;
  at_risk_joint: JointType | null;
  is_ai_detectable: boolean;
  display_order: number;
}

export interface ExerciseMediaSchema {
  media_id: string;
  media_role: MediaRole;
  is_primary: boolean;
  display_order: number;
  caption: string | null;
  mime_type: string;
  width_px: number | null;
  height_px: number | null;
  duration_ms: number | null;
}

export interface ExerciseAlternativeItem {
  exercise_id: number;
  slug: string;
  name: string;
  note: string | null;
}

export interface ExerciseDetailResponse {
  id: number;
  slug: string;
  name: string;
  name_en: string | null;
  description: string | null;
  category: ExerciseCategory;
  mechanic: MechanicType | null;
  force_type: ForceType | null;
  is_unilateral: boolean;
  met_value: number | null;
  supports_ai_tracking: boolean;
  difficulty: DifficultySchema;
  muscles: ExerciseMuscleSchema[];
  equipment: ExerciseEquipmentSchema[];
  instructions: ExerciseInstructionSchema[];
  mistakes: ExerciseMistakeSchema[];
  media: ExerciseMediaSchema[];
}

export interface ExerciseAdminResponse extends ExerciseDetailResponse {
  status: ContentStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  alternatives: ExerciseAlternativeItem[];
}

export interface ExerciseCreate {
  slug: string;
  name: string;
  name_en: string | null;
  description: string | null;
  difficulty_level_id: number;
  category: ExerciseCategory;
  mechanic: MechanicType | null;
  force_type: ForceType | null;
  is_unilateral: boolean;
  met_value: number | null;
  supports_ai_tracking: boolean;
}

export interface ExerciseMuscleInput {
  muscle_group_id: number;
  role: MuscleRole;
  activation_ratio: number;
}

export interface ExerciseEquipmentInput {
  equipment_id: number;
  is_optional: boolean;
}

export interface ExerciseMistakeInput {
  code: string;
  title: string;
  description: string | null;
  correction_cue: string | null;
  at_risk_joint: JointType | null;
  is_ai_detectable: boolean;
  display_order: number;
}

export interface ExerciseAlternativeInput {
  alternative_exercise_id: number;
  note: string | null;
}

export interface ExerciseUpdate extends Partial<ExerciseCreate> {
  muscles?: ExerciseMuscleInput[];
  equipment?: ExerciseEquipmentInput[];
  instructions?: string[];
  mistakes?: ExerciseMistakeInput[];
  alternatives?: ExerciseAlternativeInput[];
}

export interface MediaResponse {
  id: string;
  mime_type: string;
  size_bytes: number | null;
  width_px: number | null;
  height_px: number | null;
  duration_ms: number | null;
  url: string;
  url_expires_at: string | null;
  created_at: string;
}

export interface BodyRegionSchema {
  id: number;
  code: string;
  name: string;
}

export interface MuscleGroupResponse {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  parent_id: number | null;
  body_region: BodyRegionSchema | null;
  heatmap_region_key: string | null;
  base_recovery_hours: number;
  display_order: number;
  description: string | null;
  children: MuscleGroupResponse[];
}

export interface EquipmentCategorySchema {
  id: number;
  code: string;
  name: string;
}

export interface EquipmentResponse {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  description: string | null;
  category: EquipmentCategorySchema;
  image_media_id: string | null;
  synonyms: string[];
}

export interface ExerciseListFilters {
  status: ContentStatus;
  q: string;
  muscle_group_id: number[];
  available_equipment_id: number[];
}

export interface ExerciseListParams {
  status?: ContentStatus;
  q?: string;
  muscle_group_id?: number[];
  available_equipment_id?: number[];
  cursor?: string;
  limit: number;
}

export interface ExerciseMediaUploadInput {
  file: File;
  media_role: ExerciseUploadMediaRole;
  is_primary: boolean;
  caption?: string | null;
}

export interface FlatMuscleGroupOption {
  id: number;
  code: string;
  name: string;
  label: string;
  parent_id: number | null;
  parent_name: string | null;
}

export interface ExerciseFormMistakeValue {
  code: string;
  title: string;
  description?: string | null;
  correction_cue?: string | null;
  at_risk_joint?: JointType | null;
  is_ai_detectable?: boolean;
  display_order?: number;
}

export interface ExerciseFormAlternativeValue {
  alternative_exercise_id: number;
  slug?: string;
  name?: string;
  note?: string | null;
}

export interface ExerciseFormValues {
  slug: string;
  name: string;
  name_en?: string | null;
  description?: string | null;
  difficulty_level_id: number;
  category: ExerciseCategory;
  mechanic?: MechanicType | null;
  force_type?: ForceType | null;
  is_unilateral?: boolean;
  met_value?: number | null;
  supports_ai_tracking?: boolean;
  muscles?: ExerciseMuscleInput[];
  equipment?: ExerciseEquipmentInput[];
  instructions?: string[];
  mistakes?: ExerciseFormMistakeValue[];
  alternatives?: ExerciseFormAlternativeValue[];
}

export type AntdNamePath = string | Array<string | number>;

export interface NestedAntdFieldError {
  name: AntdNamePath;
  errors: string[];
}

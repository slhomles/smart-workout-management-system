/**
 * Kiểu dữ liệu thư viện bài tập (spec fe-exercise-wiki §2.3), khớp `backend/app/schemas/catalog.py`
 * và `media.py`. Giữ snake_case như JSON; ID danh mục là `number`, media id là `string` (UUID),
 * thời điểm là chuỗi ISO UTC (frontend-standards §3). Field `X | None` ở backend là `X | null`.
 */

export type MuscleRole = 'primary' | 'secondary' | 'stabilizer';
export type MediaRole = 'thumbnail' | 'gif' | 'video' | 'image';
export type ExerciseCategory = 'strength' | 'cardio' | 'stretching' | 'plyometric' | 'mobility';
export type MechanicType = 'compound' | 'isolation';
export type ForceType = 'push' | 'pull' | 'static';
export type JointType = 'neck' | 'shoulder' | 'elbow' | 'wrist' | 'spine' | 'hip' | 'knee' | 'ankle';

export type ExerciseSummary = {
  id: number;
  slug: string;
  name: string;
  name_en: string | null;
  category: ExerciseCategory;
  difficulty_code: string;
  difficulty_name: string;
  difficulty_rank: number;
  thumbnail_media_id: string | null;
};

export type Difficulty = {
  id: number;
  code: string;
  name: string;
  rank: number;
};

export type ExerciseMuscle = {
  muscle_group_id: number;
  code: string;
  name: string;
  name_en: string | null;
  role: MuscleRole;
  activation_ratio: number;
};

export type ExerciseEquipment = {
  equipment_id: number;
  code: string;
  name: string;
  name_en: string | null;
  is_optional: boolean;
};

export type ExerciseInstruction = {
  step_no: number;
  content: string;
};

export type ExerciseMistake = {
  id: number;
  code: string;
  title: string;
  description: string | null;
  correction_cue: string | null;
  at_risk_joint: JointType | null;
  is_ai_detectable: boolean;
  display_order: number;
};

export type ExerciseMedia = {
  media_id: string;
  media_role: MediaRole;
  is_primary: boolean;
  display_order: number;
  caption: string | null;
  mime_type: string;
  width_px: number | null;
  height_px: number | null;
  duration_ms: number | null;
};

export type ExerciseDetail = {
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
  difficulty: Difficulty;
  muscles: ExerciseMuscle[];
  equipment: ExerciseEquipment[];
  instructions: ExerciseInstruction[];
  mistakes: ExerciseMistake[];
  media: ExerciseMedia[];
};

export type ExerciseAlternative = {
  id: number;
  slug: string;
  name: string;
  difficulty_rank: number;
  is_curated: boolean;
  muscle_overlap: number;
  score: number;
};

export type BodyRegion = {
  id: number;
  code: string;
  name: string;
};

export type MuscleGroup = {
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
};

export type EquipmentCategory = {
  id: number;
  code: string;
  name: string;
};

export type Equipment = {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  description: string | null;
  category: EquipmentCategory;
  image_media_id: string | null;
  synonyms: string[];
};

export type MediaFile = {
  id: string;
  mime_type: string;
  size_bytes: number | null;
  width_px: number | null;
  height_px: number | null;
  duration_ms: number | null;
  url: string;
  url_expires_at: string | null;
  created_at: string;
};

export type ExerciseSearchParams = {
  limit: number;
  q?: string;
  muscle_group_id?: number[];
  is_primary_only?: boolean;
  available_equipment_id?: number[];
  max_difficulty_rank?: number;
  cursor?: string;
};

export type AlternativesParams = {
  limit: number;
  unavailable_equipment_id?: number[];
  cursor?: string;
};

export type EquipmentParams = {
  category_id?: number;
  limit?: number;
  cursor?: string;
};

/** Trạng thái bộ lọc của tab Khám phá, đổi sang `ExerciseSearchParams` qua `buildSearchParams`. */
export type ExerciseFilters = {
  q: string;
  muscleGroupIds: number[];
  isPrimaryOnly: boolean;
  equipmentIds: number[];
  maxDifficultyRank: number | null;
};

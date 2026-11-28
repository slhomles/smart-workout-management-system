/**
 * Dữ liệu giả và helper dùng chung cho test màn của `fe-exercise-wiki` (spec fe-exercise-wiki §5 "Quy ước chung",
 * "Dữ liệu giả"; seed `02_reference.sql`, `03_exercises.sql`). ID danh mục là giá trị giả cố định.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test (jest.config.js là file core).
 * File test PHẢI tự gọi `jest.mock('@/services/auth')`, `jest.mock('@/services/exercise-wiki')`, mock `expo-router`
 * và `expo-image`. Helper chung (lỗi Axios, render, `page`) dùng lại từ `fe-dashboard-fixtures`.
 */
import { API_BASE_URL } from '@/services/api/client';
import type { Me } from '@/types/auth';
import type {
  Equipment,
  ExerciseAlternative,
  ExerciseDetail,
  ExerciseSummary,
  MediaFile,
  MuscleGroup,
} from '@/types/exercise-wiki';
import type { Page } from '@/types/page';

import { apiError, page } from './fe-dashboard-fixtures';

export {
  apiError,
  cleanupClients,
  deferred,
  flushPromises,
  networkError,
  neverResolves,
  page,
  renderWithClient,
} from './fe-dashboard-fixtures';

// --- /auth/me (persona seed "demo") ---
export const WIKI_ME: Me = {
  id: '5eed0000-0000-4000-8000-000000000003',
  email: 'demo@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-05T08:00:00Z',
  display_name: 'An',
  full_name: 'Nguyễn Văn An',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['user'],
  permissions: [
    'exercise:read',
    'equipment:read',
    'muscle_group:read',
    'plan_template:read',
    'workout:manage_own',
    'body_metric:manage_own',
  ],
};

export const WIKI_SESSION_USER = {
  id: WIKI_ME.id,
  email: WIKI_ME.email,
  display_name: WIKI_ME.display_name,
  roles: WIKI_ME.roles,
};

// --- /muscle-groups (6 nút gốc; "Lưng" có nhóm con "Lưng xô") ---
function muscleGroup(id: number, code: string, name: string, children: MuscleGroup[] = []): MuscleGroup {
  return {
    id,
    code,
    name,
    name_en: null,
    parent_id: null,
    body_region: null,
    heatmap_region_key: code,
    base_recovery_hours: 48,
    display_order: id,
    description: null,
    children,
  };
}

const LATS: MuscleGroup = { ...muscleGroup(16, 'lats', 'Lưng xô'), parent_id: 2 };

export const MUSCLE_GROUPS: Page<MuscleGroup> = page([
  muscleGroup(1, 'chest', 'Ngực'),
  muscleGroup(2, 'back', 'Lưng', [LATS]),
  muscleGroup(3, 'shoulders', 'Vai'),
  muscleGroup(4, 'arms', 'Tay'),
  muscleGroup(5, 'core', 'Bụng'),
  muscleGroup(6, 'legs', 'Chân'),
]);

// --- /equipment ---
function equipment(id: number, code: string, name: string, synonyms: string[] = []): Equipment {
  return {
    id,
    code,
    name,
    name_en: null,
    description: null,
    category: { id: 1, code: 'free_weight', name: 'Tạ tự do' },
    image_media_id: null,
    synonyms,
  };
}

export const EQUIPMENT_LIST: Page<Equipment> = page([
  equipment(1, 'barbell', 'Tạ đòn'),
  equipment(3, 'dumbbell', 'Tạ đơn', ['tạ tay']),
  equipment(10, 'flat_bench', 'Ghế phẳng'),
  equipment(21, 'lat_pulldown_machine', 'Máy kéo xô'),
]);

// --- /media ---
export const T = '9ea73eb9-82e2-421b-866f-91f82ebffcbb';
export const G = '4ff3c43a-baa6-4929-ab9d-2d3b4bfebe5d';
export const LOCAL_T = API_BASE_URL.replace(/\/api\/v1\/?$/, '') + '/api/v1/media/' + T + '/content';
export const G_URL = 'https://s3.test/catalog/exercises/dumbbell-row/demo.gif?X-Amz-Signature=fake';

export const MEDIA_T: MediaFile = {
  id: T,
  mime_type: 'image/jpeg',
  size_bytes: 20480,
  width_px: 400,
  height_px: 300,
  duration_ms: null,
  url: '/api/v1/media/' + T + '/content',
  url_expires_at: null,
  created_at: '2026-11-01T00:00:00Z',
};

export const MEDIA_G: MediaFile = {
  ...MEDIA_T,
  id: G,
  mime_type: 'image/gif',
  width_px: 480,
  height_px: 360,
  duration_ms: 4310,
  url: G_URL,
  url_expires_at: '2026-11-29T09:15:00Z',
};

/** `getMedia` giả theo id; id lạ trả 404 `not_found` như backend. */
export async function mediaById(mediaId: string): Promise<MediaFile> {
  if (mediaId === T) return MEDIA_T;
  if (mediaId === G) return MEDIA_G;
  throw apiError(404, 'not_found');
}

// --- /exercises (trang kết quả 1) ---
type SummaryInput = Pick<ExerciseSummary, 'id' | 'slug' | 'name' | 'difficulty_code' | 'difficulty_name' | 'difficulty_rank'>;

export function exerciseSummary(input: SummaryInput, thumbnailMediaId: string | null = null): ExerciseSummary {
  return { ...input, name_en: null, category: 'strength', thumbnail_media_id: thumbnailMediaId };
}

export const DUMBBELL_ROW_SUMMARY: ExerciseSummary = {
  ...exerciseSummary(
    { id: 10, slug: 'dumbbell-row', name: 'Chèo tạ đơn một tay', difficulty_code: 'beginner', difficulty_name: 'Cơ bản', difficulty_rank: 1 },
    T,
  ),
  name_en: 'One-Arm Dumbbell Row',
};

export const LAT_PULLDOWN_SUMMARY = exerciseSummary({
  id: 12,
  slug: 'lat-pulldown',
  name: 'Kéo xô máy',
  difficulty_code: 'beginner',
  difficulty_name: 'Cơ bản',
  difficulty_rank: 1,
});

export const BARBELL_ROW_SUMMARY = exerciseSummary({
  id: 23,
  slug: 'barbell-row',
  name: 'Chèo tạ đòn',
  difficulty_code: 'intermediate',
  difficulty_name: 'Trung cấp',
  difficulty_rank: 2,
});

export const RESULT_PAGE_1: Page<ExerciseSummary> = page([DUMBBELL_ROW_SUMMARY, LAT_PULLDOWN_SUMMARY, BARBELL_ROW_SUMMARY]);
export const EMPTY_RESULTS: Page<ExerciseSummary> = page([]);

// --- /exercises/{slug} ---
const BEGINNER = { id: 1, code: 'beginner', name: 'Cơ bản', rank: 1 };

function mistake(id: number, code: string, texts: [string, string | null, string | null]) {
  const [title, description, correctionCue] = texts;
  const base = { id, code, title, description, correction_cue: correctionCue };
  return { ...base, at_risk_joint: null, is_ai_detectable: false, display_order: id };
}

export const DUMBBELL_ROW_DETAIL: ExerciseDetail = {
  id: 10,
  slug: 'dumbbell-row',
  name: 'Chèo tạ đơn một tay',
  name_en: 'One-Arm Dumbbell Row',
  description: 'Kéo tạ đơn về hông, tay và gối tựa ghế.',
  category: 'strength',
  mechanic: 'compound',
  force_type: 'pull',
  is_unilateral: true,
  met_value: 4.5,
  supports_ai_tracking: true,
  difficulty: BEGINNER,
  muscles: [
    { muscle_group_id: 16, code: 'lats', name: 'Lưng xô', name_en: null, role: 'primary', activation_ratio: 1.0 },
    { muscle_group_id: 17, code: 'upper_back', name: 'Lưng giữa', name_en: null, role: 'secondary', activation_ratio: 0.6 },
    { muscle_group_id: 18, code: 'rear_delts', name: 'Vai sau', name_en: null, role: 'secondary', activation_ratio: 0.4 },
    { muscle_group_id: 19, code: 'biceps', name: 'Tay trước', name_en: null, role: 'secondary', activation_ratio: 0.4 },
  ],
  equipment: [
    { equipment_id: 3, code: 'dumbbell', name: 'Tạ đơn', name_en: null, is_optional: false },
    { equipment_id: 10, code: 'flat_bench', name: 'Ghế phẳng', name_en: null, is_optional: false },
  ],
  instructions: [
    { step_no: 1, content: 'Tì gối và tay cùng bên lên ghế, lưng song song sàn, tay kia cầm tạ.' },
    { step_no: 2, content: 'Kéo tạ về phía hông, khuỷu tay sát thân, siết bả vai.' },
    { step_no: 3, content: 'Hạ tạ chậm đến khi tay duỗi, giữ lưng không xoay.' },
  ],
  mistakes: [
    mistake(1, 'DB_ROW_TORSO_ROTATION', ['Xoay thân khi kéo', 'Xoay vai/hông để kéo tạ nặng.', 'Giữ vai song song sàn, giảm tạ.']),
    mistake(2, 'DB_ROW_ROUNDED_BACK', ['Cong lưng', 'Lưng cong khi cúi người.', 'Ưỡn ngực, giữ lưng thẳng.']),
  ],
  media: [
    { media_id: T, media_role: 'thumbnail', is_primary: true, display_order: 0, caption: null, mime_type: 'image/jpeg', width_px: 400, height_px: 300, duration_ms: null },
    { media_id: G, media_role: 'gif', is_primary: true, display_order: 1, caption: null, mime_type: 'image/gif', width_px: 480, height_px: 360, duration_ms: 4310 },
  ],
};

export const LAT_PULLDOWN_DETAIL: ExerciseDetail = {
  ...DUMBBELL_ROW_DETAIL,
  id: 12,
  slug: 'lat-pulldown',
  name: 'Kéo xô máy',
  name_en: null,
  description: null,
  is_unilateral: false,
  supports_ai_tracking: false,
  difficulty: BEGINNER,
  muscles: [
    { muscle_group_id: 16, code: 'lats', name: 'Lưng xô', name_en: null, role: 'primary', activation_ratio: 1.0 },
    { muscle_group_id: 19, code: 'biceps', name: 'Tay trước', name_en: null, role: 'secondary', activation_ratio: 0.4 },
  ],
  equipment: [{ equipment_id: 21, code: 'lat_pulldown_machine', name: 'Máy kéo xô', name_en: null, is_optional: false }],
  // Spec §5 không nêu các bước của lat-pulldown; để rỗng thay vì bịa nội dung kỹ thuật.
  instructions: [],
  mistakes: [mistake(3, 'PULLDOWN_LEAN_BACK', ['Ngả người quá nhiều', null, null])],
  media: [],
};

// --- /exercises/{slug}/alternatives (`score` là giá trị giả) ---
export const ALT_BARBELL_ROW: ExerciseAlternative = {
  id: 23,
  slug: 'barbell-row',
  name: 'Chèo tạ đòn',
  difficulty_rank: 2,
  is_curated: true,
  muscle_overlap: 1.0,
  score: 1.55,
};
export const ALT_SEATED_CABLE_ROW: ExerciseAlternative = {
  id: 25,
  slug: 'seated-cable-row',
  name: 'Kéo cáp ngồi',
  difficulty_rank: 1,
  is_curated: true,
  muscle_overlap: 1.0,
  score: 1.5,
};
export const ALT_LAT_PULLDOWN: ExerciseAlternative = {
  id: 12,
  slug: 'lat-pulldown',
  name: 'Kéo xô máy',
  difficulty_rank: 1,
  is_curated: false,
  muscle_overlap: 0.5,
  score: 0.6,
};
export const ALTERNATIVES_DUMBBELL_ROW: Page<ExerciseAlternative> = page([ALT_BARBELL_ROW, ALT_SEATED_CABLE_ROW, ALT_LAT_PULLDOWN]);

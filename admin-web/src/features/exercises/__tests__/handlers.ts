/** Fixtures khớp seed thật (§5 spec) và MSW handler dùng chung cho bộ test feature exercises. */
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { saveSessionTokens } from '@/services/api/session';
import { apiUrl, server } from '@/test';
import type { Page, Pagination } from '@/types/api';
import type { MeResponse } from '@/types/auth';
import type {
  EquipmentResponse,
  ExerciseAdminResponse,
  ExerciseAdminSummaryResponse,
  ExerciseListItem,
  ExerciseMediaSchema,
  ExerciseSummaryResponse,
  MediaResponse,
  MuscleGroupResponse,
} from '../types';

export const EXERCISES_ENDPOINT = '/exercises';
export const EXERCISE_DETAIL_ENDPOINT = '/exercises/:exerciseId';
export const EXERCISE_PUBLISH_ENDPOINT = '/exercises/:exerciseId/publish';
export const EXERCISE_ARCHIVE_ENDPOINT = '/exercises/:exerciseId/archive';
export const EXERCISE_MEDIA_ENDPOINT = '/exercises/:exerciseId/media';
export const EXERCISE_MEDIA_ITEM_ENDPOINT = '/exercises/:exerciseId/media/:mediaId';
export const MUSCLE_GROUPS_ENDPOINT = '/muscle-groups';
export const EQUIPMENT_ENDPOINT = '/equipment';
export const MEDIA_META_ENDPOINT = '/media/:mediaId';
export const MEDIA_CONTENT_ENDPOINT = '/media/:mediaId/content';

export const DUMBBELL_ROW_MEDIA_ID = '4ff3c43a-baa6-4929-ab9d-2d3b4bfebe5d';
export const DUMBBELL_ROW_THUMBNAIL_ID = '9ea73eb9-82e2-421b-866f-91f82ebffcbb';

export const MUSCLE_GROUPS_FIXTURE: MuscleGroupResponse[] = [
  {
    id: 3, code: 'back', name: 'Lưng', name_en: 'Back', parent_id: null,
    body_region: { id: 1, code: 'upper_body', name: 'Thân trên' },
    heatmap_region_key: null, base_recovery_hours: 48, display_order: 2, description: null,
    children: [
      {
        id: 16, code: 'lats', name: 'Lưng xô', name_en: 'Latissimus Dorsi', parent_id: 3,
        body_region: null, heatmap_region_key: 'lats', base_recovery_hours: 60,
        display_order: 1, description: null, children: [],
      },
      {
        id: 14, code: 'upper_back', name: 'Lưng giữa', name_en: 'Rhomboids', parent_id: 3,
        body_region: null, heatmap_region_key: 'upper_back', base_recovery_hours: 48,
        display_order: 2, description: null, children: [],
      },
    ],
  },
  {
    id: 1, code: 'chest', name: 'Ngực', name_en: 'Chest', parent_id: null,
    body_region: { id: 1, code: 'upper_body', name: 'Thân trên' },
    heatmap_region_key: 'chest', base_recovery_hours: 48, display_order: 1,
    description: null, children: [],
  },
];

export const EQUIPMENT_FIXTURE: EquipmentResponse[] = [
  {
    id: 1, code: 'barbell', name: 'Tạ đòn', name_en: 'Barbell',
    description: 'Thanh đòn gắn bánh tạ.',
    category: { id: 1, code: 'free_weight', name: 'Tạ tự do' },
    image_media_id: null, synonyms: ['thanh đòn'],
  },
  {
    id: 3, code: 'dumbbell', name: 'Tạ đơn', name_en: 'Dumbbell',
    description: 'Tạ cầm một tay, cho phép tập từng bên.',
    category: { id: 1, code: 'free_weight', name: 'Tạ tự do' },
    image_media_id: null, synonyms: ['tạ tay'],
  },
];

export const DUMBBELL_ROW_DETAIL: ExerciseAdminResponse = {
  id: 10, slug: 'dumbbell-row', name: 'Chèo tạ đơn một tay', name_en: 'One-Arm Dumbbell Row',
  description: 'Kéo tạ đơn về hông, tay và gối tựa ghế.',
  category: 'strength', mechanic: 'compound', force_type: 'pull',
  is_unilateral: true, met_value: 4.5, supports_ai_tracking: true,
  difficulty: { id: 1, code: 'beginner', name: 'Cơ bản', rank: 1 },
  muscles: [
    { muscle_group_id: 16, code: 'lats', name: 'Lưng xô', name_en: 'Latissimus Dorsi', role: 'primary', activation_ratio: 1 },
    { muscle_group_id: 14, code: 'upper_back', name: 'Lưng giữa', name_en: 'Rhomboids', role: 'secondary', activation_ratio: 0.6 },
  ],
  equipment: [
    { equipment_id: 3, code: 'dumbbell', name: 'Tạ đơn', name_en: 'Dumbbell', is_optional: false },
  ],
  instructions: [
    { step_no: 1, content: 'Tì gối và tay cùng bên lên ghế, lưng song song sàn, tay kia cầm tạ.' },
  ],
  mistakes: [
    {
      id: 30, code: 'DB_ROW_TORSO_ROTATION', title: 'Xoay thân khi kéo',
      description: 'Xoay vai/hông để kéo tạ nặng.',
      correction_cue: 'Giữ vai song song sàn, giảm tạ.',
      at_risk_joint: 'spine', is_ai_detectable: true, display_order: 1,
    },
  ],
  media: [
    {
      media_id: DUMBBELL_ROW_MEDIA_ID, media_role: 'gif', is_primary: true,
      display_order: 1, caption: 'Minh hoạ chèo tạ đơn', mime_type: 'image/gif',
      width_px: 480, height_px: 360, duration_ms: 4310,
    },
  ],
  status: 'published',
  published_at: '2026-11-30T10:00:00Z',
  created_at: '2026-11-30T09:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
  alternatives: [
    { exercise_id: 23, slug: 'barbell-row', name: 'Chèo tạ đòn', note: 'Thay bằng thanh đòn khi không có tạ đơn' },
  ],
};

export const BARBELL_ROW_DETAIL: ExerciseAdminResponse = {
  ...DUMBBELL_ROW_DETAIL,
  id: 23, slug: 'barbell-row', name: 'Chèo tạ đòn', name_en: 'Barbell Row',
  is_unilateral: false,
  difficulty: { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 },
  equipment: [{ equipment_id: 1, code: 'barbell', name: 'Tạ đòn', name_en: 'Barbell', is_optional: false }],
  mistakes: [], media: [], alternatives: [],
};

export const DRAFT_EXERCISE_DETAIL: ExerciseAdminResponse = {
  ...DUMBBELL_ROW_DETAIL,
  id: 72, slug: 'test-draft-exercise', name: '[TEST] Bài tập nháp',
  name_en: null, description: null, is_unilateral: false, met_value: null, supports_ai_tracking: false,
  muscles: [], equipment: [], instructions: [], mistakes: [], media: [], alternatives: [],
  status: 'draft', published_at: null,
};

export const ARCHIVED_EXERCISE_DETAIL: ExerciseAdminResponse = {
  ...DRAFT_EXERCISE_DETAIL,
  id: 73, slug: 'test-archived-exercise', name: '[TEST] Bài tập đã lưu trữ',
  status: 'archived', published_at: '2026-11-29T08:00:00Z',
};

export function toPublicSummary(
  detail: ExerciseAdminResponse,
  thumbnailMediaId: string | null = null,
): ExerciseSummaryResponse {
  return {
    id: detail.id, slug: detail.slug, name: detail.name, name_en: detail.name_en,
    category: detail.category,
    difficulty_code: detail.difficulty.code,
    difficulty_name: detail.difficulty.name,
    difficulty_rank: detail.difficulty.rank,
    thumbnail_media_id: thumbnailMediaId,
  };
}

export function toAdminSummary(
  detail: ExerciseAdminResponse,
  thumbnailMediaId: string | null = null,
): ExerciseAdminSummaryResponse {
  return {
    ...toPublicSummary(detail, thumbnailMediaId),
    status: detail.status,
    published_at: detail.published_at,
    updated_at: detail.updated_at,
  };
}

export const DUMBBELL_ROW_SUMMARY = toAdminSummary(DUMBBELL_ROW_DETAIL, DUMBBELL_ROW_THUMBNAIL_ID);
export const BARBELL_ROW_SUMMARY = toAdminSummary(BARBELL_ROW_DETAIL);
export const DRAFT_EXERCISE_SUMMARY = toAdminSummary(DRAFT_EXERCISE_DETAIL);
export const ARCHIVED_EXERCISE_SUMMARY = toAdminSummary(ARCHIVED_EXERCISE_DETAIL);

export const DUMBBELL_ROW_MEDIA_META: MediaResponse = {
  id: DUMBBELL_ROW_MEDIA_ID, mime_type: 'image/gif', size_bytes: 679190,
  width_px: 480, height_px: 360, duration_ms: 4310,
  url: `/api/v1/media/${DUMBBELL_ROW_MEDIA_ID}/content`,
  url_expires_at: null, created_at: '2026-11-30T10:00:00Z',
};

export function createExerciseFixture(
  overrides: Partial<ExerciseAdminResponse> = {},
): ExerciseAdminResponse {
  return { ...DUMBBELL_ROW_DETAIL, ...overrides };
}

export function createPage<T>(items: T[], pagination: Partial<Pagination> = {}): Page<T> {
  return { data: items, pagination: { next_cursor: null, has_more: false, ...pagination } };
}

function asResolver<T extends object>(
  valueOrResolver: T | HttpResponseResolver | undefined,
  fallback: T,
  init?: ResponseInit,
): HttpResponseResolver {
  if (typeof valueOrResolver === 'function') return valueOrResolver;
  return () => HttpResponse.json(valueOrResolver ?? fallback, init);
}

export const createExercisesListHandler = (
  res?: Page<ExerciseListItem> | HttpResponseResolver,
) => http.get(apiUrl(EXERCISES_ENDPOINT), asResolver(res, createPage<ExerciseListItem>([DUMBBELL_ROW_SUMMARY])));

export const createExerciseDetailHandler = (
  res?: ExerciseAdminResponse | HttpResponseResolver,
) => http.get(apiUrl(EXERCISE_DETAIL_ENDPOINT), asResolver(res, DUMBBELL_ROW_DETAIL));

export const createCreateExerciseHandler = (
  res?: ExerciseAdminResponse | HttpResponseResolver,
) => {
  const fallback = { ...DRAFT_EXERCISE_DETAIL, id: 101 };
  const locationId = typeof res === 'object' && res ? res.id : fallback.id;
  return http.post(
    apiUrl(EXERCISES_ENDPOINT),
    asResolver(res, fallback, { status: 201, headers: { Location: `/api/v1/exercises/${locationId}` } }),
  );
};

export const createUpdateExerciseHandler = (
  res?: ExerciseAdminResponse | HttpResponseResolver,
) => http.patch(apiUrl(EXERCISE_DETAIL_ENDPOINT), asResolver(res, DRAFT_EXERCISE_DETAIL));

export const createDeleteExerciseHandler = (resolver?: HttpResponseResolver) =>
  http.delete(apiUrl(EXERCISE_DETAIL_ENDPOINT), resolver ?? (() => new HttpResponse(null, { status: 204 })));

export const createPublishExerciseHandler = (
  res?: ExerciseAdminResponse | HttpResponseResolver,
) => http.post(apiUrl(EXERCISE_PUBLISH_ENDPOINT), asResolver(res, { ...DRAFT_EXERCISE_DETAIL, status: 'published' }));

export const createArchiveExerciseHandler = (
  res?: ExerciseAdminResponse | HttpResponseResolver,
) => http.post(apiUrl(EXERCISE_ARCHIVE_ENDPOINT), asResolver(res, { ...DUMBBELL_ROW_DETAIL, status: 'archived' }));

export const createUploadExerciseMediaHandler = (
  res?: ExerciseMediaSchema | HttpResponseResolver,
) => {
  const fallback = DUMBBELL_ROW_DETAIL.media[0];
  const mediaId = typeof res === 'object' && res ? res.media_id : fallback.media_id;
  return http.post(
    apiUrl(EXERCISE_MEDIA_ENDPOINT),
    asResolver(res, fallback, { status: 201, headers: { Location: `/api/v1/media/${mediaId}` } }),
  );
};

export const createDeleteExerciseMediaHandler = (resolver?: HttpResponseResolver) =>
  http.delete(apiUrl(EXERCISE_MEDIA_ITEM_ENDPOINT), resolver ?? (() => new HttpResponse(null, { status: 204 })));

export const createMuscleGroupsHandler = (
  res?: MuscleGroupResponse[] | HttpResponseResolver,
) => {
  if (typeof res === 'function') return http.get(apiUrl(MUSCLE_GROUPS_ENDPOINT), res);
  return http.get(apiUrl(MUSCLE_GROUPS_ENDPOINT), () => HttpResponse.json(createPage(res ?? MUSCLE_GROUPS_FIXTURE)));
};

export const createEquipmentHandler = (
  res?: EquipmentResponse[] | HttpResponseResolver,
) => {
  if (typeof res === 'function') return http.get(apiUrl(EQUIPMENT_ENDPOINT), res);
  return http.get(apiUrl(EQUIPMENT_ENDPOINT), () => HttpResponse.json(createPage(res ?? EQUIPMENT_FIXTURE)));
};

export const createMediaMetaHandler = (res?: MediaResponse | HttpResponseResolver) =>
  http.get(apiUrl(MEDIA_META_ENDPOINT), asResolver(res, DUMBBELL_ROW_MEDIA_META));

export const createMediaContentHandler = (resolver?: HttpResponseResolver) =>
  http.get(
    apiUrl(MEDIA_CONTENT_ENDPOINT),
    resolver ?? (() => new HttpResponse(new Uint8Array([71, 73, 70]), { headers: { 'Content-Type': 'image/gif' } })),
  );

export function setupExerciseSession(persona: MeResponse): void {
  saveSessionTokens({
    access_token: `acc-${persona.id}`,
    refresh_token: `ref-${persona.id}`,
    device_id: `dev-${persona.id}`,
  });
  server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(persona)));
}

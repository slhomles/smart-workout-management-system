// Unit test logic thuần cho feature exercises (docs/features/admin-exercises.md §5 ADME-01).
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  buildExercisesSearchParams,
  fetchAllEquipment,
  fetchExercises,
  fetchMediaContentBlob,
  normalizeMediaContentPath,
  uploadExerciseMedia,
} from '@/features/exercises/api';
import {
  CONTENT_STATUS_OPTIONS,
  DIFFICULTY_LEVELS,
  EXERCISE_CATEGORY_LABELS,
  EXERCISE_LIST_LIMIT,
  FORCE_TYPE_LABELS,
  JOINT_TYPE_LABELS,
  MAX_MEDIA_SIZE_BYTES,
  MECHANIC_TYPE_LABELS,
  MEDIA_ROLE_LABELS,
  MUSCLE_ROLE_LABELS,
} from '@/features/exercises/constants';
import {
  createEquipmentHandler,
  createExercisesListHandler,
  createMediaContentHandler,
  createPage,
  createUploadExerciseMediaHandler,
  DUMBBELL_ROW_DETAIL,
  DUMBBELL_ROW_MEDIA_ID,
  DUMBBELL_ROW_SUMMARY,
  EQUIPMENT_FIXTURE,
  setupExerciseSession,
} from '@/features/exercises/__tests__/handlers';
import { EDITOR_ME, server } from '@/test';
import {
  EXERCISE_CATEGORIES,
  FORCE_TYPES,
  JOINT_TYPES,
  MECHANIC_TYPES,
  MEDIA_ROLES,
  MUSCLE_ROLES,
  type MuscleGroupResponse,
} from '@/features/exercises/types';
import {
  buildExerciseCreatePayload,
  buildExerciseListParams,
  buildExerciseListSearchParams,
  buildExerciseUpdatePayload,
  flattenMuscleGroups,
  getCategoryLabel,
  getForceTypeLabel,
  getJointLabel,
  getMechanicLabel,
  getMediaRoleLabel,
  getMuscleRoleLabel,
  getTabForErrorField,
  hasAnySubResourceInput,
  mapValidationErrors,
  normalizeContentStatus,
  parseErrorFieldPath,
  parseExerciseListFilters,
  slugifyExerciseName,
  validateMediaFile,
} from '@/features/exercises/utils';

const SAMPLE_MUSCLE_TREE: MuscleGroupResponse[] = [
  {
    id: 3,
    code: 'back',
    name: 'Lưng',
    name_en: 'Back',
    parent_id: null,
    body_region: { id: 1, code: 'upper_body', name: 'Thân trên' },
    heatmap_region_key: null,
    base_recovery_hours: 48,
    display_order: 2,
    description: null,
    children: [
      {
        id: 16,
        code: 'lats',
        name: 'Lưng xô',
        name_en: 'Latissimus Dorsi',
        parent_id: 3,
        body_region: null,
        heatmap_region_key: 'lats',
        base_recovery_hours: 60,
        display_order: 1,
        description: null,
        children: [],
      },
      {
        id: 14,
        code: 'upper_back',
        name: 'Lưng giữa',
        name_en: 'Rhomboids',
        parent_id: 3,
        body_region: null,
        heatmap_region_key: 'upper_back',
        base_recovery_hours: 48,
        display_order: 2,
        description: null,
        children: [],
      },
    ],
  },
];

describe('ADME-01 buildExerciseListParams', () => {
  it('ADME-01 (a) trả mặc định status=published và limit=20 khi không lọc', () => {
    expect(EXERCISE_LIST_LIMIT).toBe(20);

    const defaults = buildExerciseListParams({});
    expect(defaults).toEqual({ status: 'published', limit: 20 });
    expect(defaults).not.toHaveProperty('q');
    expect(defaults).not.toHaveProperty('muscle_group_id');
    expect(defaults).not.toHaveProperty('available_equipment_id');
    expect(defaults).not.toHaveProperty('cursor');

    const withBlankFilters = buildExerciseListParams({
      status: 'published',
      q: '   ',
      muscle_group_id: [],
      available_equipment_id: [],
      cursor: '  ',
    });
    expect(withBlankFilters).toEqual({ status: 'published', limit: 20 });
  });

  it('ADME-01 (a) bỏ status và giữ đủ bộ lọc + cursor khi published có bộ lọc tìm kiếm', () => {
    const params = buildExerciseListParams({
      status: 'published',
      q: '  lưng xô  ',
      muscle_group_id: [16],
      available_equipment_id: [3],
      cursor: 'c2',
    });

    expect(params).toEqual({
      q: 'lưng xô',
      muscle_group_id: [16],
      available_equipment_id: [3],
      cursor: 'c2',
      limit: 20,
    });
    expect(params).not.toHaveProperty('status');
  });

  it('ADME-01 (a) bỏ bộ lọc tìm kiếm khi status là draft hoặc archived', () => {
    const draftParams = buildExerciseListParams({
      status: 'draft',
      q: 'test',
      muscle_group_id: [16],
      available_equipment_id: [3],
    });
    expect(draftParams).toEqual({ status: 'draft', limit: 20 });
    expect(draftParams).not.toHaveProperty('q');
    expect(draftParams).not.toHaveProperty('muscle_group_id');
    expect(draftParams).not.toHaveProperty('available_equipment_id');

    const archivedParams = buildExerciseListParams({
      status: 'archived',
      q: 'test',
      cursor: 'cur-arc-2',
    });
    expect(archivedParams).toEqual({ status: 'archived', cursor: 'cur-arc-2', limit: 20 });
    expect(archivedParams).not.toHaveProperty('q');
  });

  it('ADME-01 (a) rơi về status=published khi status không hợp lệ và lọc bỏ ID không hợp lệ', () => {
    expect(normalizeContentStatus('khong-hop-le')).toBe('published');
    expect(normalizeContentStatus(null)).toBe('published');
    expect(normalizeContentStatus(undefined)).toBe('published');

    const invalidStatus = buildExerciseListParams({ status: 'khong-hop-le' });
    expect(invalidStatus).toEqual({ status: 'published', limit: 20 });

    const invalidIds = buildExerciseListParams({
      status: 'published',
      muscle_group_id: [16, -1, 0, 16, 1.5],
      available_equipment_id: [3, Number.NaN, 3],
    });
    expect(invalidIds).toEqual({
      muscle_group_id: [16],
      available_equipment_id: [3],
      limit: 20,
    });
  });
});

describe('ADME-01 flattenMuscleGroups', () => {
  it('ADME-01 (b) làm phẳng cây nhóm cơ 2 cấp trả đủ nút cha và nút con với id kiểu number', () => {
    const flattened = flattenMuscleGroups(SAMPLE_MUSCLE_TREE);

    expect(flattened).toHaveLength(3);
    expect(flattened.map((item) => item.id)).toEqual([3, 16, 14]);
    for (const item of flattened) {
      expect(typeof item.id).toBe('number');
    }
    expect(flattened[0]).toMatchObject({
      id: 3,
      code: 'back',
      name: 'Lưng',
      parent_id: null,
      parent_name: null,
    });
    expect(flattened[1]).toMatchObject({
      id: 16,
      code: 'lats',
      name: 'Lưng xô',
      parent_id: 3,
      parent_name: 'Lưng',
    });
    expect(flattened[1].label).toContain('Lưng');
    expect(flattened[1].label).toContain('Lưng xô');
    expect(flattened[2]).toMatchObject({
      id: 14,
      code: 'upper_back',
      name: 'Lưng giữa',
      parent_id: 3,
      parent_name: 'Lưng',
    });
  });

  it('ADME-01 (b) trả mảng rỗng khi cây nhóm cơ rỗng', () => {
    expect(flattenMuscleGroups([])).toEqual([]);
  });
});

describe('ADME-01 validateMediaFile', () => {
  const ONE_MB = 1024 * 1024;

  it('ADME-01 (c) chấp nhận PNG 1 MB cho thumbnail và GIF 2 MB cho gif', () => {
    expect(
      validateMediaFile({ name: 'thumb.png', type: 'image/png', size: ONE_MB }, 'thumbnail'),
    ).toEqual({ valid: true });

    expect(
      validateMediaFile({ name: 'demo.gif', type: 'image/gif', size: 2 * ONE_MB }, 'gif'),
    ).toEqual({ valid: true });

    expect(
      validateMediaFile({ name: 'photo.webp', type: 'image/webp', size: ONE_MB }, 'image'),
    ).toEqual({ valid: true });
  });

  it('ADME-01 (c) từ chối PNG cho vai trò gif, file 11 MB và file .txt kèm thông báo tiếng Việt', () => {
    const pngForGif = validateMediaFile(
      { name: 'frame.png', type: 'image/png', size: ONE_MB },
      'gif',
    );
    expect(pngForGif.valid).toBe(false);
    if (!pngForGif.valid) {
      expect(pngForGif.error).toMatch(/GIF/i);
    }

    const oversized = validateMediaFile(
      { name: 'large.png', type: 'image/png', size: 11 * ONE_MB },
      'thumbnail',
    );
    expect(oversized.valid).toBe(false);
    if (!oversized.valid) {
      expect(oversized.error).toContain('10 MB');
    }
    expect(MAX_MEDIA_SIZE_BYTES).toBe(10 * 1024 * 1024);

    const textFile = validateMediaFile(
      { name: 'notes.txt', type: 'text/plain', size: 512 },
      'thumbnail',
    );
    expect(textFile.valid).toBe(false);
    if (!textFile.valid) {
      expect(textFile.error.length).toBeGreaterThan(0);
    }

    const emptyFile = validateMediaFile(
      { name: 'empty.png', type: 'image/png', size: 0 },
      'thumbnail',
    );
    expect(emptyFile.valid).toBe(false);
  });
});

describe('ADME-01 slugifyExerciseName & nhãn enum tiếng Việt', () => {
  it('ADME-01 (d) sinh slug kebab-case không dấu hợp lệ kể cả đ/Đ và giới hạn 120 ký tự', () => {
    const slugRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;

    const incline = slugifyExerciseName('  Đẩy tạ đơn ghế dốc lên  ');
    expect(incline).toBe('day-ta-don-ghe-doc-len');
    expect(slugRegex.test(incline)).toBe(true);

    const row = slugifyExerciseName('Chèo tạ đơn một tay (1-Arm Row)!');
    expect(row).toBe('cheo-ta-don-mot-tay-1-arm-row');
    expect(slugRegex.test(row)).toBe(true);

    expect(slugifyExerciseName('   ---   ')).toBe('');

    const veryLong = slugifyExerciseName(`${'bai tap '.repeat(30)}cuoi`);
    expect(veryLong.length).toBeLessThanOrEqual(120);
    expect(slugRegex.test(veryLong)).toBe(true);
  });

  it('ADME-01 (d) trả nhãn tiếng Việt đầy đủ cho mọi enum và rơi về giá trị gốc khi gặp chuỗi lạ', () => {
    expect(Object.keys(EXERCISE_CATEGORY_LABELS).sort()).toEqual([...EXERCISE_CATEGORIES].sort());
    expect(Object.keys(MECHANIC_TYPE_LABELS).sort()).toEqual([...MECHANIC_TYPES].sort());
    expect(Object.keys(FORCE_TYPE_LABELS).sort()).toEqual([...FORCE_TYPES].sort());
    expect(Object.keys(MUSCLE_ROLE_LABELS).sort()).toEqual([...MUSCLE_ROLES].sort());
    expect(Object.keys(JOINT_TYPE_LABELS).sort()).toEqual([...JOINT_TYPES].sort());
    expect(Object.keys(MEDIA_ROLE_LABELS).sort()).toEqual([...MEDIA_ROLES].sort());

    expect(getCategoryLabel('strength')).toBe('Sức mạnh');
    expect(getMechanicLabel('compound')).toBe('Đa khớp');
    expect(getForceTypeLabel('push')).toBe('Đẩy');
    expect(getMuscleRoleLabel('primary')).toBe('Chính');
    expect(getJointLabel('spine')).toBe('Cột sống');
    expect(getMediaRoleLabel('gif')).toBe('Ảnh động GIF');

    expect(getCategoryLabel('unknown_cat')).toBe('unknown_cat');
    expect(getMechanicLabel('toString')).toBe('toString');
    expect(getForceTypeLabel('other')).toBe('other');
    expect(getMuscleRoleLabel('other')).toBe('other');
    expect(getJointLabel('other')).toBe('other');
    expect(getMediaRoleLabel('other')).toBe('other');

    expect(DIFFICULTY_LEVELS.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(CONTENT_STATUS_OPTIONS.map((item) => item.value)).toEqual([
      'published',
      'draft',
      'archived',
    ]);
  });
});

describe('URL filter parsing & serialization', () => {
  it('đọc và ghi URLSearchParams đúng chuẩn cho published và tự bỏ bộ lọc tìm kiếm khi draft/archived', () => {
    const publishedParams = new URLSearchParams(
      'q=ch%C3%A8o%20t%E1%BA%A1&muscle_group_id=16&muscle_group_id=bad&available_equipment_id=3',
    );
    expect(parseExerciseListFilters(publishedParams)).toEqual({
      status: 'published',
      q: 'chèo tạ',
      muscle_group_id: [16],
      available_equipment_id: [3],
    });

    const dirtyDraftParams = new URLSearchParams('status=draft&q=test&muscle_group_id=16');
    expect(parseExerciseListFilters(dirtyDraftParams)).toEqual({
      status: 'draft',
      q: '',
      muscle_group_id: [],
      available_equipment_id: [],
    });

    const builtPublished = buildExerciseListSearchParams({
      status: 'published',
      q: '  chèo tạ ',
      muscle_group_id: [16, 3],
      available_equipment_id: [3],
    });
    expect(builtPublished.get('status')).toBeNull();
    expect(builtPublished.get('q')).toBe('chèo tạ');
    expect(builtPublished.getAll('muscle_group_id')).toEqual(['16', '3']);
    expect(builtPublished.getAll('available_equipment_id')).toEqual(['3']);

    const builtDraft = buildExerciseListSearchParams({
      status: 'draft',
      q: 'test',
      muscle_group_id: [16],
      available_equipment_id: [3],
    });
    expect(builtDraft.toString()).toBe('status=draft');
  });
});

describe('validation_error mapping sang Ant Design NamePath & tab', () => {
  it('chuyển đúng field phẳng, field lồng, gom lỗi trùng field và xác định tab lỗi đầu tiên', () => {
    expect(parseErrorFieldPath('slug')).toBe('slug');
    expect(parseErrorFieldPath('mistakes.0.code')).toEqual(['mistakes', 0, 'code']);
    expect(parseErrorFieldPath('muscles.0.activation_ratio')).toEqual([
      'muscles',
      0,
      'activation_ratio',
    ]);
    expect(parseErrorFieldPath('instructions.0')).toEqual(['instructions', 0]);

    expect(getTabForErrorField('slug')).toBe('general');
    expect(getTabForErrorField('muscles.0.activation_ratio')).toBe('muscles');
    expect(getTabForErrorField('equipment.0.equipment_id')).toBe('equipment');
    expect(getTabForErrorField('instructions.0')).toBe('instructions');
    expect(getTabForErrorField('mistakes.0.code')).toBe('mistakes');
    expect(getTabForErrorField('alternatives.0.alternative_exercise_id')).toBe('alternatives');

    const mapped = mapValidationErrors([
      { field: 'mistakes.0.code', message: 'Mã lỗi sai định dạng', code: 'value_error' },
      { field: 'mistakes.0.code', message: 'Không được trùng mã lỗi', code: 'value_error' },
      { field: 'slug', message: 'Slug không đúng định dạng', code: 'value_error' },
      { field: null, message: 'Lỗi chung', code: 'validation_error' },
    ]);

    expect(mapped.firstErrorTab).toBe('mistakes');
    expect(mapped.fieldErrors).toEqual([
      { name: ['mistakes', 0, 'code'], errors: ['Mã lỗi sai định dạng', 'Không được trùng mã lỗi'] },
      { name: 'slug', errors: ['Slug không đúng định dạng'] },
    ]);
    expect(mapped.generalMessages).toEqual(['Lỗi chung']);
  });
});

describe('payload builders cho ExerciseCreate & ExerciseUpdate', () => {
  it('dựng ExerciseCreate trim chuỗi, chuyển chuỗi rỗng optional sang null và không chứa status', () => {
    const payload = buildExerciseCreatePayload({
      slug: '  incline-dumbbell-press  ',
      name: '  Đẩy tạ đơn ghế dốc lên  ',
      name_en: '   ',
      description: '',
      difficulty_level_id: 1,
      category: 'strength',
      mechanic: 'compound',
      force_type: 'push',
      is_unilateral: false,
      met_value: 5,
      supports_ai_tracking: false,
    });

    expect(payload).toEqual({
      slug: 'incline-dumbbell-press',
      name: 'Đẩy tạ đơn ghế dốc lên',
      name_en: null,
      description: null,
      difficulty_level_id: 1,
      category: 'strength',
      mechanic: 'compound',
      force_type: 'push',
      is_unilateral: false,
      met_value: 5,
      supports_ai_tracking: false,
    });
    expect(payload).not.toHaveProperty('status');
  });

  it('dựng ExerciseUpdate đầy đủ và phát hiện đúng dữ liệu tab con', () => {
    expect(
      hasAnySubResourceInput({
        slug: 'a',
        name: 'A',
        difficulty_level_id: 1,
        category: 'strength',
        muscles: [],
        equipment: [],
        instructions: [],
        mistakes: [],
        alternatives: [],
      }),
    ).toBe(false);

    const formValues = {
      slug: 'test-draft-exercise',
      name: '  [TEST] Bài đã sửa  ',
      name_en: '',
      description: '  Mô tả  ',
      difficulty_level_id: 1,
      category: 'strength' as const,
      mechanic: null,
      force_type: null,
      is_unilateral: false,
      met_value: null,
      supports_ai_tracking: false,
      muscles: [{ muscle_group_id: 16, role: 'primary' as const, activation_ratio: 1 }],
      equipment: [{ equipment_id: 3, is_optional: false }],
      instructions: ['  Giữ lưng thẳng  '],
      mistakes: [
        {
          code: ' TEST_ROUND_BACK ',
          title: ' Cong lưng ',
          description: '',
          correction_cue: '  Ưỡn ngực  ',
          at_risk_joint: 'spine' as const,
          is_ai_detectable: true,
          display_order: 1,
        },
      ],
      alternatives: [{ alternative_exercise_id: 10, note: '  Thay thế  ' }],
    };

    expect(hasAnySubResourceInput(formValues)).toBe(true);

    const fullPatch = buildExerciseUpdatePayload(formValues);
    expect(fullPatch).toEqual({
      slug: 'test-draft-exercise',
      name: '[TEST] Bài đã sửa',
      name_en: null,
      description: 'Mô tả',
      difficulty_level_id: 1,
      category: 'strength',
      mechanic: null,
      force_type: null,
      is_unilateral: false,
      met_value: null,
      supports_ai_tracking: false,
      muscles: [{ muscle_group_id: 16, role: 'primary', activation_ratio: 1 }],
      equipment: [{ equipment_id: 3, is_optional: false }],
      instructions: ['Giữ lưng thẳng'],
      mistakes: [
        {
          code: 'TEST_ROUND_BACK',
          title: 'Cong lưng',
          description: null,
          correction_cue: 'Ưỡn ngực',
          at_risk_joint: 'spine',
          is_ai_detectable: true,
          display_order: 1,
        },
      ],
      alternatives: [{ alternative_exercise_id: 10, note: 'Thay thế' }],
    });
    expect(fullPatch).not.toHaveProperty('status');

    const subOnlyPatch = buildExerciseUpdatePayload(formValues, { subResourcesOnly: true });
    expect(subOnlyPatch).not.toHaveProperty('slug');
    expect(subOnlyPatch).not.toHaveProperty('name');
    expect(subOnlyPatch.muscles).toHaveLength(1);
    expect(subOnlyPatch.alternatives).toEqual([{ alternative_exercise_id: 10, note: 'Thay thế' }]);
  });
});

describe('API helpers & MSW integration', () => {
  it('buildExercisesSearchParams lặp param mảng không thêm [] và normalizeMediaContentPath bỏ tiền tố /api/v1', () => {
    const sp = buildExercisesSearchParams({
      q: 'lưng xô',
      muscle_group_id: [16, 3],
      available_equipment_id: [3],
      cursor: 'c2',
      limit: 20,
    });
    expect(sp.toString()).not.toContain('%5B%5D');
    expect(sp.getAll('muscle_group_id')).toEqual(['16', '3']);
    expect(sp.getAll('available_equipment_id')).toEqual(['3']);
    expect(sp.get('status')).toBeNull();

    expect(normalizeMediaContentPath(`/api/v1/media/${DUMBBELL_ROW_MEDIA_ID}/content`)).toBe(
      `/media/${DUMBBELL_ROW_MEDIA_ID}/content`,
    );
    expect(normalizeMediaContentPath(`/media/${DUMBBELL_ROW_MEDIA_ID}/content`)).toBe(
      `/media/${DUMBBELL_ROW_MEDIA_ID}/content`,
    );
  });

  it('fetchExercises gửi đúng query param mảng lặp và fetchAllEquipment tự gom nhiều trang cursor', async () => {
    setupExerciseSession(EDITOR_ME);
    let capturedUrl = '';
    const requestedCursors: Array<string | null> = [];

    server.use(
      createExercisesListHandler(({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json(createPage([DUMBBELL_ROW_SUMMARY]));
      }),
      createEquipmentHandler(({ request }) => {
        const url = new URL(request.url);
        const cursor = url.searchParams.get('cursor');
        requestedCursors.push(cursor);
        if (!cursor) {
          return HttpResponse.json(
            createPage([EQUIPMENT_FIXTURE[0]], { has_more: true, next_cursor: 'eq-2' }),
          );
        }
        return HttpResponse.json(createPage([EQUIPMENT_FIXTURE[1]]));
      }),
      createMediaContentHandler(),
      createUploadExerciseMediaHandler(),
    );

    const listPage = await fetchExercises({
      muscle_group_id: [16, 3],
      available_equipment_id: [3],
      limit: 20,
    });
    expect(listPage.data).toHaveLength(1);
    const parsedUrl = new URL(capturedUrl);
    expect(parsedUrl.searchParams.getAll('muscle_group_id')).toEqual(['16', '3']);
    expect(parsedUrl.searchParams.getAll('available_equipment_id')).toEqual(['3']);
    expect(capturedUrl).not.toContain('[]');

    const allEquipment = await fetchAllEquipment();
    expect(allEquipment.map((item) => item.id)).toEqual([1, 3]);
    expect(requestedCursors).toEqual([null, 'eq-2']);

    const blob = await fetchMediaContentBlob(`/api/v1/media/${DUMBBELL_ROW_MEDIA_ID}/content`);
    expect(blob.size).toBe(3);
    expect(blob.type).toBe('image/gif');

    const uploaded = await uploadExerciseMedia(DUMBBELL_ROW_DETAIL.id, {
      file: new File(['gif'], 'demo.gif', { type: 'image/gif' }),
      media_role: 'gif',
      is_primary: true,
      caption: '  Minh hoạ mới  ',
    });
    expect(uploaded.media_id).toBe(DUMBBELL_ROW_MEDIA_ID);
  });
});


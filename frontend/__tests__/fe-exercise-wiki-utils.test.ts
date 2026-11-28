import {
  ALTERNATIVES_LIMIT,
  buildAlternativesParams,
  buildSearchParams,
  equipmentLine,
  groupMusclesByRole,
  hasPermission,
  LEVEL_OPTIONS,
  overlapLabel,
  PAGE_LIMIT,
  pickHeroMedia,
  resolveMediaUrl,
  SEARCH_DEBOUNCE_MS,
} from '@/screens/exercise-wiki/wiki-utils';
import { API_BASE_URL } from '@/services/api/client';
import type { Me } from '@/types/auth';
import type { ExerciseEquipment, ExerciseFilters, ExerciseMedia, ExerciseMuscle } from '@/types/exercise-wiki';

// Dữ liệu giả theo spec fe-exercise-wiki §5 (seed 02_reference.sql, 03_exercises.sql).
const T = '9ea73eb9-82e2-421b-866f-91f82ebffcbb';
const G = '4ff3c43a-baa6-4929-ab9d-2d3b4bfebe5d';
const BASE = 'http://10.0.0.2:8000/api/v1';

const EMPTY_FILTERS: ExerciseFilters = {
  q: '',
  muscleGroupIds: [],
  isPrimaryOnly: false,
  equipmentIds: [],
  maxDifficultyRank: null,
};

function media(overrides: Partial<ExerciseMedia> & Pick<ExerciseMedia, 'media_id' | 'media_role'>): ExerciseMedia {
  return {
    is_primary: false,
    display_order: 0,
    caption: null,
    mime_type: 'image/jpeg',
    width_px: null,
    height_px: null,
    duration_ms: null,
    ...overrides,
  };
}

const DUMBBELL_ROW_MEDIA: ExerciseMedia[] = [
  media({ media_id: T, media_role: 'thumbnail', is_primary: true, display_order: 0 }),
  media({ media_id: G, media_role: 'gif', is_primary: true, display_order: 1, mime_type: 'image/gif', duration_ms: 4310 }),
];

function muscle(code: string, name: string, role: ExerciseMuscle['role'], ratio: number): ExerciseMuscle {
  return { muscle_group_id: 0, code, name, name_en: null, role, activation_ratio: ratio };
}

const DUMBBELL_ROW_MUSCLES: ExerciseMuscle[] = [
  muscle('lats', 'Lưng xô', 'primary', 1.0),
  muscle('upper_back', 'Lưng giữa', 'secondary', 0.6),
  muscle('rear_delts', 'Vai sau', 'secondary', 0.4),
  muscle('biceps', 'Tay trước', 'secondary', 0.4),
];

function equipment(id: number, code: string, name: string, isOptional: boolean): ExerciseEquipment {
  return { equipment_id: id, code, name, name_en: null, is_optional: isOptional };
}

const ME_DEMO: Me = {
  id: '5eed0000-0000-4000-8000-000000000003',
  email: 'demo@example.test',
  status: 'active',
  email_verified_at: null,
  display_name: 'An',
  full_name: null,
  avatar_media_id: null,
  locale: null,
  timezone: null,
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

describe('hằng số wiki-utils (spec fe-exercise-wiki §2.3)', () => {
  it('FEWIKI-01 debounce 300 ms, trang tìm kiếm 20, trang bài thay thế 10', () => {
    expect(SEARCH_DEBOUNCE_MS).toBe(300);
    expect(PAGE_LIMIT).toBe(20);
    expect(ALTERNATIVES_LIMIT).toBe(10);
  });
});

describe('buildSearchParams', () => {
  it('FEWIKI-01 (a) bộ lọc rỗng chỉ có limit 20', () => {
    expect(buildSearchParams(EMPTY_FILTERS)).toEqual({ limit: 20 });
  });

  it('FEWIKI-01 (b) q được trim', () => {
    expect(buildSearchParams({ ...EMPTY_FILTERS, q: '  Lưng xô  ' })).toEqual({ limit: 20, q: 'Lưng xô' });
  });

  it('FEWIKI-01 (c) q 120 ký tự bị cắt còn đúng 100', () => {
    const params = buildSearchParams({ ...EMPTY_FILTERS, q: 'a'.repeat(120) });
    expect(params.q).toHaveLength(100);
    expect(params.q).toBe('a'.repeat(100));
  });

  it('FEWIKI-01 (d) đủ bộ lọc: mảng sắp tăng dần, không đổi mảng đầu vào', () => {
    const muscleGroupIds = [16, 2];
    const equipmentIds = [10, 3];
    const params = buildSearchParams({
      q: '',
      muscleGroupIds,
      isPrimaryOnly: true,
      equipmentIds,
      maxDifficultyRank: 2,
    });
    expect(params).toStrictEqual({
      limit: 20,
      muscle_group_id: [2, 16],
      is_primary_only: true,
      available_equipment_id: [3, 10],
      max_difficulty_rank: 2,
    });
    expect(muscleGroupIds).toEqual([16, 2]);
    expect(equipmentIds).toEqual([10, 3]);
    expect(params.muscle_group_id).not.toBe(muscleGroupIds);
    expect(params.available_equipment_id).not.toBe(equipmentIds);
  });

  it('FEWIKI-01 (d) sắp theo số, không theo chuỗi', () => {
    const params = buildSearchParams({ ...EMPTY_FILTERS, muscleGroupIds: [100, 9, 21] });
    expect(params.muscle_group_id).toEqual([9, 21, 100]);
  });

  it('FEWIKI-01 (e) isPrimaryOnly không có nhóm cơ thì không có key is_primary_only', () => {
    const params = buildSearchParams({ ...EMPTY_FILTERS, isPrimaryOnly: true });
    expect(params).toStrictEqual({ limit: 20 });
    expect(params).not.toHaveProperty('is_primary_only');
  });

  it('FEWIKI-01 (f) q chỉ có khoảng trắng thì không có key q', () => {
    const params = buildSearchParams({ ...EMPTY_FILTERS, q: '   ' });
    expect(params).toStrictEqual({ limit: 20 });
    expect(params).not.toHaveProperty('q');
  });

  it('FEWIKI-01 có nhóm cơ nhưng isPrimaryOnly false thì không có key is_primary_only', () => {
    const params = buildSearchParams({ ...EMPTY_FILTERS, muscleGroupIds: [2] });
    expect(params).toStrictEqual({ limit: 20, muscle_group_id: [2] });
  });

  it('FEWIKI-01 max_difficulty_rank có khi khác null, kể cả hạng 1', () => {
    expect(buildSearchParams({ ...EMPTY_FILTERS, maxDifficultyRank: 1 })).toStrictEqual({
      limit: 20,
      max_difficulty_rank: 1,
    });
  });
});

describe('buildAlternativesParams', () => {
  it('FEWIKI-01 không có thiết bị bận và cursor thì chỉ có limit 10', () => {
    expect(buildAlternativesParams([])).toStrictEqual({ limit: 10 });
  });

  it('FEWIKI-01 thiết bị bận được sắp tăng dần, không đổi mảng đầu vào', () => {
    const busyIds = [10, 3];
    expect(buildAlternativesParams(busyIds)).toStrictEqual({ limit: 10, unavailable_equipment_id: [3, 10] });
    expect(busyIds).toEqual([10, 3]);
  });

  it('FEWIKI-01 có cursor thì thêm key cursor', () => {
    expect(buildAlternativesParams([], 'c-2')).toStrictEqual({ limit: 10, cursor: 'c-2' });
  });
});

describe('resolveMediaUrl', () => {
  it('FEWIKI-02 URL tuyệt đối (presigned S3) trả nguyên', () => {
    expect(resolveMediaUrl('https://s3.test/a.gif?X=1', BASE)).toBe('https://s3.test/a.gif?X=1');
    expect(resolveMediaUrl('http://s3.test/a.gif', BASE)).toBe('http://s3.test/a.gif');
  });

  it('FEWIKI-02 đường dẫn tương đối ghép với gốc của API, base có hoặc không có / cuối', () => {
    expect(resolveMediaUrl('/api/v1/media/abc/content', BASE)).toBe('http://10.0.0.2:8000/api/v1/media/abc/content');
    expect(resolveMediaUrl('/api/v1/media/abc/content', `${BASE}/`)).toBe(
      'http://10.0.0.2:8000/api/v1/media/abc/content',
    );
  });

  it('FEWIKI-02 chuỗi rỗng hoặc đường dẫn không bắt đầu bằng / trả null', () => {
    expect(resolveMediaUrl('', BASE)).toBeNull();
    expect(resolveMediaUrl('media/abc', BASE)).toBeNull();
  });

  it('FEWIKI-02 mặc định dùng API_BASE_URL của client', () => {
    const localT = `${API_BASE_URL.replace(/\/api\/v1\/?$/, '')}/api/v1/media/${T}/content`;
    expect(resolveMediaUrl(`/api/v1/media/${T}/content`)).toBe(localT);
  });
});

describe('pickHeroMedia', () => {
  const thumbT = media({ media_id: T, media_role: 'thumbnail' });
  const videoV = media({ media_id: 'V', media_role: 'video', mime_type: 'video/mp4' });
  const imageI = media({ media_id: 'I', media_role: 'image' });

  it('FEWIKI-02 media của dumbbell-row chọn GIF G', () => {
    expect(pickHeroMedia(DUMBBELL_ROW_MEDIA)).toBe(DUMBBELL_ROW_MEDIA[1]);
  });

  it('FEWIKI-02 không có GIF thì chọn thumbnail, bỏ qua video', () => {
    expect(pickHeroMedia([thumbT, videoV, imageI])).toBe(thumbT);
  });

  it('FEWIKI-02 nhiều GIF thì ưu tiên GIF is_primary', () => {
    const g2 = media({ media_id: 'G2', media_role: 'gif', is_primary: false });
    const g1 = media({ media_id: 'G1', media_role: 'gif', is_primary: true });
    expect(pickHeroMedia([g2, g1])).toBe(g1);
  });

  it('FEWIKI-02 GIF không primary vẫn hơn thumbnail primary', () => {
    const thumbPrimary = media({ media_id: T, media_role: 'thumbnail', is_primary: true });
    const g2 = media({ media_id: 'G2', media_role: 'gif', is_primary: false });
    expect(pickHeroMedia([thumbPrimary, g2])).toBe(g2);
  });

  it('FEWIKI-02 nhiều thumbnail thì ưu tiên thumbnail is_primary', () => {
    const t2 = media({ media_id: 'T2', media_role: 'thumbnail', is_primary: false });
    const t1 = media({ media_id: 'T1', media_role: 'thumbnail', is_primary: true });
    expect(pickHeroMedia([t2, t1, imageI])).toBe(t1);
  });

  it('FEWIKI-02 chỉ có video và ảnh thì chọn ảnh', () => {
    expect(pickHeroMedia([videoV, imageI])).toBe(imageI);
  });

  it('FEWIKI-02 chỉ có video hoặc rỗng thì null', () => {
    expect(pickHeroMedia([videoV])).toBeNull();
    expect(pickHeroMedia([])).toBeNull();
  });
});

describe('groupMusclesByRole', () => {
  it('FEWIKI-02 nhóm tên theo vai trò, giữ thứ tự gốc', () => {
    expect(groupMusclesByRole(DUMBBELL_ROW_MUSCLES)).toEqual({
      primary: ['Lưng xô'],
      secondary: ['Lưng giữa', 'Vai sau', 'Tay trước'],
      stabilizer: [],
    });
  });

  it('FEWIKI-02 có cơ ổn định và mảng rỗng', () => {
    expect(groupMusclesByRole([muscle('core', 'Bụng', 'stabilizer', 0.3)])).toEqual({
      primary: [],
      secondary: [],
      stabilizer: ['Bụng'],
    });
    expect(groupMusclesByRole([])).toEqual({ primary: [], secondary: [], stabilizer: [] });
  });
});

describe('equipmentLine', () => {
  it('FEWIKI-02 nối tên thiết bị của dumbbell-row', () => {
    const items = [equipment(3, 'dumbbell', 'Tạ đơn', false), equipment(10, 'flat_bench', 'Ghế phẳng', false)];
    expect(equipmentLine(items)).toBe('Tạ đơn, Ghế phẳng');
  });

  it('FEWIKI-02 thiết bị tuỳ chọn có hậu tố', () => {
    const items = [equipment(1, 'barbell', 'Tạ đòn', false), equipment(9, 'squat_rack', 'Khung squat', true)];
    expect(equipmentLine(items)).toBe('Tạ đòn, Khung squat (tuỳ chọn)');
  });

  it('FEWIKI-02 mảng rỗng là "Không cần thiết bị"', () => {
    expect(equipmentLine([])).toBe('Không cần thiết bị');
  });
});

describe('overlapLabel', () => {
  it('FEWIKI-02 làm tròn phần trăm, không có chữ số thập phân', () => {
    expect(overlapLabel(1)).toBe('Trùng nhóm cơ 100%');
    expect(overlapLabel(0.667)).toBe('Trùng nhóm cơ 67%');
    expect(overlapLabel(0)).toBe('Trùng nhóm cơ 0%');
  });
});

describe('LEVEL_OPTIONS', () => {
  it('FEWIKI-02 nhãn và hạng theo seed 02_reference.sql', () => {
    expect(LEVEL_OPTIONS.map((o) => [o.code, o.label, o.rank])).toEqual([
      ['beginner', 'Cơ bản', 1],
      ['intermediate', 'Trung cấp', 2],
      ['advanced', 'Nâng cao', 3],
    ]);
  });
});

describe('hasPermission', () => {
  it('chưa có me thì false', () => {
    expect(hasPermission(undefined, 'exercise:read')).toBe(false);
  });

  it('me có quyền thì true, thiếu quyền thì false', () => {
    expect(hasPermission(ME_DEMO, 'exercise:read')).toBe(true);
    expect(hasPermission(ME_DEMO, 'exercise:manage')).toBe(false);
    expect(hasPermission({ ...ME_DEMO, permissions: [] }, 'exercise:read')).toBe(false);
  });
});

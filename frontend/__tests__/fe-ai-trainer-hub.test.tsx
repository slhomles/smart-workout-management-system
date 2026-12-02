import {
  AI_CATALOG_PAGE_LIMIT,
  filterAiHubItems,
  formatAiMeta,
  formatModeBadge,
  MAX_AI_CATALOG_PAGES,
  normalizeSearchText,
  toAiHubItems,
  type AiHubExerciseItem,
} from '@/screens/ai-trainer/hub-logic';
import type { ExerciseSummary } from '@/types/exercise-wiki';
import { getPoseRules } from '@/utils/pose';

import { exerciseSummary } from '../test-utils/exercise-wiki-fixtures';

const SQUAT_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 1,
    slug: 'barbell-back-squat',
    name: 'Squat với tạ đòn',
    difficulty_code: 'intermediate',
    difficulty_name: 'Trung bình',
    difficulty_rank: 2,
  }),
  name_en: 'Barbell Back Squat',
};

const PUSH_UP_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 2,
    slug: 'push-up',
    name: 'Hít đất',
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  }),
  name_en: 'Push-up',
};

const PLANK_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 3,
    slug: 'plank',
    name: 'Plank',
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  }),
  name_en: 'Plank',
};

const PLANK_DUPLICATE_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 99,
    slug: 'plank',
    name: 'Plank bản trùng',
    difficulty_code: 'advanced',
    difficulty_name: 'Nâng cao',
    difficulty_rank: 3,
  }),
  name_en: 'Plank Duplicate',
};

const TREADMILL_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 4,
    slug: 'treadmill-run',
    name: 'Chạy máy',
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  }),
  category: 'cardio',
  name_en: 'Treadmill Run',
};

function buildSampleItems(): AiHubExerciseItem[] {
  return toAiHubItems([SQUAT_SUMMARY, PUSH_UP_SUMMARY, PLANK_SUMMARY]);
}

function buildFrontItem(base: AiHubExerciseItem): AiHubExerciseItem {
  return {
    ...base,
    exercise: {
      ...base.exercise,
      id: 104,
      slug: 'push-up-front',
      difficulty_code: 'intermediate',
      difficulty_name: 'Trung bình',
      difficulty_rank: 2,
    },
    rule: { ...base.rule, view: 'front' },
    view: 'front',
  };
}

describe('hub-logic (spec fe-ai-trainer-hub §2.2)', () => {
  it('AIHUB-01 toAiHubItems chỉ giữ bài có luật AI, loại trùng theo slug và giữ đúng thứ tự', () => {
    expect(AI_CATALOG_PAGE_LIMIT).toBe(100);
    expect(MAX_AI_CATALOG_PAGES).toBe(10);
    expect(toAiHubItems([])).toEqual([]);

    const items = toAiHubItems([
      SQUAT_SUMMARY,
      TREADMILL_SUMMARY,
      PLANK_SUMMARY,
      PLANK_DUPLICATE_SUMMARY,
    ]);

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.exercise.slug)).toEqual(['barbell-back-squat', 'plank']);

    expect(items[0]).toEqual({
      exercise: SQUAT_SUMMARY,
      rule: getPoseRules('barbell-back-squat'),
      mode: 'reps',
      view: 'side',
    });

    expect(items[1]).toEqual({
      exercise: PLANK_SUMMARY,
      rule: getPoseRules('plank'),
      mode: 'isometric',
      view: 'side',
    });
    expect(items[1]?.exercise.id).toBe(PLANK_SUMMARY.id);
  });

  it('AIHUB-02 filterAiHubItems tìm kiếm không dấu, không phân biệt hoa thường theo name, name_en và slug', () => {
    expect(normalizeSearchText('  Hít ĐẤT ')).toBe('hit dat');
    expect(normalizeSearchText('Đẩy')).toBe('day');
    expect(normalizeSearchText('   ')).toBe('');

    const items = buildSampleItems();
    const slugsOf = (query: string) =>
      filterAiHubItems(items, query, 'all').map((item) => item.exercise.slug);

    expect(slugsOf('hit dat')).toEqual(['push-up']);
    expect(slugsOf('  hit dat  ')).toEqual(['push-up']);
    expect(slugsOf('SQUAT')).toEqual(['barbell-back-squat']);
    expect(slugsOf('plank')).toEqual(['plank']);
    expect(slugsOf('back-squat')).toEqual(['barbell-back-squat']);
    expect(slugsOf('barbell back')).toEqual(['barbell-back-squat']);
    expect(slugsOf('khong-khop')).toEqual([]);
    expect(slugsOf('')).toEqual(['barbell-back-squat', 'push-up', 'plank']);
    expect(slugsOf('   ')).toEqual(['barbell-back-squat', 'push-up', 'plank']);

    const nullNameEnItems = toAiHubItems([{ ...PUSH_UP_SUMMARY, name_en: null }]);
    expect(filterAiHubItems(nullNameEnItems, 'hit dat', 'all')).toHaveLength(1);
    expect(filterAiHubItems(nullNameEnItems, 'push-up', 'all')).toHaveLength(1);
  });

  it('AIHUB-03 filterAiHubItems lọc đúng theo chip reps, isometric, side, front và all', () => {
    const baseItems = buildSampleItems();
    const pushUpItem = baseItems[1];
    expect(pushUpItem).toBeDefined();
    if (!pushUpItem) return;

    const frontItem = buildFrontItem(pushUpItem);
    const items = [...baseItems, frontItem];
    const slugsFor = (query: string, filter: Parameters<typeof filterAiHubItems>[2]) =>
      filterAiHubItems(items, query, filter).map((item) => item.exercise.slug);

    expect(slugsFor('', 'reps')).toEqual(['barbell-back-squat', 'push-up', 'push-up-front']);
    expect(slugsFor('', 'isometric')).toEqual(['plank']);
    expect(slugsFor('', 'side')).toEqual(['barbell-back-squat', 'push-up', 'plank']);
    expect(slugsFor('', 'front')).toEqual(['push-up-front']);
    expect(slugsFor('', 'all')).toEqual([
      'barbell-back-squat',
      'push-up',
      'plank',
      'push-up-front',
    ]);
    expect(slugsFor('hit dat', 'front')).toEqual(['push-up-front']);
    expect(slugsFor('squat', 'isometric')).toEqual([]);
  });

  it('AIHUB-04 formatModeBadge và formatAiMeta định dạng đúng nhãn chế độ và góc quay tiếng Việt', () => {
    expect(formatModeBadge('reps')).toBe('Đếm rep');
    expect(formatModeBadge('isometric')).toBe('Giữ tĩnh');

    const [squatItem, pushUpItem, plankItem] = buildSampleItems();
    expect(squatItem).toBeDefined();
    expect(pushUpItem).toBeDefined();
    expect(plankItem).toBeDefined();
    if (!squatItem || !pushUpItem || !plankItem) return;

    const frontItem = buildFrontItem(pushUpItem);

    expect(formatAiMeta(squatItem)).toBe('Trung bình · Quay ngang');
    expect(formatAiMeta(frontItem)).toBe('Trung bình · Chính diện');
    expect(formatAiMeta(plankItem)).toBe('Cơ bản · Quay ngang');
  });
});

/**
 * Logic thuần cho màn hình chọn bài tập AI Chỉnh tư thế (spec fe-ai-trainer-hub §2.2):
 * lọc danh sách bài có luật tư thế, tìm kiếm không dấu, lọc theo chế độ/góc quay và định dạng nhãn hiển thị.
 */
import type { ExerciseSummary } from '@/types/exercise-wiki';
import { getPoseRules, hasAiRules, type ExerciseMode, type ExerciseRule } from '@/utils/pose';

/** Số bài mỗi trang tối đa của `GET /api/v1/exercises` và trần số trang khi gom danh mục AI. */
export const AI_CATALOG_PAGE_LIMIT = 100;
export const MAX_AI_CATALOG_PAGES = 10;

export type AiHubFilter = 'all' | 'reps' | 'isometric' | 'side' | 'front';

export type AiHubExerciseItem = {
  exercise: ExerciseSummary;
  rule: ExerciseRule;
  mode: ExerciseMode;
  view: 'side' | 'front';
};

const COMBINING_MARKS_RE = /[\u0300-\u036f]/g;

const MODE_BADGE_LABELS: Record<ExerciseMode, string> = {
  reps: 'Đếm rep',
  isometric: 'Giữ tĩnh',
};

const VIEW_LABELS: Record<'side' | 'front', string> = {
  side: 'Quay ngang',
  front: 'Chính diện',
};

/** Chuẩn hoá chuỗi tìm kiếm: chữ thường, bỏ dấu tiếng Việt (kể cả `đ` không tách bởi NFD), cắt khoảng trắng. */
export function normalizeSearchText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(COMBINING_MARKS_RE, '').replace(/đ/g, 'd').trim();
}

/** Chỉ giữ các bài đã có luật tư thế AI, loại trùng theo `slug` (giữ bản đầu tiên) và bảo toàn thứ tự server. */
export function toAiHubItems(exercises: readonly ExerciseSummary[]): AiHubExerciseItem[] {
  const seenSlugs = new Set<string>();
  const items: AiHubExerciseItem[] = [];

  for (const exercise of exercises) {
    if (seenSlugs.has(exercise.slug) || !hasAiRules(exercise.slug)) continue;
    const rule = getPoseRules(exercise.slug);
    if (rule === null) continue;

    seenSlugs.add(exercise.slug);
    items.push({
      exercise,
      rule,
      mode: rule.mode ?? 'reps',
      view: rule.view,
    });
  }

  return items;
}

function matchesFilter(item: AiHubExerciseItem, filter: AiHubFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'reps' || filter === 'isometric') return item.mode === filter;
  return item.view === filter;
}

function matchesQuery(item: AiHubExerciseItem, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) return true;
  const { name, name_en, slug } = item.exercise;
  return (
    normalizeSearchText(name).includes(normalizedQuery) ||
    normalizeSearchText(name_en ?? '').includes(normalizedQuery) ||
    normalizeSearchText(slug).includes(normalizedQuery)
  );
}

/** Lọc danh sách bài hỗ trợ AI theo chip chế độ/góc quay và từ khoá tìm kiếm không dấu. */
export function filterAiHubItems(
  items: readonly AiHubExerciseItem[],
  query: string,
  filter: AiHubFilter,
): AiHubExerciseItem[] {
  const normalizedQuery = normalizeSearchText(query);
  return items.filter((item) => matchesFilter(item, filter) && matchesQuery(item, normalizedQuery));
}

export function formatModeBadge(mode: ExerciseMode): string {
  return MODE_BADGE_LABELS[mode];
}

export function formatViewLabel(view: 'side' | 'front'): string {
  return VIEW_LABELS[view];
}

export function formatAiMeta(item: AiHubExerciseItem): string {
  return `${item.exercise.difficulty_name} · ${formatViewLabel(item.view)}`;
}

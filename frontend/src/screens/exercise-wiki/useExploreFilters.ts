/**
 * Trạng thái bộ lọc của tab Khám phá (spec fe-exercise-wiki §2.2 ý 2–6, §2.3 `ExerciseFilters`).
 * Từ khoá được debounce rồi mới vào `buildSearchParams`, nên gõ nhanh không gọi API mỗi phím (spec §6 ý 11).
 */
import { useMemo, useState } from 'react';

import { useDebouncedValue } from '@/hooks/exercise-wiki/useDebouncedValue';
import type { ExerciseFilters, ExerciseSearchParams } from '@/types/exercise-wiki';

import { buildSearchParams, SEARCH_DEBOUNCE_MS } from './wiki-utils';

const EMPTY_FILTERS: ExerciseFilters = {
  q: '',
  muscleGroupIds: [],
  isPrimaryOnly: false,
  equipmentIds: [],
  maxDifficultyRank: null,
};

/** Bấm lần nữa để bỏ chọn; giữ thứ tự chọn, `buildSearchParams` tự sắp khi dựng tham số. */
function toggleId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id];
}

/** "Xoá bộ lọc" chỉ hiện khi có từ khoá hoặc bộ lọc nào đang bật (spec §2.2 ý 6). */
function hasAnyFilter(filters: ExerciseFilters): boolean {
  return (
    filters.q.trim() !== '' ||
    filters.muscleGroupIds.length > 0 ||
    filters.equipmentIds.length > 0 ||
    filters.maxDifficultyRank !== null
  );
}

export type ExploreFiltersState = {
  filters: ExerciseFilters;
  params: ExerciseSearchParams;
  hasActiveFilters: boolean;
  setQuery: (q: string) => void;
  toggleMuscleGroup: (id: number) => void;
  togglePrimaryOnly: () => void;
  toggleEquipment: (id: number) => void;
  toggleMaxDifficulty: (rank: number) => void;
  reset: () => void;
};

export function useExploreFilters(): ExploreFiltersState {
  const [filters, setFilters] = useState<ExerciseFilters>(EMPTY_FILTERS);
  const debouncedQuery = useDebouncedValue(filters.q, SEARCH_DEBOUNCE_MS);
  const params = useMemo(() => buildSearchParams({ ...filters, q: debouncedQuery }), [filters, debouncedQuery]);
  return {
    filters,
    params,
    hasActiveFilters: hasAnyFilter(filters),
    setQuery: (q) => setFilters((f) => ({ ...f, q })),
    toggleMuscleGroup: (id) => setFilters((f) => ({ ...f, muscleGroupIds: toggleId(f.muscleGroupIds, id) })),
    togglePrimaryOnly: () => setFilters((f) => ({ ...f, isPrimaryOnly: !f.isPrimaryOnly })),
    toggleEquipment: (id) => setFilters((f) => ({ ...f, equipmentIds: toggleId(f.equipmentIds, id) })),
    // Chọn tối đa một cấp độ; bấm lại cấp đang chọn thì bỏ chọn (spec §2.2 ý 5).
    toggleMaxDifficulty: (rank) =>
      setFilters((f) => ({ ...f, maxDifficultyRank: f.maxDifficultyRank === rank ? null : rank })),
    reset: () => setFilters(EMPTY_FILTERS),
  };
}

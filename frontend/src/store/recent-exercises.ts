/**
 * Store Zustand giữ tối đa 5 bài tập xem gần nhất (spec `fe-explore-pro-list` §2.1, §2.2).
 * Chỉ lưu trên RAM để mặc định rỗng khi mở app và reset tức thì qua `clearRecent()`.
 */
import { create } from 'zustand';

import type { ExerciseSummary } from '@/types/exercise-wiki';

export const MAX_RECENT_EXERCISES = 5;

type RecentExercisesState = {
  items: ExerciseSummary[];
  addRecent: (exercise: ExerciseSummary) => void;
  clearRecent: () => void;
};

export const useRecentExercises = create<RecentExercisesState>((set) => ({
  items: [],
  addRecent: (exercise) =>
    set((state) => ({
      items: [exercise, ...state.items.filter((item) => item.slug !== exercise.slug)].slice(0, MAX_RECENT_EXERCISES),
    })),
  clearRecent: () => set({ items: [] }),
}));

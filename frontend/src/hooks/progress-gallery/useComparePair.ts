/**
 * Cặp ảnh đang so sánh, chuyển giữa Lưới ảnh/Cặp đã lưu và màn So sánh (spec fe-progress-gallery §2.3, §6 ý 7).
 * Dùng store thay route params vì backend chưa có `GET /progress-photos/{id}` hay `GET /photo-comparisons/{id}`.
 */
import { create } from 'zustand';

import type { ProgressPhoto } from '@/types/progress-gallery';

export type ComparePair = {
  before: ProgressPhoto | null;
  after: ProgressPhoto | null;
  /** `null` khi cặp chưa được lưu bằng `POST /photo-comparisons`. */
  comparisonId: string | null;
  title: string | null;
};

type ComparePairStore = ComparePair & {
  setPair: (pair: ComparePair) => void;
  clear: () => void;
};

const EMPTY_PAIR: ComparePair = { before: null, after: null, comparisonId: null, title: null };

export const useComparePair = create<ComparePairStore>((set) => ({
  ...EMPTY_PAIR,
  setPair: (pair) => set(pair),
  clear: () => set(EMPTY_PAIR),
}));

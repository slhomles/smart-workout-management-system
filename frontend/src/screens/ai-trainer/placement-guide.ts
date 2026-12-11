/**
 * Dòng hướng dẫn đặt điện thoại ở màn intro theo góc quay (`view`) và chế độ bài tập (`mode`)
 * (spec fe-ai-trainer-ux-v3 §2.7, §5 AIUX-13). Hàm thuần để component chỉ việc hiển thị.
 */
import type { ExerciseMode, ExerciseRule } from '@/types/pose';

/** Dòng đầu bắt buộc của góc nhìn ngang (giữ nguyên cho test AITR-10 (d)). */
export const SIDE_PLACEMENT_GUIDE = 'Đặt điện thoại ngang người, lùi lại để thấy toàn thân';

const SIDE_LINES: readonly string[] = [
  SIDE_PLACEMENT_GUIDE,
  'Xoay ngang người so với camera, không để vật cản che khớp',
];

const FRONT_LINES: readonly string[] = [
  'Đặt điện thoại trước mặt, ngang hông, lùi lại để thấy toàn thân',
  'Đứng thẳng giữa khung hình',
];

const MODE_LINE: Record<ExerciseMode, string> = {
  reps: 'Tập đủ biên độ, AI đếm từng rep',
  isometric: 'Giữ yên tư thế, đồng hồ chỉ chạy khi thấy toàn thân',
};

/** Trả danh sách ≤ 4 dòng hướng dẫn đặt máy theo `view` và `mode` (mặc định `'reps'`). */
export function placementGuide(view: ExerciseRule['view'], mode: ExerciseMode = 'reps'): string[] {
  const viewLines = view === 'front' ? FRONT_LINES : SIDE_LINES;
  return [...viewLines, MODE_LINE[mode]];
}

/**
 * Bước căn chỉnh trước khi đếm rep (spec fe-ai-trainer §2.3, §6 ý 8): đủ điều kiện liên tục 3 giây thì bắt đầu.
 * Thời gian lấy theo `t_ms` của khung hình, không dùng `Date.now()`, để test tất định (spec §6 ý 5).
 */
import { measureJoint, type ExerciseRule, type Landmark } from '@/utils/pose';

import { ALIGN_COUNTDOWN_SECONDS } from './constants';
import type { FramingIssue } from './framing';

const MS_PER_SECOND = 1000;
const COUNTDOWN_MS = ALIGN_COUNTDOWN_SECONDS * MS_PER_SECOND;

// Thêm `framing_issue` tuỳ chọn để báo lỗi khung hình mà vẫn giữ tương thích test cũ (spec fe-camera-framing §2.1).
export type AlignmentState = {
  ready_since_ms: number | null;
  seconds_left: number | null;
  is_done: boolean;
  framing_issue?: FramingIssue | null;
};

/** Trạng thái đếm ngược sau một khung; mất điều kiện thì đếm lại từ đầu. */
export function nextAlignment(
  prev: { ready_since_ms: number | null },
  isReady: boolean,
  t_ms: number,
): AlignmentState {
  if (!isReady) return { ready_since_ms: null, seconds_left: null, is_done: false };
  const readySince = prev.ready_since_ms ?? t_ms;
  const elapsed = t_ms - readySince;
  if (elapsed >= COUNTDOWN_MS) return { ready_since_ms: readySince, seconds_left: 0, is_done: true };
  return {
    ready_since_ms: readySince,
    seconds_left: Math.ceil((COUNTDOWN_MS - elapsed) / MS_PER_SECOND),
    is_done: false,
  };
}

/** Đủ điều kiện khi đo được khớp của rep và khớp của mọi luật kiểm tra. */
export function isBodyInFrame(rule: ExerciseRule, pxLandmarks: readonly Landmark[], minVisibility: number): boolean {
  if (!rule.rep || measureJoint(pxLandmarks, rule.rep.joint, minVisibility) === null) return false;
  return rule.checks.every(
    (check) => check.joint === undefined || measureJoint(pxLandmarks, check.joint, minVisibility) !== null,
  );
}

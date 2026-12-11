/**
 * Bước căn chỉnh trước khi đếm rep (spec fe-ai-trainer §2.3, §6 ý 8): đủ điều kiện liên tục 3 giây thì bắt đầu.
 * Thời gian lấy theo `t_ms` của khung hình, không dùng `Date.now()`, để test tất định (spec §6 ý 5).
 */
import {
  measureJoint,
  measureKneeValgus,
  measureSegmentTilt,
  measureXAlignment,
  type CheckType,
  type ExerciseRule,
  type FormCheck,
  type Landmark,
} from '@/utils/pose';

import { ALIGN_COUNTDOWN_SECONDS, ALIGN_GRACE_MS } from './constants';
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

/**
 * Đếm ngược căn khung có dung sai (spec fe-ai-trainer-ux-v3 §2.4): khung chưa sẵn sàng cách khung sẵn sàng gần nhất
 * dưới `ALIGN_GRACE_MS` thì chạy tiếp và không kết thúc căn chỉnh; từ ngưỡng trở lên mới đặt lại.
 */
export function nextAlignmentWithGrace(
  prev: { ready_since_ms: number | null },
  isReady: boolean,
  t_ms: number,
  lastReadyMs: number | null,
): AlignmentState {
  if (isReady) return nextAlignment(prev, true, t_ms);
  const readySince = prev.ready_since_ms;
  if (readySince === null || lastReadyMs === null || t_ms - lastReadyMs >= ALIGN_GRACE_MS) {
    return nextAlignment(prev, false, t_ms);
  }
  const remainingSeconds = Math.ceil((COUNTDOWN_MS - (t_ms - readySince)) / MS_PER_SECOND);
  return { ready_since_ms: readySince, seconds_left: Math.max(1, remainingSeconds), is_done: false };
}

function hasPrimaryJoint(rule: ExerciseRule, pxLandmarks: readonly Landmark[], minVisibility: number): boolean {
  const primaryJoint = (rule.mode ?? 'reps') === 'isometric' ? rule.hold_joint : rule.rep?.joint;
  return primaryJoint != null && measureJoint(pxLandmarks, primaryJoint, minVisibility) !== null;
}

function isSegmentTiltMeasurable(check: FormCheck, pxLandmarks: readonly Landmark[], minVisibility: number): boolean {
  if (check.segment === undefined || check.axis === undefined) return false;
  return measureSegmentTilt(pxLandmarks, check.segment, check.axis, minVisibility) !== null;
}

function isXAlignmentMeasurable(check: FormCheck, pxLandmarks: readonly Landmark[], minVisibility: number): boolean {
  if (check.points === undefined) return false;
  return measureXAlignment(pxLandmarks, check.points, minVisibility) !== null;
}

function isCheckMeasurable(check: FormCheck, pxLandmarks: readonly Landmark[], minVisibility: number): boolean {
  const checkType: CheckType = check.type ?? 'joint_angle';
  if (checkType === 'joint_angle') {
    return check.joint === undefined || measureJoint(pxLandmarks, check.joint, minVisibility) !== null;
  }
  if (checkType === 'segment_tilt') return isSegmentTiltMeasurable(check, pxLandmarks, minVisibility);
  if (checkType === 'x_alignment') return isXAlignmentMeasurable(check, pxLandmarks, minVisibility);
  return measureKneeValgus(pxLandmarks, minVisibility) !== null;
}

/** Đủ điều kiện khi đo được khớp chính (`rep` hoặc `hold_joint`) và mọi luật kiểm tra v1/v2. */
export function isBodyInFrame(rule: ExerciseRule, pxLandmarks: readonly Landmark[], minVisibility: number): boolean {
  if (!hasPrimaryJoint(rule, pxLandmarks, minVisibility)) return false;
  return rule.checks.every((check) => isCheckMeasurable(check, pxLandmarks, minVisibility));
}

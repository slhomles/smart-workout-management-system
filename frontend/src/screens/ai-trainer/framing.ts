/**
 * Đánh giá khung hình người tập ở giai đoạn căn chỉnh `aligning` (spec fe-camera-framing §2.2).
 * Kiểm tra theo thứ tự ưu tiên: không thấy người → mờ/thiếu khớp → cắt khớp sát biên khung hình.
 */
import {
  LANDMARK_INDEX,
  pickSide,
  type ExerciseRule,
  type JointTriple,
  type Landmark,
} from '@/utils/pose';

import { isBodyInFrame } from './alignment';

export type FramingIssue = 'no_person' | 'low_visibility' | 'body_clipped' | 'wrong_angle';
export type FramingEvaluation = { is_ready: boolean; issue: FramingIssue | null };
export type FrameSize = { width: number; height: number };

// Biên an toàn 3% mỗi cạnh khung hình (spec fe-camera-framing §2.2 ý 3).
export const EDGE_MARGIN_RATIO = 0.03;
const MAX_SAFE_RATIO = 1 - EDGE_MARGIN_RATIO;

function usedJoints(rule: ExerciseRule): JointTriple[] {
  return [rule.rep.joint, ...rule.checks.map((check) => check.joint)];
}

function isNearEdge(point: Landmark, size: FrameSize): boolean {
  const minX = size.width * EDGE_MARGIN_RATIO;
  const maxX = size.width * MAX_SAFE_RATIO;
  const minY = size.height * EDGE_MARGIN_RATIO;
  const maxY = size.height * MAX_SAFE_RATIO;
  return point.x < minX || point.x > maxX || point.y < minY || point.y > maxY;
}

function isJointClipped(
  pxLandmarks: readonly Landmark[],
  joint: JointTriple,
  size: FrameSize,
  minVisibility: number,
): boolean {
  const side = pickSide(pxLandmarks, joint, minVisibility);
  if (side === null) return false;
  return joint.some((name) => {
    const point = pxLandmarks[LANDMARK_INDEX[name][side]];
    return point !== undefined && isNearEdge(point, size);
  });
}

function isBodyClipped(
  rule: ExerciseRule,
  pxLandmarks: readonly Landmark[],
  size: FrameSize,
  minVisibility: number,
): boolean {
  return usedJoints(rule).some((joint) => isJointClipped(pxLandmarks, joint, size, minVisibility));
}

/** Đánh giá một khung hình pixel theo thứ tự ưu tiên của spec fe-camera-framing §2.2. */
export function evaluateFraming(
  rule: ExerciseRule,
  pxLandmarks: readonly Landmark[],
  size: FrameSize,
  minVisibility: number,
): FramingEvaluation {
  if (pxLandmarks.length === 0) return { is_ready: false, issue: 'no_person' };
  if (!isBodyInFrame(rule, pxLandmarks, minVisibility)) {
    return { is_ready: false, issue: 'low_visibility' };
  }
  if (isBodyClipped(rule, pxLandmarks, size, minVisibility)) {
    return { is_ready: false, issue: 'body_clipped' };
  }
  return { is_ready: true, issue: null };
}

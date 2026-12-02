/**
 * Đánh giá khung hình người tập ở giai đoạn căn chỉnh `aligning` (spec fe-camera-framing §2.2).
 * Kiểm tra theo thứ tự ưu tiên: không thấy người → mờ/thiếu khớp → cắt khớp sát biên khung hình → sai góc quay.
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

// Ngưỡng tỉ lệ độ rộng vai / chiều cao thân để phát hiện sai góc quay (spec fe-camera-framing §2.2 ý 4).
export const SIDE_VIEW_MAX_RATIO = 0.55;
export const FRONT_VIEW_MIN_RATIO = 0.25;

// Chuỗi hướng dẫn ở giai đoạn aligning (spec fe-camera-framing §2.3).
export const FRAMING_GUIDANCE = {
  not_ready: 'Lùi lại để toàn thân lọt vào khung hình',
  body_clipped: 'Lùi lại một bước để không bị cắt người ở mép khung hình',
  wrong_angle_side: 'Hãy quay ngang người so với camera',
  wrong_angle_front: 'Hãy quay thẳng mặt về phía camera',
  ready: 'Đã thấy toàn thân',
} as const;

/** Chọn câu hướng dẫn tiếng Việt khi chưa sẵn sàng ở giai đoạn aligning (spec fe-camera-framing §2.3). */
export function framingHint(issue: FramingIssue | null | undefined, view: ExerciseRule['view']): string {
  if (issue === 'body_clipped') return FRAMING_GUIDANCE.body_clipped;
  if (issue === 'wrong_angle') {
    return view === 'side' ? FRAMING_GUIDANCE.wrong_angle_side : FRAMING_GUIDANCE.wrong_angle_front;
  }
  return FRAMING_GUIDANCE.not_ready;
}

// Thiếu `visibility` coi là thấy rõ (cùng quy ước `DEFAULT_VISIBILITY = 1` trong `utils/pose/landmarks.ts`).
const DEFAULT_VISIBILITY = 1;

type ShoulderPair = { left: Landmark; right: Landmark };

function usedJoints(rule: ExerciseRule): JointTriple[] {
  const joints: JointTriple[] = [];
  if (rule.rep !== null && rule.rep !== undefined) joints.push(rule.rep.joint);
  for (const check of rule.checks) {
    if (check.joint !== undefined) joints.push(check.joint);
  }
  return joints;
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

function isUsableLandmark(landmark: Landmark | undefined): landmark is Landmark {
  if (landmark === undefined) return false;
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) return false;
  return landmark.visibility === undefined || Number.isFinite(landmark.visibility);
}

function visibleLandmark(
  pxLandmarks: readonly Landmark[],
  index: number,
  minVisibility: number,
): Landmark | null {
  const landmark = pxLandmarks[index];
  if (!isUsableLandmark(landmark)) return null;
  return (landmark.visibility ?? DEFAULT_VISIBILITY) >= minVisibility ? landmark : null;
}

function torsoHeightOf(
  shoulders: ShoulderPair,
  pxLandmarks: readonly Landmark[],
  minVisibility: number,
): number | null {
  const heights: number[] = [];
  const leftHip = visibleLandmark(pxLandmarks, LANDMARK_INDEX.hip.left, minVisibility);
  if (leftHip !== null) heights.push(Math.abs(shoulders.left.y - leftHip.y));
  const rightHip = visibleLandmark(pxLandmarks, LANDMARK_INDEX.hip.right, minVisibility);
  if (rightHip !== null) heights.push(Math.abs(shoulders.right.y - rightHip.y));
  if (heights.length === 0) return null;
  return heights.reduce((sum, height) => sum + height, 0) / heights.length;
}

function isRatioWrongForView(view: ExerciseRule['view'], ratio: number): boolean {
  return view === 'side' ? ratio > SIDE_VIEW_MAX_RATIO : ratio < FRONT_VIEW_MIN_RATIO;
}

function isWrongAngle(
  rule: ExerciseRule,
  pxLandmarks: readonly Landmark[],
  minVisibility: number,
): boolean {
  const left = visibleLandmark(pxLandmarks, LANDMARK_INDEX.shoulder.left, minVisibility);
  const right = visibleLandmark(pxLandmarks, LANDMARK_INDEX.shoulder.right, minVisibility);
  if (left === null || right === null) return false;
  const torsoHeight = torsoHeightOf({ left, right }, pxLandmarks, minVisibility);
  if (torsoHeight === null || torsoHeight <= 0) return false;
  const shoulderSpan = Math.abs(left.x - right.x);
  return isRatioWrongForView(rule.view, shoulderSpan / torsoHeight);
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
  if (isWrongAngle(rule, pxLandmarks, minVisibility)) {
    return { is_ready: false, issue: 'wrong_angle' };
  }
  return { is_ready: true, issue: null };
}

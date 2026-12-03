/**
 * Đánh giá khung hình người tập ở giai đoạn căn chỉnh `aligning` (spec fe-camera-framing §2.2).
 * Kiểm tra theo thứ tự ưu tiên: không thấy người → mờ/thiếu khớp → cắt khớp sát biên khung hình → sai góc quay.
 */
import {
  LANDMARK_INDEX,
  type CheckType,
  type ExerciseRule,
  type FormCheck,
  type JointName,
  type Landmark,
  type Side,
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

// Dòng phụ dưới câu chính khi chưa sẵn sàng (spec fe-camera-framing §2.3): câu chính giữ nguyên để tương thích,
// dòng phụ nói rõ lý do để người tập biết AI đã thấy người hay chưa.
export const FRAMING_DETAIL = {
  no_person: 'Chưa thấy người trong khung hình',
  low_visibility: 'Đã thấy người nhưng chưa rõ các khớp bài tập cần: đứng đúng góc quay, đủ sáng',
  no_frame: 'AI chưa nhận được hình ảnh từ camera',
} as const;

/** Dòng phụ theo `framing_issue`; `null` khi không cần (đã sẵn sàng, cắt mép, sai góc đã có câu riêng). */
export function framingDetail(issue: FramingIssue | null | undefined): string | null {
  if (issue === 'no_person') return FRAMING_DETAIL.no_person;
  if (issue === 'low_visibility') return FRAMING_DETAIL.low_visibility;
  return null;
}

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

const KNEE_VALGUS_INDICES = [
  LANDMARK_INDEX.knee.left,
  LANDMARK_INDEX.knee.right,
  LANDMARK_INDEX.hip.left,
  LANDMARK_INDEX.hip.right,
] as const;

type ShoulderPair = { left: Landmark; right: Landmark };

function checkJoints(check: FormCheck): readonly JointName[] | null {
  const checkType: CheckType = check.type ?? 'joint_angle';
  if (checkType === 'joint_angle') return check.joint ?? null;
  if (checkType === 'segment_tilt') return check.segment ?? null;
  if (checkType === 'x_alignment') {
    return check.points !== undefined ? [check.points[0], check.points[1], 'shoulder', 'hip'] : null;
  }
  return null;
}

function usedJoints(rule: ExerciseRule): (readonly JointName[])[] {
  const joints: (readonly JointName[])[] = [];
  const primaryJoint = (rule.mode ?? 'reps') === 'isometric' ? rule.hold_joint : rule.rep?.joint;
  if (primaryJoint != null) joints.push(primaryJoint);
  for (const check of rule.checks) {
    const group = checkJoints(check);
    if (group !== null) joints.push(group);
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

function sideScoreForJoints(
  pxLandmarks: readonly Landmark[],
  joints: readonly JointName[],
  side: Side,
): number | null {
  let minScore = Number.POSITIVE_INFINITY;
  for (const name of joints) {
    const point = pxLandmarks[LANDMARK_INDEX[name][side]];
    if (!isUsableLandmark(point)) return null;
    minScore = Math.min(minScore, point.visibility ?? DEFAULT_VISIBILITY);
  }
  return minScore;
}

function pickSideForJoints(
  pxLandmarks: readonly Landmark[],
  joints: readonly JointName[],
  minVisibility: number,
): Side | null {
  const left = sideScoreForJoints(pxLandmarks, joints, 'left');
  const right = sideScoreForJoints(pxLandmarks, joints, 'right');
  if (right !== null && (left === null || right > left)) {
    return right >= minVisibility ? 'right' : null;
  }
  return left !== null && left >= minVisibility ? 'left' : null;
}

function isJointClipped(
  pxLandmarks: readonly Landmark[],
  joints: readonly JointName[],
  size: FrameSize,
  minVisibility: number,
): boolean {
  const side = pickSideForJoints(pxLandmarks, joints, minVisibility);
  if (side === null) return false;
  return joints.some((name) => {
    const point = pxLandmarks[LANDMARK_INDEX[name][side]];
    return point !== undefined && isNearEdge(point, size);
  });
}

function isKneeValgusClipped(
  rule: ExerciseRule,
  pxLandmarks: readonly Landmark[],
  size: FrameSize,
): boolean {
  const hasKneeValgus = rule.checks.some((check) => check.type === 'knee_valgus');
  if (!hasKneeValgus) return false;
  return KNEE_VALGUS_INDICES.some((index) => {
    const point = pxLandmarks[index];
    return point !== undefined && isNearEdge(point, size);
  });
}

function isBodyClipped(
  rule: ExerciseRule,
  pxLandmarks: readonly Landmark[],
  size: FrameSize,
  minVisibility: number,
): boolean {
  if (isKneeValgusClipped(rule, pxLandmarks, size)) return true;
  return usedJoints(rule).some((joints) => isJointClipped(pxLandmarks, joints, size, minVisibility));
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

/** Khoảng cách thật trên ảnh (pixel) giữa hai điểm. */
function distance(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Độ dài thân = khoảng cách vai–hông cùng bên (trung bình hai bên nếu cả hai rõ), đo theo khoảng cách thật chứ
 * không theo hiệu toạ độ dọc, để không phụ thuộc người đứng, cúi hay nằm (spec fe-camera-framing §2.2 ý 4).
 */
function torsoHeightOf(
  shoulders: ShoulderPair,
  pxLandmarks: readonly Landmark[],
  minVisibility: number,
): number | null {
  // Bên có vai trùng hông (độ dài 0) là landmark suy biến: bỏ khỏi trung bình để không kéo tỉ lệ sai.
  const heights: number[] = [];
  const leftHip = visibleLandmark(pxLandmarks, LANDMARK_INDEX.hip.left, minVisibility);
  if (leftHip !== null && distance(shoulders.left, leftHip) > 0) heights.push(distance(shoulders.left, leftHip));
  const rightHip = visibleLandmark(pxLandmarks, LANDMARK_INDEX.hip.right, minVisibility);
  if (rightHip !== null && distance(shoulders.right, rightHip) > 0) heights.push(distance(shoulders.right, rightHip));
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
  // Cùng đo bằng khoảng cách thật nên tỉ lệ không đổi khi thân xoay trong mặt phẳng ảnh (cúi người, nằm sấp).
  const shoulderSpan = distance(left, right);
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

/**
 * Các hàm đo hình học v2 cho luật tư thế (spec fe-pose-rules-v2 §2.1, ai-pose-rules-v2 §2.2).
 * Khớp công thức và quy tắc làm tròn nửa lên 2 chữ số của `ai-services/app/video_worker/geometry.py`.
 */
import type { JointMeasurement, JointName, JointPair, Landmark, Side, TiltAxis } from '@/types/pose';

import { LANDMARK_INDEX } from './landmarks';

const DEGREES_PER_RADIAN = 180 / Math.PI;
// Thiếu `visibility` coi là thấy rõ, nhất quán với `landmarks.ts` (spec fe-pose-logic §2.4).
const DEFAULT_VISIBILITY = 1;

const KNEE_VALGUS_INDICES = [
  LANDMARK_INDEX.knee.left,
  LANDMARK_INDEX.knee.right,
  LANDMARK_INDEX.hip.left,
  LANDMARK_INDEX.hip.right,
] as const;

type SidePoints = { side: Side; points: Landmark[]; score: number };
type SegmentVector = { vx: number; vy: number; length: number };

/** Làm tròn nửa lên 2 chữ số, khớp `round_half_up(value, 2)` của bản Python. */
function roundHalfUp2(value: number): number {
  if (!Number.isFinite(value)) return value;
  return Math.floor(value * 100 + 0.5) / 100;
}

function isUsableLandmark(landmark: Landmark | undefined): landmark is Landmark {
  if (landmark === undefined) return false;
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) return false;
  // Visibility NaN lọt qua phép so ngưỡng nên loại luôn landmark đó.
  return landmark.visibility === undefined || Number.isFinite(landmark.visibility);
}

function collectUsablePoints(
  landmarks: readonly Landmark[],
  indices: readonly number[],
): { points: Landmark[]; score: number } | null {
  const points: Landmark[] = [];
  let minScore = Number.POSITIVE_INFINITY;
  for (const index of indices) {
    const point = landmarks[index];
    if (!isUsableLandmark(point)) return null;
    points.push(point);
    minScore = Math.min(minScore, point.visibility ?? DEFAULT_VISIBILITY);
  }
  return { points, score: minScore };
}

function sideCandidateForJoints(
  landmarks: readonly Landmark[],
  joints: readonly JointName[],
  side: Side,
): SidePoints | null {
  const indices = joints.map((name) => LANDMARK_INDEX[name][side]);
  const collected = collectUsablePoints(landmarks, indices);
  if (collected === null) return null;
  return { side, points: collected.points, score: collected.score };
}

/** Chọn bên nhìn rõ hơn trên danh sách khớp bất kỳ (hòa chọn `left`); dưới `minVisibility` trả `null`. */
function chooseSideForJoints(
  landmarks: readonly Landmark[],
  joints: readonly JointName[],
  minVisibility: number,
): SidePoints | null {
  const left = sideCandidateForJoints(landmarks, joints, 'left');
  const right = sideCandidateForJoints(landmarks, joints, 'right');
  const best = right !== null && (left === null || right.score > left.score) ? right : left;
  if (best === null || best.score < minVisibility) return null;
  return best;
}

function segmentVector(start: Landmark, end: Landmark): SegmentVector | null {
  const vx = end.x - start.x;
  const vy = end.y - start.y;
  const length = Math.hypot(vx, vy);
  if (!Number.isFinite(length) || length === 0) return null;
  return { vx, vy, length };
}

function finiteRatio(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator === 0) return null;
  const ratio = numerator / denominator;
  return Number.isFinite(ratio) ? ratio : null;
}

/**
 * Góc nghiêng 2D ([0, 90]°, làm tròn nửa lên 2 chữ số) của đoạn 2 khớp so với trục `vertical` / `horizontal`.
 */
export function measureSegmentTilt(
  landmarks: readonly Landmark[],
  segment: JointPair,
  axis: TiltAxis,
  minVisibility: number,
): JointMeasurement | null {
  if (axis !== 'vertical' && axis !== 'horizontal') {
    throw new RangeError(`axis không hợp lệ: ${String(axis)}`);
  }
  const chosen = chooseSideForJoints(landmarks, segment, minVisibility);
  if (chosen === null) return null;
  const [start, end] = chosen.points;
  if (start === undefined || end === undefined) return null;
  const vector = segmentVector(start, end);
  if (vector === null) return null;
  const radians =
    axis === 'vertical'
      ? Math.atan2(Math.abs(vector.vx), Math.abs(vector.vy))
      : Math.atan2(Math.abs(vector.vy), Math.abs(vector.vx));
  return { side: chosen.side, angle_deg: roundHalfUp2(radians * DEGREES_PER_RADIAN) };
}

/**
 * Độ lệch ngang giữa 2 khớp chuẩn hoá theo chiều dài thân cùng bên (làm tròn nửa lên 2 chữ số).
 */
export function measureXAlignment(
  landmarks: readonly Landmark[],
  points: JointPair,
  minVisibility: number,
): JointMeasurement | null {
  const requiredJoints: readonly JointName[] = [points[0], points[1], 'shoulder', 'hip'];
  const chosen = chooseSideForJoints(landmarks, requiredJoints, minVisibility);
  if (chosen === null) return null;
  const [first, second, shoulder, hip] = chosen.points;
  if (!first || !second || !shoulder || !hip) return null;
  const torso = segmentVector(shoulder, hip);
  if (torso === null) return null;
  const ratio = finiteRatio(Math.abs(first.x - second.x), torso.length);
  if (ratio === null) return null;
  return { side: chosen.side, angle_deg: roundHalfUp2(ratio) };
}

/**
 * Tỷ lệ khoảng cách ngang 2 gối / 2 hông (góc chính diện, quy ước cố định `side: 'left'`, làm tròn nửa lên 2 chữ số).
 */
export function measureKneeValgus(
  landmarks: readonly Landmark[],
  minVisibility: number,
): JointMeasurement | null {
  const collected = collectUsablePoints(landmarks, KNEE_VALGUS_INDICES);
  if (collected === null || collected.score < minVisibility) return null;
  const [leftKnee, rightKnee, leftHip, rightHip] = collected.points;
  if (!leftKnee || !rightKnee || !leftHip || !rightHip) return null;
  const hipWidth = Math.abs(leftHip.x - rightHip.x);
  const ratio = finiteRatio(Math.abs(leftKnee.x - rightKnee.x), hipWidth);
  if (ratio === null) return null;
  // Quy ước cố định `side: 'left'` cho phép đo đối xứng 2 bên, khớp bản Python.
  return { side: 'left', angle_deg: roundHalfUp2(ratio) };
}

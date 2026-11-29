/**
 * Các đoạn khung xương vẽ đè lên camera (spec fe-ai-trainer §2.3, `skeletonSegments`).
 * Đoạn vi phạm được tô `flame` kèm tên lỗi, nên ở đây chỉ đánh dấu `is_violation` (spec §6 ý 9).
 */
import { LANDMARK_INDEX, type JointName, type Landmark, type PoseViolation, type Side } from '@/utils/pose';

export type SkeletonSegment = { key: string; x1: number; y1: number; x2: number; y2: number; is_violation: boolean };

export type SkeletonOptions = { minVisibility: number; width: number; isMirrored: boolean };

type SegmentSpec = { key: string; from: number; to: number; side: Side | null; joints: [JointName, JointName] };

const LIMBS: [JointName, JointName][] = [
  ['shoulder', 'elbow'],
  ['elbow', 'wrist'],
  ['shoulder', 'hip'],
  ['hip', 'knee'],
  ['knee', 'ankle'],
];

const SIDES: Side[] = ['left', 'right'];
const CROSS_JOINTS: JointName[] = ['shoulder', 'hip'];

function limbSpec(side: Side, [a, b]: [JointName, JointName]): SegmentSpec {
  return { key: `${side}:${a}-${b}`, from: LANDMARK_INDEX[a][side], to: LANDMARK_INDEX[b][side], side, joints: [a, b] };
}

function crossSpec(joint: JointName): SegmentSpec {
  const { left, right } = LANDMARK_INDEX[joint];
  return { key: `cross:${joint}`, from: left, to: right, side: null, joints: [joint, joint] };
}

/** 12 đoạn cố định: 5 đoạn mỗi bên, cộng vai trái–phải và hông trái–phải. */
const SEGMENT_SPECS: SegmentSpec[] = [
  ...SIDES.flatMap((side) => LIMBS.map((limb) => limbSpec(side, limb))),
  ...CROSS_JOINTS.map(crossSpec),
];

// Thiếu `visibility` coi là thấy rõ, như `measureJoint` (spec §2.3).
const DEFAULT_VISIBILITY = 1;

function visiblePoint(landmark: Landmark | undefined, minVisibility: number): Landmark | null {
  if (landmark === undefined || !Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) return null;
  // So bằng `>=` nên visibility NaN tự bị loại.
  return (landmark.visibility ?? DEFAULT_VISIBILITY) >= minVisibility ? landmark : null;
}

function isSameEdge(edge: [JointName, JointName], joints: [JointName, JointName]): boolean {
  const [a, b] = edge;
  return (a === joints[0] && b === joints[1]) || (a === joints[1] && b === joints[0]);
}

/** Vi phạm cùng bên có hai khớp liền nhau (a–b hoặc b–c) trùng hai đầu đoạn; đoạn `cross` luôn `false`. */
function isViolationSegment(spec: SegmentSpec, violations: readonly PoseViolation[]): boolean {
  if (spec.side === null) return false;
  return violations.some(({ side, joint: [a, b, c] }) => {
    if (side !== spec.side) return false;
    return isSameEdge([a, b], spec.joints) || isSameEdge([b, c], spec.joints);
  });
}

export function skeletonSegments(
  px: readonly Landmark[],
  violations: readonly PoseViolation[],
  options: SkeletonOptions,
): SkeletonSegment[] {
  const { minVisibility, width, isMirrored } = options;
  // Camera trước hiển thị lật gương, nên khung xương lật theo trục x (spec §6 ý 11).
  const toScreenX = (x: number): number => (isMirrored ? width - x : x);
  const segments: SkeletonSegment[] = [];
  for (const spec of SEGMENT_SPECS) {
    const start = visiblePoint(px[spec.from], minVisibility);
    const end = visiblePoint(px[spec.to], minVisibility);
    if (start === null || end === null) continue;
    segments.push({
      key: spec.key,
      x1: toScreenX(start.x),
      y1: start.y,
      x2: toScreenX(end.x),
      y2: end.y,
      is_violation: isViolationSegment(spec, violations),
    });
  }
  return segments;
}

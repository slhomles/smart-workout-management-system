/**
 * Kiểm luật tư thế theo bảng ngưỡng của bài (spec fe-pose-logic §2.6, fe-pose-rules-v2 §2.1).
 * Hỗ trợ đủ 4 kiểu check (`joint_angle`, `segment_tilt`, `x_alignment`, `knee_valgus`);
 * không thấy khớp thì không tính vi phạm, bằng ngưỡng cũng không vi phạm (so nghiêm ngặt).
 */
import type {
  CheckType,
  ExerciseRule,
  FormCheck,
  JointMeasurement,
  JointTriple,
  Landmark,
  Phase,
  PoseViolation,
} from '@/types/pose';

import { measureKneeValgus, measureSegmentTilt, measureXAlignment } from './geometry-v2';
import { measureJoint } from './landmarks';
import { POSE_RULES } from './rules';

export type MeasureFn = (joint: JointTriple) => JointMeasurement | null;
export type PoseFrameContext = { landmarks: readonly Landmark[]; minVisibility: number };

const VALGUS_JOINT: JointTriple = ['hip', 'knee', 'knee'];

function isOutOfRange(value: number, check: FormCheck): boolean {
  const isBelowMin = check.min_deg != null && value < check.min_deg;
  const isAboveMax = check.max_deg != null && value > check.max_deg;
  return isBelowMin || isAboveMax;
}

function toViolation(check: FormCheck, joint: JointTriple, measurement: JointMeasurement): PoseViolation {
  return {
    mistake_code: check.mistake_code,
    severity: check.severity,
    // Bản sao để bên dùng sửa kết quả không làm đổi luật gốc.
    joint: [joint[0], joint[1], joint[2]],
    side: measurement.side,
    measured_angle_deg: measurement.angle_deg,
  };
}

function evalJointAngle(check: FormCheck, measureFn: MeasureFn): PoseViolation | null {
  if (check.joint === undefined) return null;
  const measurement = measureFn(check.joint);
  if (measurement === null || !isOutOfRange(measurement.angle_deg, check)) return null;
  return toViolation(check, check.joint, measurement);
}

function evalSegmentTilt(check: FormCheck, frame: PoseFrameContext | undefined): PoseViolation | null {
  if (frame === undefined || check.segment === undefined || check.axis === undefined) return null;
  const measurement = measureSegmentTilt(frame.landmarks, check.segment, check.axis, frame.minVisibility);
  if (measurement === null || !isOutOfRange(measurement.angle_deg, check)) return null;
  return toViolation(check, [check.segment[0], check.segment[1], check.segment[1]], measurement);
}

function evalXAlignment(check: FormCheck, frame: PoseFrameContext | undefined): PoseViolation | null {
  if (frame === undefined || check.points === undefined || check.max_ratio == null) return null;
  const measurement = measureXAlignment(frame.landmarks, check.points, frame.minVisibility);
  if (measurement === null || !(measurement.angle_deg > check.max_ratio)) return null;
  return toViolation(check, [check.points[0], check.points[1], check.points[1]], measurement);
}

function evalKneeValgus(check: FormCheck, frame: PoseFrameContext | undefined): PoseViolation | null {
  if (frame === undefined || check.min_ratio == null) return null;
  const measurement = measureKneeValgus(frame.landmarks, frame.minVisibility);
  if (measurement === null || !(measurement.angle_deg < check.min_ratio)) return null;
  return toViolation(check, VALGUS_JOINT, measurement);
}

function evaluateCheck(
  check: FormCheck,
  phase: Phase,
  measureFn: MeasureFn,
  frame?: PoseFrameContext,
): PoseViolation | null {
  if (!check.phases.includes(phase)) return null;
  const checkType: CheckType = check.type ?? 'joint_angle';
  if (checkType === 'joint_angle') return evalJointAngle(check, measureFn);
  if (checkType === 'segment_tilt') return evalSegmentTilt(check, frame);
  if (checkType === 'x_alignment') return evalXAlignment(check, frame);
  if (checkType === 'knee_valgus') return evalKneeValgus(check, frame);
  return null;
}

/** Đánh giá danh sách luật (4 kiểu v1/v2) cho một pha bằng hàm đo góc tuỳ chỉnh và khung hình gốc (nếu có). */
export function evaluateChecks(
  checks: readonly FormCheck[],
  phase: Phase | null,
  measureFn: MeasureFn,
  frame?: PoseFrameContext,
): PoseViolation[] {
  if (phase === null) return [];
  const violations: PoseViolation[] = [];
  for (const check of checks) {
    const violation = evaluateCheck(check, phase, measureFn, frame);
    if (violation !== null) violations.push(violation);
  }
  return violations;
}

/** Các vi phạm của khung hình, theo đúng thứ tự `rule.checks`; `phase` null (chưa vào rep) thì không kiểm. */
export function checkPose(
  rule: ExerciseRule,
  landmarks: readonly Landmark[],
  phase: Phase | null,
  minVisibility: number = POSE_RULES.min_visibility,
): PoseViolation[] {
  return evaluateChecks(
    rule.checks,
    phase,
    (joint) => measureJoint(landmarks, joint, minVisibility),
    { landmarks, minVisibility },
  );
}

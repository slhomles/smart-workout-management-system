/** Điểm vào của module logic tư thế (spec fe-pose-logic §2.2): code và test import từ `@/utils/pose`. */
export { angleDeg } from './angle';
export type { AngleOptions } from './angle';
export { LANDMARK_INDEX, measureJoint, pickSide, toPixelLandmarks } from './landmarks';
export type { MeasureOptions } from './landmarks';
export { measureKneeValgus, measureSegmentTilt, measureXAlignment } from './geometry-v2';
export { createPoseStabilizer, DEFAULT_STABILIZER_CONFIG } from './stabilizer';
export type { PoseStabilizer, StabilizedMeasureInput, StabilizerConfig } from './stabilizer';
export {
  AI_RULE_SLUGS,
  canUseAiTrainer,
  getPoseRules,
  hasAiRules,
  POSE_RULES,
  PoseRulesError,
  validatePoseRules,
} from './rules';
export type { AiTrainerCandidate } from './rules';
export { checkPose, evaluateChecks } from './check';
export type { MeasureFn, PoseFrameContext } from './check';
export { createMarginGate } from './margin';
export type { MarginGate } from './margin';
export { createHoldTimer, DEFAULT_HOLD_MAX_GAP_MS } from './hold-timer';
export type { HoldTimer } from './hold-timer';
export { createRepCounter, phaseOf } from './rep-counter';
export type { RepCounter } from './rep-counter';
export { correctFormPct, summarizeTempo } from './tempo';
export type {
  CheckType,
  ExerciseMode,
  ExerciseRule,
  FormCheck,
  JointMeasurement,
  JointName,
  JointPair,
  JointTriple,
  Landmark,
  Phase,
  Point,
  PoseRulesFile,
  PoseViolation,
  RepEvent,
  RepRule,
  RepSample,
  RepState,
  RepUpdate,
  Severity,
  Side,
  TempoSummary,
  TiltAxis,
} from '@/types/pose';

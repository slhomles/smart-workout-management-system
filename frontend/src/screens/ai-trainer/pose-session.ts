/**
 * Phiên AI của một hiệp (spec fe-ai-trainer §2.5, fe-pose-stabilizer §2.3): mỗi khung đo góc khớp, đẩy vào MỘT
 * bộ đếm rep, kiểm luật tư thế, tuỳ chọn lọc nhiễu qua `PoseStabilizer` và đo 3D (`use3d`), đếm khung đánh giá/
 * vi phạm và ghi lỗi; `finish` gộp thành kết quả hiệp.
 * Thời gian chỉ lấy từ `t_ms` của khung (spec §6 ý 5), không dùng `Date.now()`, để test tất định.
 */
import type { DetectedIssue, FrameResult, PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import {
  correctFormPct,
  createMarginGate,
  createRepCounter,
  evaluateChecks,
  POSE_RULES,
  summarizeTempo,
  toPixelLandmarks,
  type ExerciseRule,
  type JointTriple,
  type Landmark,
  type MarginGate,
  type MeasureFn,
  type Phase,
  type PoseFrameContext,
  type PoseStabilizer,
  type PoseViolation,
  type RepCounter,
  type RepEvent,
  type RepRule,
  type RepState,
  type RepUpdate,
} from '@/utils/pose';

import { createFrameMeasurer, resolveStabilizer, type FrameMeasureConfig, type StabilizerOption } from './pose-measure';

export type PoseSessionOptions = {
  rule: ExerciseRule;
  minVisibility?: number;
  stabilizer?: StabilizerOption;
  use3d?: boolean;
  margin?: boolean;
};

export type PoseSession = {
  processFrame(frame: PoseFrame): FrameResult;
  finish(stopped_at_ms: number): PoseSessionResult;
};

/** Trạng thái FSM gần nhất, trả lại nguyên khi khung không đo được khớp. */
type CounterSnapshot = { state: RepState; phase: Phase | null; rep_count: number };

type SessionContext = {
  rule: ExerciseRule;
  rep: RepRule | null;
  holdJoint: JointTriple | null;
  measureConfig: FrameMeasureConfig;
  stabilizer: PoseStabilizer | null;
  marginGate: MarginGate | null;
  counter: RepCounter | null;
  t0: number | null;
  snapshot: CounterSnapshot;
  /** Mã vi phạm của khung có `m ≠ null` liền trước, để tính `new_violation_codes`. */
  previousCodes: Set<string>;
  evaluatedFrames: number;
  violatingFrames: number;
  issues: DetectedIssue[];
  /** Cặp (`mistake_code`, `rep_no`) đã ghi: mỗi lỗi chỉ ghi một lần cho mỗi rep (spec §6 ý 6). */
  issueKeys: Set<string>;
};

type ModeConfig = { rep: RepRule | null; holdJoint: JointTriple | null; counter: RepCounter | null };
type FrameEvalInput = { tMs: number; phase: Phase | null; measure: MeasureFn; frameCtx: PoseFrameContext };
type IsometricFrameInput = { tMs: number; measure: MeasureFn; frameCtx: PoseFrameContext };
type VisibleFrameInput = IsometricFrameInput & { angleDeg: number };

function resolveModeConfig(rule: ExerciseRule): ModeConfig {
  const mode = rule.mode ?? 'reps';
  if (mode === 'isometric') {
    if (rule.hold_joint == null) throw new RangeError('ExerciseRule isometric thiếu hold_joint');
    return { rep: null, holdJoint: rule.hold_joint, counter: null };
  }
  if (rule.rep == null) throw new RangeError('ExerciseRule thiếu rep');
  return { rep: rule.rep, holdJoint: null, counter: createRepCounter(rule.rep) };
}

function createContext(options: PoseSessionOptions): SessionContext {
  const { rule, minVisibility = POSE_RULES.min_visibility, use3d = false } = options;
  const modeConfig = resolveModeConfig(rule);
  const stabilizer = resolveStabilizer(options.stabilizer);
  return {
    rule,
    ...modeConfig,
    measureConfig: { stabilizer, minVisibility, use3d },
    stabilizer,
    marginGate: options.margin === false ? null : createMarginGate(),
    t0: null,
    snapshot: { state: 'idle', phase: null, rep_count: 0 },
    previousCodes: new Set(),
    evaluatedFrames: 0,
    violatingFrames: 0,
    issues: [],
    issueKeys: new Set(),
  };
}

/** Không thấy người thì không đổi toạ độ: `toPixelLandmarks` chỉ cần khi có landmark. */
function pixelLandmarks(frame: PoseFrame): Landmark[] {
  if (frame.landmarks.length === 0) return [];
  return toPixelLandmarks(frame.landmarks, frame.width, frame.height);
}

function effectiveReps(ctx: SessionContext): RepEvent[] {
  if (ctx.counter === null) return [];
  const raw = ctx.counter.getReps();
  return ctx.stabilizer === null ? raw : ctx.stabilizer.filterReps(raw);
}

function lastRep(ctx: SessionContext): RepEvent | null {
  return effectiveReps(ctx).at(-1) ?? null;
}

function hiddenFrameResult(ctx: SessionContext): FrameResult {
  ctx.marginGate?.reset();
  return {
    is_body_visible: false,
    ...ctx.snapshot,
    completed_rep: null,
    last_rep: lastRep(ctx),
    partial_mistake_code: null,
    violations: [],
    new_violation_codes: [],
  };
}

function recordIssue(ctx: SessionContext, issue: DetectedIssue): void {
  const key = `${issue.mistake_code}#${issue.rep_no}`;
  if (ctx.issueKeys.has(key)) return;
  ctx.issueKeys.add(key);
  ctx.issues.push(issue);
}

/** Ghi vi phạm gắn với `repNo` (`repCount + 1` ở chế độ reps, `null` ở chế độ isometric). */
function recordViolations(ctx: SessionContext, violations: PoseViolation[], repNo: number | null, offsetMs: number): void {
  for (const violation of violations) {
    const { mistake_code, severity, measured_angle_deg } = violation;
    recordIssue(ctx, { mistake_code, rep_no: repNo, offset_ms: offsetMs, severity, measured_angle_deg });
  }
}

/** Rep thiếu biên độ: góc đo là điểm xa nhất đã tới (min khi bắt đầu duỗi, max khi bắt đầu gập). */
function recordPartialRep(
  ctx: SessionContext,
  completedRep: RepEvent | null,
  partialMistakeCode: string | null,
  offsetMs: number,
): void {
  if (partialMistakeCode === null || completedRep === null || ctx.rep === null) return;
  const isExtendedStart = ctx.rep.start === 'extended';
  const measured = isExtendedStart ? completedRep.min_joint_angle_deg : completedRep.max_joint_angle_deg;
  recordIssue(ctx, {
    mistake_code: partialMistakeCode,
    rep_no: completedRep.rep_no,
    offset_ms: offsetMs,
    severity: 'warning',
    measured_angle_deg: measured,
  });
}

/** Khung được đánh giá khi đã vào chu kỳ (`phase ≠ null`); vi phạm khi có ít nhất một luật sai (spec §6 ý 6). */
function countFrame(ctx: SessionContext, phase: Phase | null, violations: PoseViolation[]): void {
  if (phase === null) return;
  ctx.evaluatedFrames += 1;
  if (violations.length > 0) ctx.violatingFrames += 1;
}

function takeNewCodes(ctx: SessionContext, violations: PoseViolation[]): string[] {
  const codes = violations.map((violation) => violation.mistake_code);
  const fresh = codes.filter((code) => !ctx.previousCodes.has(code));
  ctx.previousCodes = new Set(codes);
  return fresh;
}

/** Xác định rep vừa hoàn tất có vượt qua `filterReps` hay không; rep quá ngắn bị lọc trả `null`. */
function resolveCompletedRep(
  update: RepUpdate,
  reps: readonly RepEvent[],
  prevRepCount: number,
): { completedRep: RepEvent | null; partialMistakeCode: string | null } {
  const isNewValidRep = update.completed_rep !== null && reps.length > prevRepCount;
  if (!isNewValidRep) return { completedRep: null, partialMistakeCode: null };
  return { completedRep: reps.at(-1) ?? null, partialMistakeCode: update.partial_mistake_code };
}

function evaluateFrameViolations(ctx: SessionContext, input: FrameEvalInput): PoseViolation[] {
  const { checks } = ctx.rule;
  const raw = ctx.marginGate
    ? ctx.marginGate.evaluate(checks, input.phase, input.measure, input.frameCtx)
    : evaluateChecks(checks, input.phase, input.measure, input.frameCtx);
  return ctx.stabilizer === null ? raw : ctx.stabilizer.debounceViolations(raw, input.tMs);
}

function processVisibleIsometricFrame(ctx: SessionContext, input: IsometricFrameInput): FrameResult {
  ctx.t0 ??= input.tMs;
  const offsetMs = input.tMs - ctx.t0;
  const violations = evaluateFrameViolations(ctx, { ...input, phase: 'hold' });
  ctx.snapshot = { state: 'idle', phase: 'hold', rep_count: 0 };
  countFrame(ctx, 'hold', violations);
  recordViolations(ctx, violations, null, offsetMs);
  return {
    is_body_visible: true,
    ...ctx.snapshot,
    completed_rep: null,
    last_rep: null,
    partial_mistake_code: null,
    violations,
    new_violation_codes: takeNewCodes(ctx, violations),
  };
}

function processVisibleFrame(ctx: SessionContext, input: VisibleFrameInput): FrameResult {
  if (ctx.counter === null) return hiddenFrameResult(ctx);
  ctx.t0 ??= input.tMs;
  const offsetMs = input.tMs - ctx.t0;
  const prevRepCount = ctx.snapshot.rep_count;
  const update = ctx.counter.update({ t_ms: input.tMs, angle_deg: input.angleDeg });
  const violations = evaluateFrameViolations(ctx, { ...input, phase: update.phase });
  const reps = effectiveReps(ctx);
  const { completedRep, partialMistakeCode } = resolveCompletedRep(update, reps, prevRepCount);
  ctx.snapshot = { state: update.state, phase: update.phase, rep_count: reps.length };
  countFrame(ctx, update.phase, violations);
  recordViolations(ctx, violations, reps.length + 1, offsetMs);
  recordPartialRep(ctx, completedRep, partialMistakeCode, offsetMs);
  return {
    is_body_visible: true,
    ...ctx.snapshot,
    completed_rep: completedRep,
    last_rep: reps.at(-1) ?? null,
    partial_mistake_code: partialMistakeCode,
    violations,
    new_violation_codes: takeNewCodes(ctx, violations),
  };
}

function processFrame(ctx: SessionContext, frame: PoseFrame): FrameResult {
  const px = pixelLandmarks(frame);
  const measure = createFrameMeasurer(ctx.measureConfig, px, frame.t_ms);
  const frameCtx: PoseFrameContext = { landmarks: px, minVisibility: ctx.measureConfig.minVisibility };
  if (ctx.holdJoint !== null) {
    if (measure(ctx.holdJoint) === null) return hiddenFrameResult(ctx);
    return processVisibleIsometricFrame(ctx, { tMs: frame.t_ms, measure, frameCtx });
  }
  if (ctx.rep === null) return hiddenFrameResult(ctx);
  const measurement = measure(ctx.rep.joint);
  // Không đo được khớp: không cập nhật FSM, không đặt t0, không đổi mã vi phạm của khung trước.
  if (measurement === null) return hiddenFrameResult(ctx);
  return processVisibleFrame(ctx, { tMs: frame.t_ms, measure, frameCtx, angleDeg: measurement.angle_deg });
}

/** Lỗi của rep chưa hoàn tất lúc dừng không gắn với rep nào (`rep_no` null). */
function finalIssues(ctx: SessionContext, repCount: number): DetectedIssue[] {
  const sorted = [...ctx.issues].sort((a, b) => a.offset_ms - b.offset_ms);
  return sorted.map((issue) => {
    const isUnfinishedRep = issue.rep_no !== null && issue.rep_no > repCount;
    return isUnfinishedRep ? { ...issue, rep_no: null } : { ...issue };
  });
}

function finish(ctx: SessionContext, stoppedAtMs: number): PoseSessionResult {
  const repEvents = effectiveReps(ctx);
  return {
    rep_count: repEvents.length,
    rep_events: repEvents,
    tempo: summarizeTempo(repEvents),
    evaluated_frames: ctx.evaluatedFrames,
    violating_frames: ctx.violatingFrames,
    correct_form_pct: correctFormPct(ctx.evaluatedFrames, ctx.violatingFrames),
    issues: finalIssues(ctx, repEvents.length),
    stopped_at_ms: stoppedAtMs,
  };
}

/** Tạo phiên cho một hiệp; ném `RangeError` khi ngưỡng `rule.rep` sai (từ `createRepCounter`). */
export function createPoseSession(options: PoseSessionOptions): PoseSession {
  const ctx = createContext(options);
  return {
    processFrame: (frame) => processFrame(ctx, frame),
    finish: (stoppedAtMs) => finish(ctx, stoppedAtMs),
  };
}

/**
 * Phiên AI của một hiệp (spec fe-ai-trainer §2.5): mỗi khung đo góc khớp, đẩy vào MỘT bộ đếm rep, kiểm luật tư thế,
 * đếm khung đánh giá/vi phạm và ghi lỗi; `finish` gộp thành kết quả hiệp.
 * Thời gian chỉ lấy từ `t_ms` của khung (spec §6 ý 5), không dùng `Date.now()`, để test tất định.
 */
import type { DetectedIssue, FrameResult, PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import {
  checkPose,
  correctFormPct,
  createRepCounter,
  measureJoint,
  POSE_RULES,
  summarizeTempo,
  toPixelLandmarks,
  type ExerciseRule,
  type Landmark,
  type Phase,
  type PoseViolation,
  type RepCounter,
  type RepEvent,
  type RepState,
  type RepUpdate,
} from '@/utils/pose';

export type PoseSessionOptions = { rule: ExerciseRule; minVisibility?: number };

export type PoseSession = {
  processFrame(frame: PoseFrame): FrameResult;
  finish(stopped_at_ms: number): PoseSessionResult;
};

/** Trạng thái FSM gần nhất, trả lại nguyên khi khung không đo được khớp. */
type CounterSnapshot = { state: RepState; phase: Phase | null; rep_count: number };

type SessionContext = {
  rule: ExerciseRule;
  minVisibility: number;
  counter: RepCounter;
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

function createContext({ rule, minVisibility = POSE_RULES.min_visibility }: PoseSessionOptions): SessionContext {
  return {
    rule,
    minVisibility,
    counter: createRepCounter(rule.rep),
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

function lastRep(ctx: SessionContext): RepEvent | null {
  return ctx.counter.getReps().at(-1) ?? null;
}

function hiddenFrameResult(ctx: SessionContext): FrameResult {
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

/** Vi phạm thuộc rep đang làm (`rep_count + 1`), ghi ở khung đầu tiên gặp cặp đó. */
function recordViolations(ctx: SessionContext, violations: PoseViolation[], update: RepUpdate, offsetMs: number): void {
  const repNo = update.rep_count + 1;
  for (const violation of violations) {
    const { mistake_code, severity, measured_angle_deg } = violation;
    recordIssue(ctx, { mistake_code, rep_no: repNo, offset_ms: offsetMs, severity, measured_angle_deg });
  }
}

/** Rep thiếu biên độ: góc đo là điểm xa nhất đã tới (min khi bắt đầu duỗi, max khi bắt đầu gập). */
function recordPartialRep(ctx: SessionContext, update: RepUpdate, offsetMs: number): void {
  const rep = update.completed_rep;
  if (update.partial_mistake_code === null || rep === null) return;
  const isExtendedStart = ctx.rule.rep.start === 'extended';
  const measured = isExtendedStart ? rep.min_joint_angle_deg : rep.max_joint_angle_deg;
  recordIssue(ctx, {
    mistake_code: update.partial_mistake_code,
    rep_no: rep.rep_no,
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

function processVisibleFrame(ctx: SessionContext, frame: PoseFrame, px: Landmark[], angleDeg: number): FrameResult {
  ctx.t0 ??= frame.t_ms;
  const offsetMs = frame.t_ms - ctx.t0;
  const update = ctx.counter.update({ t_ms: frame.t_ms, angle_deg: angleDeg });
  const violations = checkPose(ctx.rule, px, update.phase, ctx.minVisibility);
  ctx.snapshot = { state: update.state, phase: update.phase, rep_count: update.rep_count };
  countFrame(ctx, update.phase, violations);
  recordViolations(ctx, violations, update, offsetMs);
  recordPartialRep(ctx, update, offsetMs);
  return {
    is_body_visible: true,
    ...ctx.snapshot,
    completed_rep: update.completed_rep,
    last_rep: lastRep(ctx),
    partial_mistake_code: update.partial_mistake_code,
    violations,
    new_violation_codes: takeNewCodes(ctx, violations),
  };
}

function processFrame(ctx: SessionContext, frame: PoseFrame): FrameResult {
  const px = pixelLandmarks(frame);
  const measurement = measureJoint(px, ctx.rule.rep.joint, ctx.minVisibility);
  // Không đo được khớp: không cập nhật FSM, không đặt t0, không đổi mã vi phạm của khung trước.
  if (measurement === null) return hiddenFrameResult(ctx);
  return processVisibleFrame(ctx, frame, px, measurement.angle_deg);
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
  const repEvents = ctx.counter.getReps();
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

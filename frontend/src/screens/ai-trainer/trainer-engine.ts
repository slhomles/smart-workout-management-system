/**
 * Bộ xử lý khung hình của màn AI (spec fe-ai-trainer §2.2, fe-pose-stabilizer §2.3, fe-camera-framing §2.1, fe-ai-trainer-ux-v3 §2.4).
 * Ở giai đoạn `aligning`, mỗi khung đi qua `evaluateFraming` và `nextAlignmentWithGrace`; khung có `is_done` là khung đầu tiên
 * đưa vào `createPoseSession` (mặc định bật `stabilizer` cho camera live), từ đó mọi khung đi vào phiên `tracking`.
 * Không phụ thuộc React để màn chỉ giữ state hiển thị.
 */
import type { FrameResult, PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import { POSE_RULES, toPixelLandmarks, type ExerciseRule, type Landmark } from '@/utils/pose';

import { nextAlignmentWithGrace, type AlignmentState } from './alignment';
import { REP_VIBRATION_MS, WARNING_VIBRATION_MS } from './constants';
import { evaluateFraming } from './framing';
import { createPoseSession, type PoseSession, type PoseSessionOptions } from './pose-session';

export const INITIAL_ALIGNMENT: AlignmentState = { ready_since_ms: null, seconds_left: null, is_done: false };

/** Khung tracking gần nhất kèm toạ độ pixel để vẽ khung xương. */
export type TrackingSnapshot = {
  frame: FrameResult;
  px: Landmark[];
  width: number;
  height: number;
  /** Mã lỗi thiếu biên độ của rep vừa xong; giữ tới khi rep kế tiếp hoàn tất (spec §2.2). */
  partial_code: string | null;
};

export type EngineStep =
  | { stage: 'aligning'; alignment: AlignmentState; vibrations: number[] }
  | { stage: 'tracking'; snapshot: TrackingSnapshot; vibrations: number[] };

export type TrainerEngineOptions = Omit<PoseSessionOptions, 'rule'>;

export type TrainerEngine = {
  feed(frame: PoseFrame): EngineStep;
  finish(stoppedAtMs: number): PoseSessionResult;
};

type EngineContext = {
  rule: ExerciseRule;
  sessionOptions: PoseSessionOptions;
  alignment: AlignmentState;
  /** Mốc `t_ms` của khung sẵn sàng gần nhất dùng cho cửa sổ dung sai căn khung (spec fe-ai-trainer-ux-v3 §2.4). */
  lastReadyMs: number | null;
  session: PoseSession | null;
  partialCode: string | null;
};

/** Không thấy người (`landmarks = []`) thì `px = []`. */
function pixelLandmarks(frame: PoseFrame): Landmark[] {
  if (frame.landmarks.length === 0) return [];
  return toPixelLandmarks(frame.landmarks, frame.width, frame.height);
}

function nextPartialCode(previous: string | null, result: FrameResult): string | null {
  if (result.partial_mistake_code !== null) return result.partial_mistake_code;
  return result.completed_rep !== null ? null : previous;
}

/** Rung ngắn khi xong rep; rung dài (tối đa một lần mỗi khung) khi có lỗi mới hoặc rep thiếu biên độ. */
export function vibrationsFor(result: FrameResult): number[] {
  const vibrations: number[] = [];
  if (result.completed_rep !== null) vibrations.push(REP_VIBRATION_MS);
  if (result.new_violation_codes.length > 0 || result.partial_mistake_code !== null) {
    vibrations.push(WARNING_VIBRATION_MS);
  }
  return vibrations;
}

function track(ctx: EngineContext, session: PoseSession, frame: PoseFrame, px: Landmark[]): EngineStep {
  const result = session.processFrame(frame);
  ctx.partialCode = nextPartialCode(ctx.partialCode, result);
  const snapshot = { frame: result, px, width: frame.width, height: frame.height, partial_code: ctx.partialCode };
  return { stage: 'tracking', snapshot, vibrations: vibrationsFor(result) };
}

function alignFrame(ctx: EngineContext, frame: PoseFrame, px: Landmark[]): AlignmentState {
  const evaluation = evaluateFraming(
    ctx.rule,
    px,
    { width: frame.width, height: frame.height },
    POSE_RULES.min_visibility,
  );
  const alignment = nextAlignmentWithGrace(ctx.alignment, evaluation.is_ready, frame.t_ms, ctx.lastReadyMs);
  if (evaluation.is_ready) ctx.lastReadyMs = frame.t_ms;
  return { ...alignment, framing_issue: evaluation.issue };
}

function feed(ctx: EngineContext, frame: PoseFrame): EngineStep {
  const px = pixelLandmarks(frame);
  if (ctx.session === null) {
    ctx.alignment = alignFrame(ctx, frame, px);
    if (!ctx.alignment.is_done) return { stage: 'aligning', alignment: ctx.alignment, vibrations: [] };
    ctx.session = createPoseSession(ctx.sessionOptions);
  }
  return track(ctx, ctx.session, frame, px);
}

/** Dừng khi chưa vào tracking vẫn trả kết quả rỗng (0 rep) để màn tổng kết xử lý một kiểu. */
function finish(ctx: EngineContext, stoppedAtMs: number): PoseSessionResult {
  const session = ctx.session ?? createPoseSession(ctx.sessionOptions);
  return session.finish(stoppedAtMs);
}

/** Tạo bộ xử lý khung hình cho camera AI; mặc định bật `stabilizer` (cho phép tắt hoặc tuỳ chỉnh qua `options`). */
export function createTrainerEngine(rule: ExerciseRule, options: TrainerEngineOptions = {}): TrainerEngine {
  const sessionOptions: PoseSessionOptions = { rule, ...options, stabilizer: options.stabilizer ?? true };
  const ctx: EngineContext = {
    rule,
    sessionOptions,
    alignment: INITIAL_ALIGNMENT,
    lastReadyMs: null,
    session: null,
    partialCode: null,
  };
  return {
    feed: (frame) => feed(ctx, frame),
    finish: (stoppedAtMs) => finish(ctx, stoppedAtMs),
  };
}

/** Mã lỗi hiện trên banner: vi phạm của khung hiện tại, rồi lỗi thiếu biên độ đang giữ, không trùng. */
export function bannerCodes(snapshot: TrackingSnapshot): string[] {
  const codes = snapshot.frame.violations.map((violation) => violation.mistake_code);
  if (snapshot.partial_code !== null) codes.push(snapshot.partial_code);
  return [...new Set(codes)];
}

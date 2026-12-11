/**
 * Bộ chạy replay tất định C4 -> C5 qua đúng `createPoseSession` của app (spec fe-pose-engine-v3 §2.3).
 * Không dùng đồng hồ hệ thống; chỉ dùng `t_ms` của chuỗi C4 và dựng option từ `engine-profile.ts`.
 */
import type { DetectedIssue, PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import {
  createHoldTimer,
  POSE_RULES,
  type ExerciseRule,
  type HoldTimer,
  type PoseRulesFile,
  type RepEvent,
} from '@/utils/pose';

import appJson from '../../../../app.json';
import { buildSessionOptions, type EngineProfile } from '../engine-profile';
import { createPoseSession, type PoseSession } from '../pose-session';

import { ReplayInputError, type LandmarkSequenceMeta, type ParsedLandmarkSequence } from './landmark-sequence';

export type ReplayRunResult = {
  result: PoseSessionResult;
  meta: LandmarkSequenceMeta;
  profile: EngineProfile;
  partial_reps: number;
  hold_ms: number | null;
};

export type ReplayPredictionOptions = {
  rulesSha256: string;
  appVersion?: string;
};

/** Kết quả replay chuẩn C5 `sw-replay/v1`, gồm đúng 13 key theo spec fe-pose-engine-v3 §2.3. */
export type ReplayPrediction = {
  schema: 'sw-replay/v1';
  sequence_id: string;
  exercise_slug: string;
  engine: 'ts';
  engine_version: string;
  rules_sha256: string;
  rep_count: number;
  rep_events: RepEvent[];
  evaluated_frames: number;
  mistake_counts: Record<string, number>;
  count_unit: 'issues';
  partial_reps: number;
  hold_ms: number | null;
};

const REPLAY_SCHEMA = 'sw-replay/v1' as const;

function resolveRule(rules: PoseRulesFile, slug: string): ExerciseRule {
  if (!Object.hasOwn(rules.exercises, slug)) {
    throw new ReplayInputError('exercise_slug', `không có luật cho bài "${slug}"`);
  }
  const rule = rules.exercises[slug];
  if (rule === undefined) {
    throw new ReplayInputError('exercise_slug', `không có luật cho bài "${slug}"`);
  }
  return rule;
}

/** Đếm số issue theo mã lỗi: mỗi cặp duy nhất `mistake_code#rep_no` tính một lần, chỉ giữ mã >= 1. */
function countMistakes(issues: readonly DetectedIssue[]): Record<string, number> {
  const seen = new Set<string>();
  const counts: Record<string, number> = {};
  for (const issue of issues) {
    const key = `${issue.mistake_code}#${issue.rep_no}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts[issue.mistake_code] = (counts[issue.mistake_code] ?? 0) + 1;
  }
  return counts;
}

function stepReplayFrames(
  session: PoseSession,
  frames: readonly PoseFrame[],
  holdTimer: HoldTimer | null,
): number {
  let partialReps = 0;
  let prevPartial: string | null = null;
  for (const frame of frames) {
    const frameResult = session.processFrame(frame);
    if (prevPartial === null && frameResult.partial_mistake_code !== null) partialReps += 1;
    prevPartial = frameResult.partial_mistake_code;
    holdTimer?.update(frame.t_ms, frameResult.is_body_visible && frameResult.phase === 'hold');
  }
  return partialReps;
}

/** Chạy chuỗi C4 đã kiểm qua đúng `createPoseSession` với cấu hình `profile` (`v3` hoặc `legacy`). */
export function runReplay(
  sequence: ParsedLandmarkSequence,
  rules: PoseRulesFile = POSE_RULES,
  profile: EngineProfile = 'v3',
): ReplayRunResult {
  const lastFrame = sequence.frames.at(-1);
  if (lastFrame === undefined) {
    throw new ReplayInputError('frames', 'phải có ít nhất 1 khung');
  }
  const rule = resolveRule(rules, sequence.meta.exercise_slug);
  const session = createPoseSession(buildSessionOptions(rule, profile, rules.min_visibility));
  const holdTimer = rule.mode === 'isometric' ? createHoldTimer() : null;
  const partialReps = stepReplayFrames(session, sequence.frames, holdTimer);

  return {
    result: session.finish(lastFrame.t_ms),
    meta: sequence.meta,
    profile,
    partial_reps: partialReps,
    hold_ms: holdTimer === null ? null : Math.round(holdTimer.getHoldMs()),
  };
}

/** Chuyển kết quả replay sang định dạng C5 `sw-replay/v1` gồm đúng 13 key theo hợp đồng. */
export function toReplayPrediction(run: ReplayRunResult, options: ReplayPredictionOptions): ReplayPrediction {
  const appVersion = options.appVersion ?? appJson.expo.version;
  return {
    schema: REPLAY_SCHEMA,
    sequence_id: run.meta.sequence_id,
    exercise_slug: run.meta.exercise_slug,
    engine: 'ts',
    engine_version: `${appVersion}+${run.profile}`,
    rules_sha256: options.rulesSha256,
    rep_count: run.result.rep_count,
    rep_events: run.result.rep_events,
    evaluated_frames: run.result.evaluated_frames,
    mistake_counts: countMistakes(run.result.issues),
    count_unit: 'issues',
    partial_reps: run.partial_reps,
    hold_ms: run.hold_ms,
  };
}

/**
 * Bộ lập lịch lời nhắc thuần cho màn AI chỉnh tư thế (spec fe-ai-trainer-ux-v3 §2.3).
 * Quyết định banner một lỗi, lời nói sửa lỗi kèm thời gian chờ, đọc số rep và đếm ngược theo `t_ms`,
 * không phụ thuộc React, `expo-speech` hay `Date.now`.
 */
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { Severity } from '@/types/pose';

import { BANNER_MIN_MS, SPEECH_COOLDOWN_MS } from '../constants';
import { mistakeTitle } from '../ViolationBanner';

export type CueFrame = {
  t_ms: number;
  stage: 'aligning' | 'tracking';
  seconds_left: number | null;
  violations: readonly { mistake_code: string; severity: Severity }[];
  partial_code: string | null;
  completed_rep_count: number | null;
};

export type SpeechCue = {
  text: string;
  interrupt: boolean;
  kind: 'mistake' | 'rep' | 'countdown';
};

export type CueOutput = {
  banner_code: string | null;
  speech: SpeechCue[];
};

export type CueScheduler = {
  next(frame: CueFrame): CueOutput;
  speechEnded(t_ms: number): CueOutput;
  reset(): void;
};

type Candidate = {
  code: string;
  severity: Severity;
  priority: number;
};

type BannerState = {
  code: string;
  priority: number;
  shownAtMs: number;
};

type SchedulerContext = {
  mistakes: readonly ExerciseMistake[];
  banner: BannerState | null;
  lastSpokenMs: Map<string, number>;
  isSpeaking: boolean;
  queuedRepCount: number | null;
  spokenCountdown: Set<number>;
  hasSpokenStart: boolean;
};

const SEVERITY_PRIORITY: Record<Severity, number> = {
  info: 1,
  warning: 2,
  critical: 3,
};

const COUNTDOWN_START_TEXT = 'Bắt đầu';

function upsertCandidate(list: Candidate[], code: string, severity: Severity): void {
  const priority = SEVERITY_PRIORITY[severity];
  const existing = list.find((item) => item.code === code);
  if (!existing) {
    list.push({ code, severity, priority });
    return;
  }
  if (priority > existing.priority) {
    existing.severity = severity;
    existing.priority = priority;
  }
}

function collectCandidates(frame: CueFrame): Candidate[] {
  const candidates: Candidate[] = [];
  for (const violation of frame.violations) {
    upsertCandidate(candidates, violation.mistake_code, violation.severity);
  }
  if (frame.partial_code !== null) {
    upsertCandidate(candidates, frame.partial_code, 'info');
  }
  return candidates;
}

function pickBestCandidate(candidates: readonly Candidate[]): Candidate | null {
  let best: Candidate | null = null;
  for (const candidate of candidates) {
    if (best === null || candidate.priority > best.priority) {
      best = candidate;
    }
  }
  return best;
}

function setBanner(ctx: SchedulerContext, candidate: Candidate, tMs: number): Candidate {
  ctx.banner = { code: candidate.code, priority: candidate.priority, shownAtMs: tMs };
  return candidate;
}

function updateBannerBeforeMin(
  ctx: SchedulerContext,
  current: BannerState,
  best: Candidate | null,
  tMs: number,
): Candidate | null {
  if (best === null || best.priority <= current.priority) return null;
  if (best.code === current.code) {
    current.priority = best.priority;
    return null;
  }
  return setBanner(ctx, best, tMs);
}

function updateBanner(ctx: SchedulerContext, frame: CueFrame): Candidate | null {
  const candidates = collectCandidates(frame);
  const best = pickBestCandidate(candidates);
  const current = ctx.banner;

  if (current === null) {
    return best !== null ? setBanner(ctx, best, frame.t_ms) : null;
  }

  const isMinElapsed = frame.t_ms - current.shownAtMs >= BANNER_MIN_MS;
  if (!isMinElapsed) {
    return updateBannerBeforeMin(ctx, current, best, frame.t_ms);
  }

  const activeCurrent = candidates.find((item) => item.code === current.code) ?? null;
  if (activeCurrent !== null && (best === null || activeCurrent.priority >= best.priority)) {
    current.priority = activeCurrent.priority;
    return null;
  }

  if (best === null) {
    ctx.banner = null;
    return null;
  }
  return setBanner(ctx, best, frame.t_ms);
}

function mistakeSpeechText(code: string, mistakes: readonly ExerciseMistake[]): string {
  const cue = mistakes.find((mistake) => mistake.code === code)?.correction_cue?.trim();
  return cue && cue.length > 0 ? cue : mistakeTitle(code, mistakes);
}

function isCooldownReady(lastSpokenMs: ReadonlyMap<string, number>, code: string, tMs: number): boolean {
  const lastMs = lastSpokenMs.get(code);
  return lastMs === undefined || tMs - lastMs >= SPEECH_COOLDOWN_MS;
}

function maybeSpeakMistake(
  ctx: SchedulerContext,
  newlyShown: Candidate | null,
  tMs: number,
): SpeechCue | null {
  if (newlyShown === null) return null;
  if (!isCooldownReady(ctx.lastSpokenMs, newlyShown.code, tMs)) return null;

  const isCritical = newlyShown.severity === 'critical';
  if (!isCritical && ctx.isSpeaking) return null;

  ctx.lastSpokenMs.set(newlyShown.code, tMs);
  ctx.isSpeaking = true;
  return {
    kind: 'mistake',
    text: mistakeSpeechText(newlyShown.code, ctx.mistakes),
    interrupt: isCritical,
  };
}

function maybeSpeakRep(ctx: SchedulerContext, completedRepCount: number | null): SpeechCue | null {
  if (completedRepCount === null) return null;
  if (ctx.isSpeaking) {
    ctx.queuedRepCount = completedRepCount;
    return null;
  }
  ctx.isSpeaking = true;
  return { kind: 'rep', text: String(completedRepCount), interrupt: false };
}

function isCountdownNumber(secondsLeft: number | null): secondsLeft is 1 | 2 | 3 {
  return secondsLeft === 1 || secondsLeft === 2 || secondsLeft === 3;
}

function handleAligning(ctx: SchedulerContext, frame: CueFrame): CueOutput {
  ctx.banner = null;
  // Khi người ra khỏi khung (`seconds_left === null`), đếm ngược đặt lại nên cho phép đọc lại 3/2/1 ở lần căn sau.
  if (frame.seconds_left === null) {
    ctx.spokenCountdown.clear();
    return { banner_code: null, speech: [] };
  }
  if (!isCountdownNumber(frame.seconds_left) || ctx.spokenCountdown.has(frame.seconds_left)) {
    return { banner_code: null, speech: [] };
  }
  ctx.spokenCountdown.add(frame.seconds_left);
  ctx.isSpeaking = true;
  return {
    banner_code: null,
    speech: [{ kind: 'countdown', text: String(frame.seconds_left), interrupt: true }],
  };
}

function maybeSpeakStart(ctx: SchedulerContext): SpeechCue | null {
  if (ctx.spokenCountdown.size === 0 || ctx.hasSpokenStart) return null;
  ctx.hasSpokenStart = true;
  ctx.isSpeaking = true;
  return { kind: 'countdown', text: COUNTDOWN_START_TEXT, interrupt: true };
}

function handleTracking(ctx: SchedulerContext, frame: CueFrame): CueOutput {
  const speech: SpeechCue[] = [];
  const startCue = maybeSpeakStart(ctx);
  if (startCue !== null) speech.push(startCue);

  const newlyShown = updateBanner(ctx, frame);
  const mistakeCue = maybeSpeakMistake(ctx, newlyShown, frame.t_ms);
  if (mistakeCue !== null) speech.push(mistakeCue);

  const repCue = maybeSpeakRep(ctx, frame.completed_rep_count);
  if (repCue !== null) speech.push(repCue);

  return { banner_code: ctx.banner?.code ?? null, speech };
}

function handleSpeechEnded(ctx: SchedulerContext): CueOutput {
  ctx.isSpeaking = false;
  if (ctx.queuedRepCount === null) {
    return { banner_code: ctx.banner?.code ?? null, speech: [] };
  }
  const repCount = ctx.queuedRepCount;
  ctx.queuedRepCount = null;
  ctx.isSpeaking = true;
  return {
    banner_code: ctx.banner?.code ?? null,
    speech: [{ kind: 'rep', text: String(repCount), interrupt: false }],
  };
}

function resetContext(ctx: SchedulerContext): void {
  ctx.banner = null;
  ctx.lastSpokenMs.clear();
  ctx.isSpeaking = false;
  ctx.queuedRepCount = null;
  ctx.spokenCountdown.clear();
  ctx.hasSpokenStart = false;
}

/** Tạo bộ lập lịch lời nhắc thuần (không React/TTS/Date.now) cho một bài tập. */
export function createCueScheduler(mistakes: readonly ExerciseMistake[]): CueScheduler {
  const ctx: SchedulerContext = {
    mistakes,
    banner: null,
    lastSpokenMs: new Map(),
    isSpeaking: false,
    queuedRepCount: null,
    spokenCountdown: new Set(),
    hasSpokenStart: false,
  };

  return {
    next: (frame) => (frame.stage === 'aligning' ? handleAligning(ctx, frame) : handleTracking(ctx, frame)),
    speechEnded: () => handleSpeechEnded(ctx),
    reset: () => resetContext(ctx),
  };
}

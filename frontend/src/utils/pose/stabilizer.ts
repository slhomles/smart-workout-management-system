/**
 * Bộ ổn định tín hiệu pose phía client (spec fe-pose-stabilizer §2.2):
 * lọc Median + EMA, reset khi mất dấu, giữ bên có hysteresis, cache theo từng khung hình,
 * debounce vi phạm theo thời gian (bỏ qua khi khung thưa) và lọc rep nhiễu.
 * Đồng bộ thuật toán từ `ai-services/app/video_worker/stabilizer.py`, dùng `tMs` tất định.
 */
import type { JointMeasurement, JointTriple, Landmark, PoseViolation, RepEvent, Side } from '@/types/pose';

import { measureJointOnSide, pickSide, sideVisibilityScore } from './landmarks';

export type StabilizerConfig = {
  medianWindow: number;
  emaAlpha: number;
  maxGapMs: number;
  sideSwitchMargin: number;
  sideSwitchFrames: number;
  minRepMs: number;
  minViolationMs: number;
};

export const DEFAULT_STABILIZER_CONFIG: Readonly<StabilizerConfig> = Object.freeze({
  medianWindow: 3,
  emaAlpha: 0.45,
  maxGapMs: 500,
  sideSwitchMargin: 0.15,
  sideSwitchFrames: 3,
  minRepMs: 400,
  minViolationMs: 150,
});

export type StabilizedMeasureInput = {
  tMs: number;
  minVisibility: number;
  use3d?: boolean;
};

export type PoseStabilizer = {
  measureJoint(
    landmarks: readonly Landmark[],
    joint: JointTriple,
    input: StabilizedMeasureInput,
  ): JointMeasurement | null;
  debounceViolations(violations: readonly PoseViolation[], tMs: number): PoseViolation[];
  filterReps(reps: readonly RepEvent[]): RepEvent[];
  reset(): void;
};

type CachedMeasurement = {
  tMs: number;
  result: JointMeasurement | null;
};

type StabilizerState = {
  cfg: StabilizerConfig;
  sides: Map<string, SideHysteresis>;
  filters: Map<string, AngleFilter>;
  lastMeasured: Map<string, CachedMeasurement>;
  violationStarts: Map<string, number>;
  prevFrameMs: number | null;
};

// Khử sai số dấu phẩy động IEEE-754 ở biên chênh lệch visibility (vd 0.95 - 0.8 = 0.1499999999999999).
const SCORE_EPSILON = 1e-12;

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampMinOne(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

function resolveConfig(config?: Partial<StabilizerConfig>): StabilizerConfig {
  const merged: StabilizerConfig = { ...DEFAULT_STABILIZER_CONFIG, ...config };
  const isValidAlpha = Number.isFinite(merged.emaAlpha) && merged.emaAlpha > 0 && merged.emaAlpha <= 1;
  if (!isValidAlpha) {
    throw new RangeError(`emaAlpha phải thuộc (0, 1], nhận ${merged.emaAlpha}`);
  }
  return {
    ...merged,
    medianWindow: clampMinOne(merged.medianWindow),
    sideSwitchFrames: clampMinOne(merged.sideSwitchFrames),
  };
}

/** Lọc trượt trung vị (chặn spike 1 khung) nối tiếp EMA (giảm rung Gaussian). */
class AngleFilter {
  private readonly buffer: number[] = [];
  private ema: number | null = null;
  private lastT: number | null = null;

  constructor(
    private readonly windowSize: number,
    private readonly alpha: number,
    private readonly maxGapMs: number,
  ) {}

  update(tMs: number, rawDeg: number): number {
    // Khoảng trống >= maxGapMs reset bộ lọc ngay để không kéo trễ góc sau lúc mất dấu (spec §2.2).
    if (this.lastT !== null && tMs - this.lastT >= this.maxGapMs) {
      this.buffer.length = 0;
      this.ema = null;
    }
    this.lastT = tMs;
    this.buffer.push(rawDeg);
    if (this.buffer.length > this.windowSize) {
      this.buffer.shift();
    }
    const sorted = [...this.buffer].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? rawDeg;
    const nextEma = this.ema === null ? median : this.alpha * median + (1 - this.alpha) * this.ema;
    this.ema = nextEma;
    return roundTo2(nextEma);
  }
}

/** Giữ ổn định bên trái/phải của một khớp khi hai bên có độ tin cậy xấp xỉ nhau. */
class SideHysteresis {
  private current: Side | null = null;
  private challengerStreak = 0;

  constructor(
    private readonly margin: number,
    private readonly holdFrames: number,
  ) {}

  private switchTo(side: Side): Side {
    this.current = side;
    this.challengerStreak = 0;
    return side;
  }

  private stepChallenger(current: Side, best: Side, delta: number | null): Side {
    const hasMargin = delta !== null && delta + SCORE_EPSILON >= this.margin;
    if (!hasMargin) {
      this.challengerStreak = 0;
      return current;
    }
    this.challengerStreak += 1;
    if (this.challengerStreak >= this.holdFrames) {
      return this.switchTo(best);
    }
    return current;
  }

  pick(landmarks: readonly Landmark[], joint: JointTriple, minVisibility: number): Side | null {
    const best = pickSide(landmarks, joint, minVisibility);
    if (best === null) return null;
    if (this.current === null || this.current === best) return this.switchTo(best);
    const currentScore = sideVisibilityScore(landmarks, joint, this.current);
    if (currentScore === null || currentScore < minVisibility) return this.switchTo(best);
    const bestScore = sideVisibilityScore(landmarks, joint, best);
    const delta = bestScore === null ? null : bestScore - currentScore;
    return this.stepChallenger(this.current, best, delta);
  }
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const created = create();
  map.set(key, created);
  return created;
}

function measureWithState(
  state: StabilizerState,
  landmarks: readonly Landmark[],
  joint: JointTriple,
  input: StabilizedMeasureInput,
): JointMeasurement | null {
  const key = joint.join('-');
  const cached = state.lastMeasured.get(key);
  if (cached !== undefined && cached.tMs === input.tMs) return cached.result;

  const { cfg } = state;
  const selector = getOrCreate(state.sides, key, () => new SideHysteresis(cfg.sideSwitchMargin, cfg.sideSwitchFrames));
  const side = selector.pick(landmarks, joint, input.minVisibility);
  if (side === null) {
    state.lastMeasured.set(key, { tMs: input.tMs, result: null });
    return null;
  }

  const measured = measureJointOnSide(landmarks, joint, side, { use3d: input.use3d });
  if (measured === null) {
    state.lastMeasured.set(key, { tMs: input.tMs, result: null });
    return null;
  }

  const filter = getOrCreate(state.filters, key, () => new AngleFilter(cfg.medianWindow, cfg.emaAlpha, cfg.maxGapMs));
  const result: JointMeasurement = { side, angle_deg: filter.update(input.tMs, measured.angle_deg) };
  state.lastMeasured.set(key, { tMs: input.tMs, result });
  return result;
}

function debounceViolationsWithState(
  state: StabilizerState,
  violations: readonly PoseViolation[],
  tMs: number,
): PoseViolation[] {
  const dt = state.prevFrameMs === null ? 0 : tMs - state.prevFrameMs;
  const activeCodes = new Set(violations.map((v) => v.mistake_code));

  for (const code of state.violationStarts.keys()) {
    if (!activeCodes.has(code)) {
      state.violationStarts.delete(code);
    }
  }
  for (const code of activeCodes) {
    if (!state.violationStarts.has(code)) {
      state.violationStarts.set(code, tMs);
    }
  }
  state.prevFrameMs = tMs;

  // Luồng khung thưa (<= 2fps, dt >= maxGapMs) trả ngay vi phạm của khung để tương thích test/luồng thưa (spec §2.2).
  const isSparseFrame = dt >= state.cfg.maxGapMs;
  if (isSparseFrame) return [...violations];
  return violations.filter((v) => {
    const startedAt = state.violationStarts.get(v.mistake_code);
    return startedAt !== undefined && tMs - startedAt >= state.cfg.minViolationMs;
  });
}

function filterRepsWithState(state: StabilizerState, reps: readonly RepEvent[]): RepEvent[] {
  const kept: RepEvent[] = [];
  for (const rep of reps) {
    const activeMs = rep.eccentric_ms + rep.pause_bottom_ms + rep.concentric_ms;
    if (activeMs < state.cfg.minRepMs) continue;
    kept.push({ ...rep, rep_no: kept.length + 1 });
  }
  return kept;
}

/** Tạo bộ ổn định tín hiệu pose tất định theo `tMs` (không dùng đồng hồ hệ thống). */
export function createPoseStabilizer(config?: Partial<StabilizerConfig>): PoseStabilizer {
  const state: StabilizerState = {
    cfg: resolveConfig(config),
    sides: new Map(),
    filters: new Map(),
    lastMeasured: new Map(),
    violationStarts: new Map(),
    prevFrameMs: null,
  };

  return {
    measureJoint(landmarks, joint, input) {
      return measureWithState(state, landmarks, joint, input);
    },
    debounceViolations(violations, tMs) {
      return debounceViolationsWithState(state, violations, tMs);
    },
    filterReps(reps) {
      return filterRepsWithState(state, reps);
    },
    reset() {
      state.sides.clear();
      state.filters.clear();
      state.lastMeasured.clear();
      state.violationStarts.clear();
      state.prevFrameMs = null;
    },
  };
}

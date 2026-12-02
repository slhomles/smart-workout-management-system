/**
 * Bộ sinh chuỗi khung hình squat 30fps tất định cho stress test `createPoseSession` và `createTrainerEngine`
 * (spec fe-pose-stabilizer §5: FPST-12, FPST-13, FPST-14). Dùng PRNG có seed, không gọi `Math.random`.
 */
import type { PoseFrame } from '@/types/ai-trainer';

import { NOBODY, sq } from './fe-ai-trainer-pose-data';

export const STEP_30FPS_MS = 33;

const STAND_FRAMES = 10;
const DESCENT_FRAMES = 18;
const BOTTOM_FRAMES = 8;
const ASCENT_FRAMES = 18;
const TRAILING_STAND_FRAMES = 10;
export const FRAMES_PER_REP = STAND_FRAMES + DESCENT_FRAMES + BOTTOM_FRAMES + ASCENT_FRAMES;

const TOP_KNEE_DEG = 170;
const BOTTOM_KNEE_DEG = 85;
const TOP_HIP_DEG = 170;
const BOTTOM_HIP_DEG = 65;

/** PRNG tất định mulberry32 (tránh Math.random trong test). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mẫu phân phối chuẩn N(0, 1) tất định bằng biến đổi Box–Muller. */
export function nextGaussian(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(start: number, end: number, ratio: number): number {
  return start + (end - start) * ratio;
}

/** Góc gối và hông lý tưởng tại vị trí `frameInRep` trong một chu kỳ rep chuẩn. */
function squatAnglesInRep(frameInRep: number): { knee: number; hip: number } {
  if (frameInRep < STAND_FRAMES) {
    return { knee: TOP_KNEE_DEG, hip: TOP_HIP_DEG };
  }
  const descentEnd = STAND_FRAMES + DESCENT_FRAMES;
  if (frameInRep < descentEnd) {
    const ratio = (frameInRep - STAND_FRAMES + 1) / DESCENT_FRAMES;
    return { knee: lerp(TOP_KNEE_DEG, BOTTOM_KNEE_DEG, ratio), hip: lerp(TOP_HIP_DEG, BOTTOM_HIP_DEG, ratio) };
  }
  const bottomEnd = descentEnd + BOTTOM_FRAMES;
  if (frameInRep < bottomEnd) {
    return { knee: BOTTOM_KNEE_DEG, hip: BOTTOM_HIP_DEG };
  }
  const ratio = (frameInRep - bottomEnd + 1) / ASCENT_FRAMES;
  return { knee: lerp(BOTTOM_KNEE_DEG, TOP_KNEE_DEG, ratio), hip: lerp(BOTTOM_HIP_DEG, TOP_HIP_DEG, ratio) };
}

function baseSquatProfile(repCount: number): { knee: number; hip: number }[] {
  const samples: { knee: number; hip: number }[] = [];
  for (let rep = 0; rep < repCount; rep += 1) {
    for (let i = 0; i < FRAMES_PER_REP; i += 1) {
      samples.push(squatAnglesInRep(i));
    }
  }
  for (let i = 0; i < TRAILING_STAND_FRAMES; i += 1) {
    samples.push({ knee: TOP_KNEE_DEG, hip: TOP_HIP_DEG });
  }
  return samples;
}

export type NoisySquatSequence = {
  frames: PoseFrame[];
  stoppedAtMs: number;
  spikeIndices: readonly number[];
  fakeBackRoundingIndex: number;
};

/**
 * Chuỗi 5 rep squat 30fps cộng nhiễu Gaussian ±9°, 6 spike ±50° trên góc gối
 * và 1 khung gù lưng giả (hông = 30°) phục vụ FPST-12.
 */
export function buildNoisySquatSequence(seed = 20261212): NoisySquatSequence {
  const rng = createSeededRng(seed);
  const profile = baseSquatProfile(5);
  // 6 spike ±50° rời nhau (chọn ở đứng và giữa pha xuống/đáy để bản không ổn định bị lệch FSM).
  const spikes = new Map<number, number>([
    [STAND_FRAMES + 12, 50],
    [FRAMES_PER_REP + STAND_FRAMES + DESCENT_FRAMES + 3, 50],
    [2 * FRAMES_PER_REP + 4, -50],
    [2 * FRAMES_PER_REP + STAND_FRAMES + 12, 50],
    [3 * FRAMES_PER_REP + STAND_FRAMES + DESCENT_FRAMES + 4, 50],
    [4 * FRAMES_PER_REP + 5, -50],
  ]);
  const fakeBackRoundingIndex = FRAMES_PER_REP + STAND_FRAMES + DESCENT_FRAMES + 1;

  const frames = profile.map((sample, idx) => {
    const kneeNoise = clamp(nextGaussian(rng) * 3, -9, 9);
    const hipNoise = clamp(nextGaussian(rng) * 2, -6, 6);
    const spike = spikes.get(idx) ?? 0;
    const knee = clamp(sample.knee + kneeNoise + spike, 5, 179);
    const hip = idx === fakeBackRoundingIndex ? 30 : clamp(sample.hip + hipNoise, 50, 179);
    return sq(idx * STEP_30FPS_MS, knee, hip);
  });

  return {
    frames,
    stoppedAtMs: frames.length * STEP_30FPS_MS,
    spikeIndices: [...spikes.keys()],
    fakeBackRoundingIndex,
  };
}

export type DropoutSquatSequence = {
  frames: PoseFrame[];
  stoppedAtMs: number;
  droppedCount: number;
  roundingRepNo: number;
  roundingDurationMs: number;
};

/**
 * Chuỗi 4 rep squat 30fps có ~20% khung mất dấu (`NOBODY`) và 1 đoạn gù lưng thật
 * kéo dài >= 300ms trong pha eccentric/bottom của rep 2 phục vụ FPST-13.
 */
export function buildDropoutSquatSequence(seed = 20261213): DropoutSquatSequence {
  const rng = createSeededRng(seed);
  const profile = baseSquatProfile(4);
  const roundingRepNo = 2;
  // 11 khung liên tiếp = 330ms phủ cuối eccentric + bottom của rep 2.
  const roundingStart = (roundingRepNo - 1) * FRAMES_PER_REP + STAND_FRAMES + DESCENT_FRAMES - 4;
  const roundingEnd = roundingStart + 10;
  let droppedCount = 0;

  const frames = profile.map((sample, idx) => {
    const tMs = idx * STEP_30FPS_MS;
    const isDropped = rng() < 0.2;
    if (isDropped) {
      droppedCount += 1;
      return NOBODY(tMs);
    }
    const isRounding = idx >= roundingStart && idx <= roundingEnd;
    const hip = isRounding ? 30 : sample.hip;
    return sq(tMs, sample.knee, hip);
  });

  return {
    frames,
    stoppedAtMs: frames.length * STEP_30FPS_MS,
    droppedCount,
    roundingRepNo,
    roundingDurationMs: (roundingEnd - roundingStart) * STEP_30FPS_MS,
  };
}

/** Số khung 30fps cần để vượt ngưỡng căn chỉnh 3 giây (91 * 33ms = 3003ms). */
const ALIGN_30FPS_FRAMES = 92;

export type EngineSpikeSequence = {
  alignFrames: PoseFrame[];
  trackingFrames: PoseFrame[];
  repCount: number;
  stoppedAtMs: number;
  spikeIndices: readonly number[];
  fakeBackRoundingIndex: number;
};

/**
 * Chuỗi 30fps cho `createTrainerEngine` (FPST-14): căn chỉnh >= 3 giây, sau đó 3 rep squat sạch
 * cài xen các spike gối ±50° đơn khung và đúng 1 khung gù lưng giả (hông = 30°).
 */
export function buildEngineSpikeSequence(): EngineSpikeSequence {
  const repCount = 3;
  const alignFrames = Array.from({ length: ALIGN_30FPS_FRAMES }, (_, idx) =>
    sq(idx * STEP_30FPS_MS, TOP_KNEE_DEG, TOP_HIP_DEG),
  );
  const profile = baseSquatProfile(repCount);
  const spikes = new Map<number, number>([
    [4, -50],
    [STAND_FRAMES + 11, 50],
    [FRAMES_PER_REP + STAND_FRAMES + DESCENT_FRAMES + BOTTOM_FRAMES + 5, 50],
    [2 * FRAMES_PER_REP + 4, -50],
  ]);
  const fakeBackRoundingIndex = FRAMES_PER_REP + STAND_FRAMES + DESCENT_FRAMES + 1;

  const trackingFrames = profile.map((sample, idx) => {
    const tMs = (ALIGN_30FPS_FRAMES + idx) * STEP_30FPS_MS;
    const spike = spikes.get(idx) ?? 0;
    const knee = clamp(sample.knee + spike, 5, 179);
    const hip = idx === fakeBackRoundingIndex ? 30 : sample.hip;
    return sq(tMs, knee, hip);
  });

  return {
    alignFrames,
    trackingFrames,
    repCount,
    stoppedAtMs: (ALIGN_30FPS_FRAMES + trackingFrames.length) * STEP_30FPS_MS,
    spikeIndices: [...spikes.keys()],
    fakeBackRoundingIndex,
  };
}

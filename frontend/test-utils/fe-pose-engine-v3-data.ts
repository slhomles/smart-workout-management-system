/**
 * Dữ liệu tổng hợp dùng chung cho test module `fe-pose-engine-v3` (spec fe-pose-engine-v3 §2.1, §5).
 */
import type { PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, type ExerciseRule, type Landmark, type TiltAxis } from '@/utils/pose';

import { sq } from './fe-ai-trainer-pose-data';

const FRAME_SIZE = 1000;
const LANDMARK_COUNT = 33;
const HIDDEN_VISIBILITY = 0.1;
const VISIBLE_VISIBILITY = 0.9;
const HIP_POINT = { x: 0.5, y: 0.5 };
const SEGMENT_LENGTH = 0.2;
const RADIANS_PER_DEGREE = Math.PI / 180;

export type RawC4Landmark = [number, number, number, number];
export type RawC4Frame = { t_ms: number; landmarks: RawC4Landmark[] | null };
export type RawC4Sequence = {
  schema: string;
  sequence_id: string;
  exercise_slug: string;
  source: string;
  fps: number;
  width: number;
  height: number;
  layout: string;
  model_id: string | null;
  frames: RawC4Frame[];
  labels?: Record<string, unknown>;
  origin?: Record<string, unknown>;
};

export const TILT_MARGIN_CODE = 'GOBLET_TORSO_LEAN';

/** Rule test `segment_tilt` max 25°, margin 5° cho PENG-03. */
export const TILT_MARGIN_RULE: ExerciseRule = {
  source: 'test margin segment_tilt',
  view: 'side',
  rep: {
    joint: ['hip', 'knee', 'ankle'],
    start: 'extended',
    first_phase: 'eccentric',
    extended_deg: 160,
    flexed_deg: 100,
    partial_deg: 130,
    partial_mistake_code: null,
  },
  checks: [
    {
      type: 'segment_tilt',
      mistake_code: TILT_MARGIN_CODE,
      segment: ['hip', 'shoulder'],
      axis: 'vertical',
      min_deg: null,
      max_deg: 25,
      margin_deg: 5,
      phases: ['eccentric', 'bottom', 'concentric'],
      severity: 'warning',
    },
  ],
};

function emptyLandmarks(): Landmark[] {
  return Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, visibility: HIDDEN_VISIBILITY }));
}

function pointAt(origin: { x: number; y: number }, directionDeg: number): { x: number; y: number } {
  const radians = directionDeg * RADIANS_PER_DEGREE;
  return { x: origin.x + SEGMENT_LENGTH * Math.cos(radians), y: origin.y + SEGMENT_LENGTH * Math.sin(radians) };
}

function shoulderForTilt(tiltDeg: number, axis: TiltAxis): { x: number; y: number } {
  const radians = tiltDeg * RADIANS_PER_DEGREE;
  const dx = axis === 'vertical' ? SEGMENT_LENGTH * Math.sin(radians) : SEGMENT_LENGTH * Math.cos(radians);
  const dy = axis === 'vertical' ? -SEGMENT_LENGTH * Math.cos(radians) : -SEGMENT_LENGTH * Math.sin(radians);
  return { x: HIP_POINT.x + dx, y: HIP_POINT.y + dy };
}

/** Mảng 33 landmark có đoạn `hip -> shoulder` bên trái nghiêng đúng `tiltDeg` so với trục `axis`. */
export function tiltLandmarks(tiltDeg: number, axis: TiltAxis = 'vertical'): Landmark[] {
  const landmarks = emptyLandmarks();
  landmarks[LANDMARK_INDEX.hip.left] = { ...HIP_POINT, visibility: VISIBLE_VISIBILITY };
  landmarks[LANDMARK_INDEX.shoulder.left] = { ...shoulderForTilt(tiltDeg, axis), visibility: VISIBLE_VISIBILITY };
  return landmarks;
}

/** Khung squat nhìn ngang có góc gối `kneeDeg` và độ nghiêng thân `hip -> shoulder` đúng `tiltDeg` (so với trục dọc). */
export function sqWithTilt(tMs: number, kneeDeg: number, tiltDeg: number): PoseFrame {
  const landmarks = tiltLandmarks(tiltDeg, 'vertical');
  const kneePoint = pointAt(HIP_POINT, 0);
  landmarks[LANDMARK_INDEX.knee.left] = { ...kneePoint, visibility: VISIBLE_VISIBILITY };
  landmarks[LANDMARK_INDEX.ankle.left] = { ...pointAt(kneePoint, 180 - kneeDeg), visibility: VISIBLE_VISIBILITY };
  return { t_ms: tMs, landmarks, width: FRAME_SIZE, height: FRAME_SIZE };
}

/** Chuyển mảng `Landmark` sang định dạng tuple 4 số `[x, y, z, visibility]` của C4 `sw-landmarks/v1`. */
export function toC4Landmarks(landmarks: readonly Landmark[]): RawC4Landmark[] {
  return landmarks.map((lm) => [lm.x, lm.y, lm.z ?? 0, lm.visibility ?? 0]);
}

/** 33 landmark tư thế plank ngang chuẩn: vai-hông-cổ chân thẳng 180°, không võng/đẩy hông. */
export function plankC4Landmarks(): RawC4Landmark[] {
  const landmarks = emptyLandmarks();
  landmarks[LANDMARK_INDEX.shoulder.left] = { x: 0.2, y: 0.5, visibility: VISIBLE_VISIBILITY };
  landmarks[LANDMARK_INDEX.hip.left] = { x: 0.5, y: 0.5, visibility: VISIBLE_VISIBILITY };
  landmarks[LANDMARK_INDEX.ankle.left] = { x: 0.8, y: 0.5, visibility: VISIBLE_VISIBILITY };
  return toC4Landmarks(landmarks);
}

/** Bọc danh sách khung thành đối tượng C4 `sw-landmarks/v1` hợp lệ. */
export function buildC4Sequence(
  exerciseSlug: string,
  frames: RawC4Frame[],
  sequenceId: string = `ec3d_synth-${exerciseSlug}-test`,
): RawC4Sequence {
  return {
    schema: 'sw-landmarks/v1',
    sequence_id: sequenceId,
    exercise_slug: exerciseSlug,
    source: 'ec3d_synth',
    fps: 20,
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    layout: 'blazepose33',
    model_id: null,
    frames,
  };
}

type SquatSegment = { kneeDeg: number; hipDeg: number; count: number };

const SQUAT_STEP_MS = 50;

function appendSquatSegment(frames: RawC4Frame[], startMs: number, seg: SquatSegment): number {
  let tMs = startMs;
  for (let i = 0; i < seg.count; i += 1) {
    frames.push({ t_ms: tMs, landmarks: toC4Landmarks(sq(tMs, seg.kneeDeg, seg.hipDeg).landmarks) });
    tMs += SQUAT_STEP_MS;
  }
  return tMs;
}

function appendSquatRep(frames: RawC4Frame[], startMs: number, bottomHipDeg: number): number {
  const segments: SquatSegment[] = [
    { kneeDeg: 140, hipDeg: 120, count: 4 },
    { kneeDeg: 75, hipDeg: bottomHipDeg, count: 8 },
    { kneeDeg: 140, hipDeg: 120, count: 4 },
    { kneeDeg: 170, hipDeg: 170, count: 8 },
  ];
  return segments.reduce((tMs, seg) => appendSquatSegment(frames, tMs, seg), startMs);
}

function appendShallowSquatRep(frames: RawC4Frame[], startMs: number): number {
  const segments: SquatSegment[] = [
    { kneeDeg: 140, hipDeg: 120, count: 4 },
    { kneeDeg: 115, hipDeg: 120, count: 10 },
    { kneeDeg: 140, hipDeg: 120, count: 4 },
    { kneeDeg: 170, hipDeg: 170, count: 8 },
  ];
  return segments.reduce((tMs, seg) => appendSquatSegment(frames, tMs, seg), startMs);
}

/**
 * Dựng chuỗi squat C4 tổng hợp gồm `fullReps` rep đủ (rep thứ `roundedRepNo` cong lưng) và một rep nông ở cuối.
 * Mỗi pha kéo dài đủ khung (50 ms/khung) để bộ lọc Median+EMA và debounce 150 ms / minRepMs 400 ms đi qua ổn định.
 */
export function buildSquatC4Sequence(fullReps: number, roundedRepNo: number, sequenceId?: string): RawC4Sequence {
  const frames: RawC4Frame[] = [];
  let tMs = appendSquatSegment(frames, 0, { kneeDeg: 170, hipDeg: 170, count: 6 });
  for (let rep = 1; rep <= fullReps; rep += 1) {
    const bottomHipDeg = rep === roundedRepNo ? 25 : 100;
    tMs = appendSquatRep(frames, tMs, bottomHipDeg);
  }
  appendShallowSquatRep(frames, tMs);
  return buildC4Sequence('barbell-back-squat', frames, sequenceId);
}

/** Dựng chuỗi plank C4 tổng hợp có khoảng hở 2000 ms và một khung không thấy người (`landmarks: null`). */
export function buildPlankC4Sequence(sequenceId: string = 'ec3d_synth-plank-gap'): RawC4Sequence {
  const pose = plankC4Landmarks();
  const frames: RawC4Frame[] = [
    { t_ms: 0, landmarks: pose },
    { t_ms: 200, landmarks: pose },
    { t_ms: 400, landmarks: pose },
    { t_ms: 2400, landmarks: pose },
    { t_ms: 2600, landmarks: null },
    { t_ms: 2800, landmarks: pose },
    { t_ms: 3100, landmarks: pose },
  ];
  return buildC4Sequence('plank', frames, sequenceId);
}

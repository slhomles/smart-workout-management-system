/**
 * Dữ liệu tổng hợp dùng chung cho test module `fe-pose-engine-v3` (spec fe-pose-engine-v3 §2.1, §5).
 */
import type { PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, type ExerciseRule, type Landmark, type TiltAxis } from '@/utils/pose';

const FRAME_SIZE = 1000;
const LANDMARK_COUNT = 33;
const HIDDEN_VISIBILITY = 0.1;
const VISIBLE_VISIBILITY = 0.9;
const HIP_POINT = { x: 0.5, y: 0.5 };
const SEGMENT_LENGTH = 0.2;
const RADIANS_PER_DEGREE = Math.PI / 180;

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

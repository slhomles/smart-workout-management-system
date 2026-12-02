/**
 * Dữ liệu giả cho logic AI chỉnh tư thế (spec fe-ai-trainer §5 "Quy ước chung"): rule `TR`/`TR0`,
 * khung `sq(t, knee, hip)`, `NOBODY(t)`, chuỗi `SEQ` và một `PoseAnalysis` mẫu. Không phải ngưỡng thật.
 */
import type { PoseAnalysis, PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, toPixelLandmarks, type ExerciseRule, type JointName, type Landmark, type RepRule } from '@/utils/pose';

export const TR: ExerciseRule & { rep: RepRule } = {
  source: 'test',
  view: 'side',
  rep: {
    joint: ['hip', 'knee', 'ankle'],
    start: 'extended',
    first_phase: 'eccentric',
    extended_deg: 160,
    flexed_deg: 100,
    partial_deg: 130,
    partial_mistake_code: 'SQUAT_SHALLOW_DEPTH',
  },
  checks: [
    {
      mistake_code: 'SQUAT_BACK_ROUNDING',
      joint: ['shoulder', 'hip', 'knee'],
      min_deg: 40,
      max_deg: null,
      phases: ['eccentric', 'bottom', 'concentric'],
      severity: 'critical',
    },
  ],
};

export const TR0: ExerciseRule = { ...TR, checks: [] };

const FRAME_SIZE = 1000;
const LANDMARK_COUNT = 33;
const HIDDEN_VISIBILITY = 0.1;
const VISIBLE_VISIBILITY = 0.9;
// Hông đặt giữa khung, các đoạn dài 0,2 nên mọi toạ độ nằm trong [0,3; 0,7].
const HIP_POINT = { x: 0.5, y: 0.5 };
const SEGMENT_LENGTH = 0.2;
const RADIANS_PER_DEGREE = Math.PI / 180;

function pointAt(origin: { x: number; y: number }, directionDeg: number): { x: number; y: number } {
  const radians = directionDeg * RADIANS_PER_DEGREE;
  return { x: origin.x + SEGMENT_LENGTH * Math.cos(radians), y: origin.y + SEGMENT_LENGTH * Math.sin(radians) };
}

/**
 * Bốn khớp bên trái dựng hình học: đùi hông→gối hướng 0°, vai quay −hip° quanh hông (góc hông = hip),
 * cổ chân hướng 180° − knee quanh gối (góc gối = knee, vì gối→hông hướng 180°).
 */
function leftLeg(knee: number, hip: number): Record<'shoulder' | 'hip' | 'knee' | 'ankle', { x: number; y: number }> {
  const kneePoint = pointAt(HIP_POINT, 0);
  return {
    shoulder: pointAt(HIP_POINT, -hip),
    hip: HIP_POINT,
    knee: kneePoint,
    ankle: pointAt(kneePoint, 180 - knee),
  };
}

/** Khung squat nhìn ngang: chỉ vai, hông, gối, cổ chân trái thấy rõ (0,9), các landmark khác 0,1. */
export function sq(t: number, knee: number, hip: number): PoseFrame {
  const landmarks: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, visibility: HIDDEN_VISIBILITY }));
  const leg = leftLeg(knee, hip);
  for (const name of Object.keys(leg) as (keyof typeof leg)[]) {
    landmarks[LANDMARK_INDEX[name].left] = { ...leg[name], visibility: VISIBLE_VISIBILITY };
  }
  return { t_ms: t, landmarks, width: FRAME_SIZE, height: FRAME_SIZE };
}

export function NOBODY(t: number): PoseFrame {
  return { t_ms: t, landmarks: [], width: FRAME_SIZE, height: FRAME_SIZE };
}

export function px(frame: PoseFrame): Landmark[] {
  return toPixelLandmarks(frame.landmarks, frame.width, frame.height);
}

/** Bản sao khung với visibility của một khớp đổi (vd vai trái 0,3 ở AITR-02 a). */
export function withVisibility(frame: PoseFrame, joint: JointName, side: 'left' | 'right', visibility: number): PoseFrame {
  const index = LANDMARK_INDEX[joint][side];
  const landmarks = frame.landmarks.map((landmark, i) => (i === index ? { ...landmark, visibility } : landmark));
  return { ...frame, landmarks };
}

/** Bản sao khung với mọi landmark cùng một visibility (vd AITR-02 c). */
export function withAllVisibility(frame: PoseFrame, visibility: number): PoseFrame {
  return { ...frame, landmarks: frame.landmarks.map((landmark) => ({ ...landmark, visibility })) };
}

/** Bộ ba `(t, knee, hip)` của F1–F13 (spec §5 "Chuỗi SEQ"); F14 là `NOBODY(19000)`. */
export const SEQ_POINTS: readonly (readonly [number, number, number])[] = [
  [10000, 170, 170],
  [11000, 150, 170],
  [12000, 95, 170],
  [12500, 95, 170],
  [13000, 140, 170],
  [13500, 165, 170],
  [14500, 150, 35],
  [15500, 95, 30],
  [16000, 140, 50],
  [16500, 165, 170],
  [17000, 150, 170],
  [17500, 125, 170],
  [18500, 165, 170],
];

/** `SEQ[0]` là F1, …, `SEQ[13]` là F14. */
export const SEQ: readonly PoseFrame[] = [...SEQ_POINTS.map(([t, knee, hip]) => sq(t, knee, hip)), NOBODY(19000)];

/** Khung Fn theo số thứ tự của spec (1–14). */
export function seqFrame(n: number): PoseFrame {
  const frame = SEQ[n - 1];
  if (frame === undefined) throw new RangeError(`SEQ chỉ có F1–F${SEQ.length}, nhận F${n}`);
  return frame;
}

/** `PoseAnalysis` hợp lệ theo ví dụ `PoseAnalysisResponse` của backend, ghi đè từng field khi cần. */
export function makePoseAnalysis(overrides: Partial<PoseAnalysis> = {}): PoseAnalysis {
  return {
    id: '3f1c2a8e-5b7d-4e2a-9c1f-0a6b8d4e2f10',
    set_id: 1,
    session_id: '9a4e7c21-3d5b-4f8a-b6c2-1e0d9f7a5b34',
    exercise_id: 15,
    exercise_name: 'Squat với tạ đòn',
    mode: 'realtime_edge',
    model_name: 'mediapipe_blazepose',
    model_version: '0.10.14',
    overall_score: null,
    correct_form_pct: 76,
    detected_rep_count: 8,
    feedback_summary: null,
    keypoints_media_id: null,
    video_job_status: null,
    result_video_media_id: null,
    issue_count: 0,
    critical_issue_count: 0,
    analyzed_at: '2026-11-26T03:20:41Z',
    created_at: '2026-11-26T03:20:42Z',
    issues: [],
    ...overrides,
  };
}

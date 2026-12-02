import fs from 'fs';
import path from 'path';

import { isBodyInFrame } from '@/screens/ai-trainer/alignment';
import { evaluateFraming, type FrameSize } from '@/screens/ai-trainer/framing';
import { createPoseSession } from '@/screens/ai-trainer/pose-session';
import type { PoseFrame } from '@/types/ai-trainer';
import {
  AI_RULE_SLUGS,
  canUseAiTrainer,
  checkPose,
  evaluateChecks,
  getPoseRules,
  hasAiRules,
  LANDMARK_INDEX,
  measureKneeValgus,
  measureSegmentTilt,
  measureXAlignment,
  POSE_RULES,
  PoseRulesError,
  validatePoseRules,
  type ExerciseRule,
  type FormCheck,
  type JointName,
  type Landmark,
  type PoseFrameContext,
  type Side,
  type TiltAxis,
} from '@/utils/pose';

type JsonObject = Record<string, unknown>;
type Mutation = (file: JsonObject) => unknown;

const PLANK = 'exercises.plank';
const OHP = 'exercises.overhead-press';
const GOBLET = 'exercises.goblet-squat';
const PUSHUP = 'exercises.push-up';

// Fixture v1 tối giản: không có `mode`, không có `type` (spec fe-pose-rules-v2 §5 FPRV-04).
const MINIMAL_V1_FIXTURE: JsonObject = {
  version: 1,
  min_visibility: 0.5,
  exercises: {
    'push-up': {
      source: 'dữ liệu test v1',
      view: 'side',
      rep: {
        joint: ['shoulder', 'elbow', 'wrist'],
        start: 'extended',
        first_phase: 'eccentric',
        extended_deg: 160,
        flexed_deg: 90,
        partial_deg: 120,
        partial_mistake_code: 'PUSHUP_PARTIAL_ROM',
      },
      checks: [
        {
          mistake_code: 'PUSHUP_HIP_SAG',
          joint: ['shoulder', 'hip', 'ankle'],
          min_deg: 160,
          max_deg: null,
          phases: ['eccentric', 'bottom', 'concentric', 'top'],
          severity: 'warning',
        },
      ],
    },
    'walking-lunge': {
      source: 'dữ liệu test v1 không có checks',
      view: 'side',
      rep: {
        joint: ['hip', 'knee', 'ankle'],
        start: 'extended',
        first_phase: 'eccentric',
        extended_deg: 165,
        flexed_deg: 95,
        partial_deg: 130,
        partial_mistake_code: null,
      },
      checks: [],
    },
  },
};

// Fixture v2 hợp lệ phủ đủ 4 kiểu check và cả 2 mode (`reps` & `isometric`).
const V2_FIXTURE: JsonObject = {
  version: 1,
  min_visibility: 0.5,
  exercises: {
    'push-up': {
      source: 'dữ liệu test v1 trong v2',
      view: 'side',
      mode: 'reps',
      rep: {
        joint: ['shoulder', 'elbow', 'wrist'],
        start: 'extended',
        first_phase: 'eccentric',
        extended_deg: 160,
        flexed_deg: 90,
        partial_deg: 120,
        partial_mistake_code: 'PUSHUP_PARTIAL_ROM',
      },
      checks: [
        {
          type: 'joint_angle',
          mistake_code: 'PUSHUP_HIP_SAG',
          joint: ['shoulder', 'hip', 'ankle'],
          min_deg: 160,
          max_deg: null,
          phases: ['eccentric', 'bottom', 'concentric', 'top'],
          severity: 'warning',
        },
      ],
    },
    plank: {
      source: 'dữ liệu test isometric',
      view: 'side',
      mode: 'isometric',
      rep: null,
      hold_joint: ['shoulder', 'hip', 'ankle'],
      checks: [
        {
          mistake_code: 'PLANK_HIP_SAG',
          joint: ['shoulder', 'hip', 'ankle'],
          min_deg: 160,
          max_deg: null,
          phases: ['hold'],
          severity: 'warning',
        },
        {
          type: 'segment_tilt',
          mistake_code: 'PLANK_HIP_PIKE',
          segment: ['shoulder', 'hip'],
          axis: 'horizontal',
          min_deg: null,
          max_deg: 25,
          phases: ['hold'],
          severity: 'warning',
        },
      ],
    },
    'overhead-press': {
      source: 'dữ liệu test x_alignment',
      view: 'side',
      rep: {
        joint: ['shoulder', 'elbow', 'wrist'],
        start: 'flexed',
        first_phase: 'concentric',
        extended_deg: 160,
        flexed_deg: 80,
        partial_deg: 120,
        partial_mistake_code: null,
      },
      checks: [
        {
          type: 'x_alignment',
          mistake_code: 'OHP_BAR_FORWARD',
          points: ['wrist', 'shoulder'],
          max_ratio: 0.4,
          phases: ['concentric', 'top'],
          severity: 'warning',
        },
      ],
    },
    'goblet-squat': {
      source: 'dữ liệu test knee_valgus và segment_tilt dọc',
      view: 'front',
      rep: {
        joint: ['hip', 'knee', 'ankle'],
        start: 'extended',
        first_phase: 'eccentric',
        extended_deg: 160,
        flexed_deg: 90,
        partial_deg: 130,
        partial_mistake_code: null,
      },
      checks: [
        {
          type: 'knee_valgus',
          mistake_code: 'SQUAT_KNEE_VALGUS',
          min_ratio: 0.7,
          phases: ['eccentric', 'bottom', 'concentric'],
          severity: 'critical',
        },
        {
          type: 'segment_tilt',
          mistake_code: 'GOBLET_TORSO_LEAN',
          segment: ['hip', 'shoulder'],
          axis: 'vertical',
          min_deg: 0,
          max_deg: 45,
          phases: ['eccentric', 'bottom', 'concentric'],
          severity: 'warning',
        },
      ],
    },
  },
};

function clone(obj: JsonObject): JsonObject {
  return JSON.parse(JSON.stringify(obj)) as JsonObject;
}

function getExercise(file: JsonObject, slug: string): JsonObject {
  const exercises = file.exercises as Record<string, JsonObject>;
  const exercise = exercises[slug];
  if (exercise === undefined) throw new Error(`fixture thiếu bài ${slug}`);
  return exercise;
}

function getCheck(file: JsonObject, slug: string, index: number): JsonObject {
  const checks = getExercise(file, slug).checks as JsonObject[];
  const check = checks[index];
  if (check === undefined) throw new Error(`fixture thiếu ${slug}.checks.${index}`);
  return check;
}

function setExercise(slug: string, field: string, value: unknown): Mutation {
  return (file) => {
    getExercise(file, slug)[field] = value;
    return file;
  };
}

function deleteExerciseField(slug: string, field: string): Mutation {
  return (file) => {
    delete getExercise(file, slug)[field];
    return file;
  };
}

function setCheck(slug: string, index: number, fields: JsonObject): Mutation {
  return (file) => {
    Object.assign(getCheck(file, slug, index), fields);
    return file;
  };
}

function deleteCheckField(slug: string, index: number, field: string): Mutation {
  return (file) => {
    delete getCheck(file, slug, index)[field];
    return file;
  };
}

function captureError(raw: unknown): unknown {
  try {
    validatePoseRules(raw);
  } catch (error) {
    return error;
  }
  return null;
}

describe('validatePoseRules: tương thích ngược v1 & dữ liệu v2 hợp lệ (spec fe-pose-rules-v2 §5)', () => {
  it('FPRV-04 JSON v1 tối giản (không có mode, không có type) validate hợp lệ và không biến đổi đầu vào', () => {
    const raw = clone(MINIMAL_V1_FIXTURE);
    const snapshot = clone(MINIMAL_V1_FIXTURE);

    const validated = validatePoseRules(raw);

    expect(validated).toBe(raw);
    expect(validated).toEqual(snapshot);
    expect(validated.exercises['push-up']?.mode).toBeUndefined();
    expect(validated.exercises['push-up']?.checks[0]?.type).toBeUndefined();
  });

  it('FPRV-04 JSON v2 hợp lệ với đủ 4 kiểu check và chế độ isometric trả về chính đối tượng gốc', () => {
    const raw = clone(V2_FIXTURE);
    const snapshot = clone(V2_FIXTURE);

    const validated = validatePoseRules(raw);

    expect(validated).toBe(raw);
    expect(validated).toEqual(snapshot);
  });

  it('FPRV-04 biên hợp lệ: isometric bỏ qua rep, reps bỏ qua hold_joint, các cận mép khoảng được nhận', () => {
    const raw = clone(V2_FIXTURE);
    delete getExercise(raw, 'plank').rep;
    getExercise(raw, 'push-up').hold_joint = ['not', 'validated'];
    Object.assign(getCheck(raw, 'plank', 1), { joint: 'ignored', min_deg: 0, max_deg: 90 });
    Object.assign(getCheck(raw, 'overhead-press', 0), { max_ratio: 5 });
    Object.assign(getCheck(raw, 'goblet-squat', 0), { min_ratio: 2 });

    expect(validatePoseRules(raw)).toBe(raw);
  });
});

type InvalidV2Case = { label: string; path: string; build: Mutation };

const INVALID_V2_CASES: InvalidV2Case[] = [
  // segment_tilt
  { label: 'segment_tilt axis lạ', path: `${PLANK}.checks.1.axis`, build: setCheck('plank', 1, { axis: 'diagonal' }) },
  { label: 'segment_tilt axis null', path: `${PLANK}.checks.1.axis`, build: setCheck('plank', 1, { axis: null }) },
  { label: 'segment_tilt thiếu axis', path: `${PLANK}.checks.1.axis`, build: deleteCheckField('plank', 1, 'axis') },
  { label: 'segment_tilt segment 1 khớp', path: `${PLANK}.checks.1.segment`, build: setCheck('plank', 1, { segment: ['shoulder'] }) },
  {
    label: 'segment_tilt segment 3 khớp',
    path: `${PLANK}.checks.1.segment`,
    build: setCheck('plank', 1, { segment: ['shoulder', 'hip', 'ankle'] }),
  },
  {
    label: 'segment_tilt segment khớp lạ',
    path: `${PLANK}.checks.1.segment`,
    build: setCheck('plank', 1, { segment: ['shoulder', 'neck'] }),
  },
  { label: 'segment_tilt max_deg > 90', path: `${PLANK}.checks.1.max_deg`, build: setCheck('plank', 1, { max_deg: 91 }) },
  { label: 'segment_tilt min_deg < 0', path: `${PLANK}.checks.1.min_deg`, build: setCheck('plank', 1, { min_deg: -1 }) },
  {
    label: 'segment_tilt min_deg > max_deg',
    path: `${PLANK}.checks.1.min_deg`,
    build: setCheck('plank', 1, { min_deg: 50, max_deg: 30 }),
  },
  {
    label: 'segment_tilt min_deg và max_deg cùng null',
    path: `${PLANK}.checks.1`,
    build: setCheck('plank', 1, { min_deg: null, max_deg: null }),
  },
  { label: 'segment_tilt thiếu min_deg', path: `${PLANK}.checks.1.min_deg`, build: deleteCheckField('plank', 1, 'min_deg') },
  { label: 'check type lạ', path: `${PLANK}.checks.1.type`, build: setCheck('plank', 1, { type: 'distance' }) },
  { label: 'check type null', path: `${PLANK}.checks.1.type`, build: setCheck('plank', 1, { type: null }) },

  // x_alignment
  { label: 'x_alignment max_ratio = 0', path: `${OHP}.checks.0.max_ratio`, build: setCheck('overhead-press', 0, { max_ratio: 0 }) },
  { label: 'x_alignment max_ratio âm', path: `${OHP}.checks.0.max_ratio`, build: setCheck('overhead-press', 0, { max_ratio: -0.5 }) },
  { label: 'x_alignment max_ratio > 5', path: `${OHP}.checks.0.max_ratio`, build: setCheck('overhead-press', 0, { max_ratio: 5.01 }) },
  {
    label: 'x_alignment max_ratio NaN',
    path: `${OHP}.checks.0.max_ratio`,
    build: setCheck('overhead-press', 0, { max_ratio: Number.NaN }),
  },
  {
    label: 'x_alignment max_ratio thiếu',
    path: `${OHP}.checks.0.max_ratio`,
    build: deleteCheckField('overhead-press', 0, 'max_ratio'),
  },
  { label: 'x_alignment thiếu points', path: `${OHP}.checks.0.points`, build: deleteCheckField('overhead-press', 0, 'points') },
  {
    label: 'x_alignment points 3 khớp',
    path: `${OHP}.checks.0.points`,
    build: setCheck('overhead-press', 0, { points: ['wrist', 'shoulder', 'hip'] }),
  },

  // knee_valgus
  { label: 'knee_valgus min_ratio = 0', path: `${GOBLET}.checks.0.min_ratio`, build: setCheck('goblet-squat', 0, { min_ratio: 0 }) },
  { label: 'knee_valgus min_ratio âm', path: `${GOBLET}.checks.0.min_ratio`, build: setCheck('goblet-squat', 0, { min_ratio: -0.2 }) },
  { label: 'knee_valgus min_ratio > 2', path: `${GOBLET}.checks.0.min_ratio`, build: setCheck('goblet-squat', 0, { min_ratio: 2.01 }) },
  {
    label: 'knee_valgus min_ratio Infinity',
    path: `${GOBLET}.checks.0.min_ratio`,
    build: setCheck('goblet-squat', 0, { min_ratio: Number.POSITIVE_INFINITY }),
  },
  {
    label: 'knee_valgus thiếu min_ratio',
    path: `${GOBLET}.checks.0.min_ratio`,
    build: deleteCheckField('goblet-squat', 0, 'min_ratio'),
  },

  // isometric & mode
  { label: 'isometric thiếu hold_joint', path: `${PLANK}.hold_joint`, build: deleteExerciseField('plank', 'hold_joint') },
  { label: 'isometric hold_joint null', path: `${PLANK}.hold_joint`, build: setExercise('plank', 'hold_joint', null) },
  {
    label: 'isometric hold_joint 2 khớp',
    path: `${PLANK}.hold_joint`,
    build: setExercise('plank', 'hold_joint', ['shoulder', 'hip']),
  },
  {
    label: 'isometric hold_joint khớp lạ',
    path: `${PLANK}.hold_joint`,
    build: setExercise('plank', 'hold_joint', ['shoulder', 'head', 'ankle']),
  },
  { label: 'mode lạ', path: `${PLANK}.mode`, build: setExercise('plank', 'mode', 'static') },
  { label: 'mode null', path: `${PLANK}.mode`, build: setExercise('plank', 'mode', null) },
  { label: 'mode reps thiếu rep', path: `${PUSHUP}.rep`, build: deleteExerciseField('push-up', 'rep') },
  { label: 'phase lạ trên check v2', path: `${PLANK}.checks.1.phases`, build: setCheck('plank', 1, { phases: ['rest'] }) },
];

describe('validatePoseRules: lỗi schema v2 (spec fe-pose-rules-v2 §5)', () => {
  it.each(INVALID_V2_CASES)('FPRV-05 $label ném PoseRulesError tại "$path"', ({ path, build }) => {
    const error = captureError(build(clone(V2_FIXTURE)));

    expect(error).toBeInstanceOf(PoseRulesError);
    expect(error).toBeInstanceOf(Error);
    if (!(error instanceof PoseRulesError)) return;
    expect(error.path).toBe(path);
    expect(error.message).toContain(`"${path}"`);
  });
});

const MIN_VISIBILITY = 0.5;
const ALL_JOINTS: JointName[] = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'];

function makeLandmarks(visibility: number | null = 0.1): Landmark[] {
  return Array.from({ length: 33 }, () =>
    visibility === null ? { x: 0, y: 0 } : { x: 0, y: 0, visibility },
  );
}

type JointInput = { x: number; y: number; visibility?: number | null };

function setJoint(landmarks: Landmark[], side: Side, name: JointName, value: JointInput): void {
  const index = LANDMARK_INDEX[name][side];
  const visibility = value.visibility === undefined ? 0.9 : value.visibility;
  landmarks[index] =
    visibility === null ? { x: value.x, y: value.y } : { x: value.x, y: value.y, visibility };
}

function setSideVisibility(landmarks: Landmark[], side: Side, visibility: number): void {
  for (const name of ALL_JOINTS) {
    const index = LANDMARK_INDEX[name][side];
    const current = landmarks[index] ?? { x: 0, y: 0 };
    landmarks[index] = { ...current, visibility };
  }
}

describe('measureSegmentTilt (spec fe-pose-rules-v2 §5 FPRV-06)', () => {
  it.each([
    { label: 'thẳng đứng', end: { x: 0, y: 100 }, vertical: 0, horizontal: 90 },
    { label: 'nghiêng 45°', end: { x: 100, y: 100 }, vertical: 45, horizontal: 45 },
    { label: 'nằm ngang', end: { x: 100, y: 0 }, vertical: 90, horizontal: 0 },
  ])('FPRV-06 đoạn $label trả đúng góc trên cả vertical và horizontal', ({ end, vertical, horizontal }) => {
    const landmarks = makeLandmarks(0.1);
    setJoint(landmarks, 'left', 'hip', { x: 0, y: 0 });
    setJoint(landmarks, 'left', 'shoulder', end);

    expect(measureSegmentTilt(landmarks, ['hip', 'shoulder'], 'vertical', MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: vertical,
    });
    expect(measureSegmentTilt(landmarks, ['hip', 'shoulder'], 'horizontal', MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: horizontal,
    });
  });

  it('FPRV-06 làm tròn nửa lên 2 chữ số, chọn bên rõ hơn và hòa chọn left', () => {
    const landmarks = makeLandmarks(0.1);
    // Left: atan2(1, 3) * 180 / pi = 18.4349... -> 18.43
    setJoint(landmarks, 'left', 'hip', { x: 0, y: 0, visibility: 0.8 });
    setJoint(landmarks, 'left', 'shoulder', { x: 1, y: 3, visibility: 0.8 });
    // Right: ngang 90° với visibility cao hơn
    setJoint(landmarks, 'right', 'hip', { x: 0, y: 0, visibility: 0.95 });
    setJoint(landmarks, 'right', 'shoulder', { x: 100, y: 0, visibility: 0.95 });

    expect(measureSegmentTilt(landmarks, ['hip', 'shoulder'], 'vertical', MIN_VISIBILITY)).toEqual({
      side: 'right',
      angle_deg: 90,
    });

    // Hòa visibility thì chọn left
    setJoint(landmarks, 'right', 'shoulder', { x: 100, y: 0, visibility: 0.8 });
    expect(measureSegmentTilt(landmarks, ['hip', 'shoulder'], 'vertical', MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 18.43,
    });

    // Thiếu field visibility được coi là 1
    const noVis = makeLandmarks(null);
    setJoint(noVis, 'left', 'hip', { x: 0, y: 0, visibility: null });
    setJoint(noVis, 'left', 'shoulder', { x: 1, y: 1, visibility: null });
    expect(measureSegmentTilt(noVis, ['hip', 'shoulder'], 'vertical', 1)).toEqual({
      side: 'left',
      angle_deg: 45,
    });
  });

  it('FPRV-06 thiếu visibility, 2 điểm trùng hoặc toạ độ lỗi trả null; axis lạ ném RangeError', () => {
    const lowVis = makeLandmarks(0.49);
    setJoint(lowVis, 'left', 'hip', { x: 0, y: 0, visibility: 0.49 });
    setJoint(lowVis, 'left', 'shoulder', { x: 0, y: 100 });
    expect(measureSegmentTilt(lowVis, ['hip', 'shoulder'], 'vertical', MIN_VISIBILITY)).toBeNull();

    const samePoint = makeLandmarks(0.1);
    setJoint(samePoint, 'left', 'hip', { x: 50, y: 50 });
    setJoint(samePoint, 'left', 'shoulder', { x: 50, y: 50 });
    expect(measureSegmentTilt(samePoint, ['hip', 'shoulder'], 'vertical', MIN_VISIBILITY)).toBeNull();

    const nanCoord = makeLandmarks(0.1);
    setJoint(nanCoord, 'left', 'hip', { x: Number.NaN, y: 0 });
    setJoint(nanCoord, 'left', 'shoulder', { x: 0, y: 100 });
    expect(measureSegmentTilt(nanCoord, ['hip', 'shoulder'], 'horizontal', MIN_VISIBILITY)).toBeNull();

    expect(measureSegmentTilt([], ['hip', 'shoulder'], 'vertical', MIN_VISIBILITY)).toBeNull();

    const valid = makeLandmarks(0.9);
    setJoint(valid, 'left', 'hip', { x: 0, y: 0 });
    setJoint(valid, 'left', 'shoulder', { x: 0, y: 100 });
    expect(() =>
      measureSegmentTilt(valid, ['hip', 'shoulder'], 'diagonal' as TiltAxis, MIN_VISIBILITY),
    ).toThrow(RangeError);
  });
});

describe('measureXAlignment (spec fe-pose-rules-v2 §5 FPRV-07)', () => {
  it('FPRV-07 cổ tay lệch ngang 60px và 10px trên thân 100px trả 0.6 và 0.1', () => {
    const landmarks = makeLandmarks(0.1);
    setJoint(landmarks, 'left', 'shoulder', { x: 100, y: 0 });
    setJoint(landmarks, 'left', 'hip', { x: 100, y: 100 });
    setJoint(landmarks, 'left', 'wrist', { x: 160, y: 0 });

    expect(measureXAlignment(landmarks, ['wrist', 'shoulder'], MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 0.6,
    });

    setJoint(landmarks, 'left', 'wrist', { x: 90, y: 0 });
    expect(measureXAlignment(landmarks, ['wrist', 'shoulder'], MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 0.1,
    });

    // Làm tròn nửa lên 2 chữ số: 12.5 / 100 = 0.125 -> 0.13
    setJoint(landmarks, 'left', 'wrist', { x: 112.5, y: 0 });
    expect(measureXAlignment(landmarks, ['wrist', 'shoulder'], MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 0.13,
    });
  });

  it('FPRV-07 chọn bên có min visibility trên cả 4 khớp cao hơn', () => {
    const landmarks = makeLandmarks(0.1);
    setJoint(landmarks, 'left', 'shoulder', { x: 100, y: 0 });
    setJoint(landmarks, 'left', 'hip', { x: 100, y: 100, visibility: 0.6 });
    setJoint(landmarks, 'left', 'wrist', { x: 160, y: 0 });

    setJoint(landmarks, 'right', 'shoulder', { x: 100, y: 0, visibility: 0.85 });
    setJoint(landmarks, 'right', 'hip', { x: 100, y: 100, visibility: 0.85 });
    setJoint(landmarks, 'right', 'wrist', { x: 125, y: 0, visibility: 0.85 });

    expect(measureXAlignment(landmarks, ['wrist', 'shoulder'], MIN_VISIBILITY)).toEqual({
      side: 'right',
      angle_deg: 0.25,
    });
  });

  it('FPRV-07 torso === 0 hoặc thiếu khớp/visibility trả null', () => {
    const zeroTorso = makeLandmarks(0.1);
    setJoint(zeroTorso, 'left', 'shoulder', { x: 100, y: 50 });
    setJoint(zeroTorso, 'left', 'hip', { x: 100, y: 50 });
    setJoint(zeroTorso, 'left', 'wrist', { x: 160, y: 50 });
    expect(measureXAlignment(zeroTorso, ['wrist', 'shoulder'], MIN_VISIBILITY)).toBeNull();

    // Thiếu visibility ở hip dù wrist và shoulder đều rõ
    const lowHip = makeLandmarks(0.1);
    setJoint(lowHip, 'left', 'shoulder', { x: 100, y: 0 });
    setJoint(lowHip, 'left', 'hip', { x: 100, y: 100, visibility: 0.3 });
    setJoint(lowHip, 'left', 'wrist', { x: 160, y: 0 });
    expect(measureXAlignment(lowHip, ['wrist', 'shoulder'], MIN_VISIBILITY)).toBeNull();

    expect(measureXAlignment([], ['wrist', 'ankle'], MIN_VISIBILITY)).toBeNull();
  });
});

describe('measureKneeValgus (spec fe-pose-rules-v2 §5 FPRV-08)', () => {
  function buildValgusFrame(kneeWidth: number, hipWidth = 100): Landmark[] {
    const landmarks = makeLandmarks(0.1);
    setJoint(landmarks, 'left', 'hip', { x: 100, y: 100 });
    setJoint(landmarks, 'right', 'hip', { x: 100 + hipWidth, y: 100 });
    setJoint(landmarks, 'left', 'knee', { x: 100, y: 200 });
    setJoint(landmarks, 'right', 'knee', { x: 100 + kneeWidth, y: 200 });
    return landmarks;
  }

  it('FPRV-08 tỷ lệ 2 gối / 2 hông 0.5 và 1.1 trả đúng kết quả với side cố định left', () => {
    expect(measureKneeValgus(buildValgusFrame(50, 100), MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 0.5,
    });
    expect(measureKneeValgus(buildValgusFrame(110, 100), MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 1.1,
    });
    // Làm tròn nửa lên 2 chữ số: 55.5 / 100 = 0.555 -> 0.56
    expect(measureKneeValgus(buildValgusFrame(55.5, 100), MIN_VISIBILITY)).toEqual({
      side: 'left',
      angle_deg: 0.56,
    });
  });

  it.each<{ side: Side; joint: JointName }>([
    { side: 'left', joint: 'knee' },
    { side: 'right', joint: 'knee' },
    { side: 'left', joint: 'hip' },
    { side: 'right', joint: 'hip' },
  ])('FPRV-08 thiếu visibility ở $side $joint trả null', ({ side, joint }) => {
    const landmarks = buildValgusFrame(50, 100);
    const index = LANDMARK_INDEX[joint][side];
    landmarks[index] = { ...(landmarks[index] ?? { x: 0, y: 0 }), visibility: 0.4 };
    expect(measureKneeValgus(landmarks, MIN_VISIBILITY)).toBeNull();
  });

  it('FPRV-08 hipWidth === 0, mảng thiếu điểm hoặc toạ độ không hữu hạn trả null', () => {
    expect(measureKneeValgus(buildValgusFrame(50, 0), MIN_VISIBILITY)).toBeNull();
    expect(measureKneeValgus([], MIN_VISIBILITY)).toBeNull();

    const nanFrame = buildValgusFrame(50, 100);
    setJoint(nanFrame, 'right', 'knee', { x: Number.NaN, y: 200 });
    expect(measureKneeValgus(nanFrame, MIN_VISIBILITY)).toBeNull();
  });
});

describe('checkPose & evaluateChecks với đủ 4 kiểu check (spec fe-pose-rules-v2 §5 FPRV-09)', () => {
  const ALL_FOUR_CHECKS: FormCheck[] = [
    {
      // v1 không khai báo type -> mặc định joint_angle
      mistake_code: 'CHECK_JOINT',
      joint: ['shoulder', 'hip', 'knee'],
      min_deg: 100,
      max_deg: null,
      phases: ['eccentric', 'bottom'],
      severity: 'critical',
    },
    {
      type: 'segment_tilt',
      mistake_code: 'CHECK_TILT',
      segment: ['hip', 'shoulder'],
      axis: 'vertical',
      min_deg: null,
      max_deg: 45,
      phases: ['eccentric', 'bottom'],
      severity: 'warning',
    },
    {
      type: 'x_alignment',
      mistake_code: 'CHECK_X_ALIGN',
      points: ['wrist', 'shoulder'],
      max_ratio: 0.4,
      phases: ['eccentric', 'bottom'],
      severity: 'warning',
    },
    {
      type: 'knee_valgus',
      mistake_code: 'CHECK_VALGUS',
      min_ratio: 0.7,
      phases: ['eccentric', 'bottom'],
      severity: 'critical',
    },
  ];

  const ALL_FOUR_RULE: ExerciseRule = {
    source: 'dữ liệu test đủ 4 kiểu check',
    view: 'side',
    rep: {
      joint: ['hip', 'knee', 'ankle'],
      start: 'extended',
      first_phase: 'eccentric',
      extended_deg: 160,
      flexed_deg: 90,
      partial_deg: 130,
      partial_mistake_code: null,
    },
    checks: ALL_FOUR_CHECKS,
  };

  function buildViolatingFrame(): Landmark[] {
    const landmarks = makeLandmarks(0.1);
    setSideVisibility(landmarks, 'left', 0.9);
    // Hông trái (0, 0), gối trái (0, 100), vai trái (100, 0):
    // - joint_angle shoulder-hip-knee = 90° (< 100° -> vi phạm)
    // - segment_tilt hip->shoulder vertical = 90° (> 45° -> vi phạm)
    // - torsoLen = 100; wrist x = 160 -> dx = 60 -> ratio = 0.6 (> 0.4 -> vi phạm)
    // - hipWidth = |0 - 100| = 100, kneeWidth = |0 - 50| = 50 -> ratio = 0.5 (< 0.7 -> vi phạm)
    setJoint(landmarks, 'left', 'hip', { x: 0, y: 0 });
    setJoint(landmarks, 'left', 'knee', { x: 0, y: 100 });
    setJoint(landmarks, 'left', 'shoulder', { x: 100, y: 0 });
    setJoint(landmarks, 'left', 'wrist', { x: 160, y: 0 });
    setJoint(landmarks, 'right', 'hip', { x: 100, y: 0, visibility: 0.7 });
    setJoint(landmarks, 'right', 'knee', { x: 50, y: 100, visibility: 0.7 });
    return landmarks;
  }

  it('FPRV-09 báo đủ 4 vi phạm đúng thứ tự, đúng joint và đúng giá trị đo khi vượt ngưỡng nghiêm ngặt ở đúng pha', () => {
    const violations = checkPose(ALL_FOUR_RULE, buildViolatingFrame(), 'bottom', MIN_VISIBILITY);

    expect(violations).toEqual([
      {
        mistake_code: 'CHECK_JOINT',
        severity: 'critical',
        joint: ['shoulder', 'hip', 'knee'],
        side: 'left',
        measured_angle_deg: 90,
      },
      {
        mistake_code: 'CHECK_TILT',
        severity: 'warning',
        joint: ['hip', 'shoulder', 'shoulder'],
        side: 'left',
        measured_angle_deg: 90,
      },
      {
        mistake_code: 'CHECK_X_ALIGN',
        severity: 'warning',
        joint: ['wrist', 'shoulder', 'shoulder'],
        side: 'left',
        measured_angle_deg: 0.6,
      },
      {
        mistake_code: 'CHECK_VALGUS',
        severity: 'critical',
        joint: ['hip', 'knee', 'knee'],
        side: 'left',
        measured_angle_deg: 0.5,
      },
    ]);
  });

  it('FPRV-09 bằng đúng ngưỡng (không vượt nghiêm ngặt) không báo vi phạm cho cả 4 kiểu check', () => {
    const landmarks = makeLandmarks(0.1);
    setSideVisibility(landmarks, 'left', 0.9);
    // Hông (0, 0), vai (100, -100) => segment_tilt vertical = 45° (=== max_deg 45), torsoLen = hypot(100, 100) = 141.421356
    // Gối (0, 100) => góc shoulder(100,-100)-hip(0,0)-knee(0,100) = 135° (>= 100)
    // Đặt wrist để |wrist.x - shoulder.x| / torsoLen === 0.4 => dx = 0.4 * Math.hypot(100, 100)
    // Đặt right hip x = 100, right knee x = 70 => kneeWidth/hipWidth = 0.7 (=== min_ratio 0.7)
    setJoint(landmarks, 'left', 'hip', { x: 0, y: 0 });
    setJoint(landmarks, 'left', 'knee', { x: 0, y: 100 });
    setJoint(landmarks, 'left', 'shoulder', { x: 100, y: -100 });
    setJoint(landmarks, 'left', 'wrist', { x: 100 + 0.4 * Math.hypot(100, 100), y: -100 });
    setJoint(landmarks, 'right', 'hip', { x: 100, y: 0, visibility: 0.7 });
    setJoint(landmarks, 'right', 'knee', { x: 70, y: 100, visibility: 0.7 });

    // Góc 100° chính xác cho joint_angle: kiểm riêng bằng evaluateChecks
    const frame: PoseFrameContext = { landmarks, minVisibility: MIN_VISIBILITY };
    const violations = evaluateChecks(
      ALL_FOUR_CHECKS,
      'eccentric',
      () => ({ side: 'left', angle_deg: 100 }),
      frame,
    );
    expect(violations).toEqual([]);
  });

  it('FPRV-09 sai pha hoặc phase === null trả mảng rỗng; pha hold chỉ chạy check có phases chứa hold', () => {
    const frameLandmarks = buildViolatingFrame();
    expect(checkPose(ALL_FOUR_RULE, frameLandmarks, 'top', MIN_VISIBILITY)).toEqual([]);
    expect(checkPose(ALL_FOUR_RULE, frameLandmarks, null, MIN_VISIBILITY)).toEqual([]);

    const holdRule: ExerciseRule = {
      source: 'dữ liệu test pha hold',
      view: 'side',
      mode: 'isometric',
      rep: null,
      hold_joint: ['shoulder', 'hip', 'ankle'],
      checks: [
        {
          type: 'segment_tilt',
          mistake_code: 'PLANK_HIP_PIKE',
          segment: ['shoulder', 'hip'],
          axis: 'horizontal',
          min_deg: null,
          max_deg: 25,
          phases: ['hold'],
          severity: 'warning',
        },
      ],
    };
    const pikeFrame = makeLandmarks(0.1);
    setJoint(pikeFrame, 'left', 'shoulder', { x: 0, y: 100 });
    setJoint(pikeFrame, 'left', 'hip', { x: 100, y: 0 }); // 45° > 25°
    expect(checkPose(holdRule, pikeFrame, 'eccentric', MIN_VISIBILITY)).toEqual([]);
    expect(checkPose(holdRule, pikeFrame, 'hold', MIN_VISIBILITY)).toEqual([
      {
        mistake_code: 'PLANK_HIP_PIKE',
        severity: 'warning',
        joint: ['shoulder', 'hip', 'hip'],
        side: 'left',
        measured_angle_deg: 45,
      },
    ]);
  });

  it('FPRV-09 evaluateChecks tương thích ngược khi không truyền frame và dùng measureFn cho joint_angle', () => {
    const noFrameViolations = evaluateChecks(ALL_FOUR_CHECKS, 'bottom', () => ({
      side: 'right',
      angle_deg: 85,
    }));
    expect(noFrameViolations).toEqual([
      {
        mistake_code: 'CHECK_JOINT',
        severity: 'critical',
        joint: ['shoulder', 'hip', 'knee'],
        side: 'right',
        measured_angle_deg: 85,
      },
    ]);

    const frame: PoseFrameContext = { landmarks: buildViolatingFrame(), minVisibility: MIN_VISIBILITY };
    const withCustomMeasureFn = evaluateChecks(
      ALL_FOUR_CHECKS,
      'bottom',
      () => ({ side: 'right', angle_deg: 120 }),
      frame,
    );
    expect(withCustomMeasureFn.map((item) => item.mistake_code)).toEqual([
      'CHECK_TILT',
      'CHECK_X_ALIGN',
      'CHECK_VALGUS',
    ]);
  });
});

const SESSION_SIZE: FrameSize = { width: 1000, height: 1000 };
const DEG_TO_RAD = Math.PI / 180;

const PLANK_RULE: ExerciseRule = {
  source: 'dữ liệu test plank isometric',
  view: 'side',
  mode: 'isometric',
  rep: null,
  hold_joint: ['shoulder', 'hip', 'ankle'],
  checks: [
    {
      mistake_code: 'PLANK_HIP_SAG',
      joint: ['shoulder', 'hip', 'ankle'],
      min_deg: 160,
      max_deg: null,
      phases: ['hold'],
      severity: 'warning',
    },
    {
      type: 'segment_tilt',
      mistake_code: 'PLANK_HIP_PIKE',
      segment: ['shoulder', 'hip'],
      axis: 'horizontal',
      min_deg: null,
      max_deg: 25,
      phases: ['hold'],
      severity: 'warning',
    },
  ],
};

const OHP_RULE: ExerciseRule = {
  source: 'dữ liệu test overhead-press v2',
  view: 'side',
  mode: 'reps',
  rep: {
    joint: ['shoulder', 'elbow', 'wrist'],
    start: 'flexed',
    first_phase: 'concentric',
    extended_deg: 165,
    flexed_deg: 80,
    partial_deg: 135,
    partial_mistake_code: null,
  },
  checks: [
    {
      mistake_code: 'OHP_LUMBAR_ARCH',
      joint: ['shoulder', 'hip', 'knee'],
      min_deg: 160,
      max_deg: null,
      phases: ['concentric', 'top', 'eccentric'],
      severity: 'warning',
    },
    {
      type: 'x_alignment',
      mistake_code: 'OHP_BAR_FORWARD',
      points: ['wrist', 'shoulder'],
      max_ratio: 0.4,
      phases: ['concentric', 'top'],
      severity: 'warning',
    },
  ],
};

const GOBLET_RULE: ExerciseRule = {
  source: 'dữ liệu test goblet-squat v2',
  view: 'side',
  mode: 'reps',
  rep: {
    joint: ['hip', 'knee', 'ankle'],
    start: 'extended',
    first_phase: 'eccentric',
    extended_deg: 160,
    flexed_deg: 90,
    partial_deg: 130,
    partial_mistake_code: null,
  },
  checks: [
    {
      type: 'segment_tilt',
      mistake_code: 'GOBLET_TORSO_LEAN',
      segment: ['hip', 'shoulder'],
      axis: 'vertical',
      min_deg: null,
      max_deg: 45,
      phases: ['eccentric', 'bottom', 'concentric'],
      severity: 'warning',
    },
  ],
};

function makePoseFrame(t_ms: number, landmarks: Landmark[]): PoseFrame {
  return { t_ms, landmarks, width: SESSION_SIZE.width, height: SESSION_SIZE.height };
}

function plankNormLandmarks(hipY: number, ankleY = 0.5): Landmark[] {
  const landmarks = makeLandmarks(0.1);
  setJoint(landmarks, 'left', 'shoulder', { x: 0.25, y: 0.5 });
  setJoint(landmarks, 'left', 'hip', { x: 0.5, y: hipY });
  setJoint(landmarks, 'left', 'ankle', { x: 0.75, y: ankleY });
  return landmarks;
}

function ohpNormLandmarks(elbowDeg: number, wristOffsetRatio: number): Landmark[] {
  const landmarks = makeLandmarks(0.1);
  const torsoLen = 0.2;
  const shoulder = { x: 0.5, y: 0.4 };
  const wrist = { x: shoulder.x + wristOffsetRatio * torsoLen, y: 0.2 };
  const dx = wrist.x - shoulder.x;
  const dy = wrist.y - shoulder.y;
  const dist = Math.hypot(dx, dy);
  const halfDist = dist / 2;
  const height = halfDist / Math.tan((elbowDeg / 2) * DEG_TO_RAD);
  const midX = (shoulder.x + wrist.x) / 2;
  const midY = (shoulder.y + wrist.y) / 2;
  const elbow = { x: midX - (dy / dist) * height, y: midY + (dx / dist) * height };

  setJoint(landmarks, 'left', 'shoulder', shoulder);
  setJoint(landmarks, 'left', 'hip', { x: shoulder.x, y: shoulder.y + torsoLen });
  setJoint(landmarks, 'left', 'knee', { x: shoulder.x, y: shoulder.y + torsoLen * 2 });
  setJoint(landmarks, 'left', 'elbow', elbow);
  setJoint(landmarks, 'left', 'wrist', wrist);
  return landmarks;
}

function gobletNormLandmarks(kneeDeg: number, torsoLeanDeg: number): Landmark[] {
  const landmarks = makeLandmarks(0.1);
  const hip = { x: 0.5, y: 0.5 };
  const len = 0.2;
  const leanRad = torsoLeanDeg * DEG_TO_RAD;
  const ankleRad = (180 - kneeDeg) * DEG_TO_RAD;
  const knee = { x: hip.x + len, y: hip.y };
  setJoint(landmarks, 'left', 'shoulder', {
    x: hip.x + len * Math.sin(leanRad),
    y: hip.y - len * Math.cos(leanRad),
  });
  setJoint(landmarks, 'left', 'hip', hip);
  setJoint(landmarks, 'left', 'knee', knee);
  setJoint(landmarks, 'left', 'ankle', {
    x: knee.x + len * Math.cos(ankleRad),
    y: knee.y + len * Math.sin(ankleRad),
  });
  return landmarks;
}

describe('isBodyInFrame & evaluateFraming cho isometric và check v2 (spec fe-pose-rules-v2 §5 FPRV-10)', () => {
  function plankPxLandmarks(ankleVisibility = 0.9, ankleX = 750): Landmark[] {
    const landmarks = makeLandmarks(0.1);
    setJoint(landmarks, 'left', 'shoulder', { x: 250, y: 500 });
    setJoint(landmarks, 'left', 'hip', { x: 500, y: 500 });
    setJoint(landmarks, 'left', 'ankle', { x: ankleX, y: 500, visibility: ankleVisibility });
    return landmarks;
  }

  it('FPRV-10 rule plank đủ khớp trả true / is_ready: true; thiếu mắt cá trả false / low_visibility', () => {
    const readyPx = plankPxLandmarks(0.9, 750);
    expect(isBodyInFrame(PLANK_RULE, readyPx, MIN_VISIBILITY)).toBe(true);
    expect(evaluateFraming(PLANK_RULE, readyPx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    const missingAnklePx = plankPxLandmarks(0.2, 750);
    expect(isBodyInFrame(PLANK_RULE, missingAnklePx, MIN_VISIBILITY)).toBe(false);
    expect(evaluateFraming(PLANK_RULE, missingAnklePx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'low_visibility',
    });

    // Kiểm tra cắt biên trên hold_joint khi mắt cá sát mép khung hình
    const clippedAnklePx = plankPxLandmarks(0.9, 990);
    expect(evaluateFraming(PLANK_RULE, clippedAnklePx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });
  });

  it('FPRV-10 kiểm tra độ hiện diện và cắt biên cho các check v2 (x_alignment, knee_valgus)', () => {
    // x_alignment (OHP_BAR_FORWARD) yêu cầu wrist, shoulder, hip
    const ohpPx = makeLandmarks(0.1);
    setJoint(ohpPx, 'left', 'shoulder', { x: 500, y: 300 });
    setJoint(ohpPx, 'left', 'elbow', { x: 420, y: 400 });
    setJoint(ohpPx, 'left', 'wrist', { x: 500, y: 200 });
    setJoint(ohpPx, 'left', 'hip', { x: 500, y: 550 });
    setJoint(ohpPx, 'left', 'knee', { x: 500, y: 800 });
    expect(isBodyInFrame(OHP_RULE, ohpPx, MIN_VISIBILITY)).toBe(true);
    expect(evaluateFraming(OHP_RULE, ohpPx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    const clippedWristPx = [...ohpPx];
    setJoint(clippedWristPx, 'left', 'wrist', { x: 500, y: 10 });
    expect(evaluateFraming(OHP_RULE, clippedWristPx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });

    // knee_valgus yêu cầu đủ 4 khớp trái/phải của gối và hông
    const valgusRule: ExerciseRule = {
      source: 'dữ liệu test knee_valgus framing',
      view: 'front',
      mode: 'reps',
      rep: {
        joint: ['hip', 'knee', 'ankle'],
        start: 'extended',
        first_phase: 'eccentric',
        extended_deg: 160,
        flexed_deg: 90,
        partial_deg: 130,
        partial_mistake_code: null,
      },
      checks: [
        {
          type: 'knee_valgus',
          mistake_code: 'SQUAT_KNEE_VALGUS',
          min_ratio: 0.7,
          phases: ['eccentric', 'bottom', 'concentric'],
          severity: 'critical',
        },
      ],
    };
    const valgusPx = makeLandmarks(0.1);
    setJoint(valgusPx, 'left', 'hip', { x: 400, y: 450 });
    setJoint(valgusPx, 'right', 'hip', { x: 600, y: 450 });
    setJoint(valgusPx, 'left', 'knee', { x: 400, y: 650 });
    setJoint(valgusPx, 'right', 'knee', { x: 600, y: 650 });
    setJoint(valgusPx, 'left', 'ankle', { x: 400, y: 850 });
    expect(isBodyInFrame(valgusRule, valgusPx, MIN_VISIBILITY)).toBe(true);
    expect(evaluateFraming(valgusRule, valgusPx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    const missingRightKneePx = [...valgusPx];
    setJoint(missingRightKneePx, 'right', 'knee', { x: 600, y: 650, visibility: 0.2 });
    expect(isBodyInFrame(valgusRule, missingRightKneePx, MIN_VISIBILITY)).toBe(false);
    expect(evaluateFraming(valgusRule, missingRightKneePx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'low_visibility',
    });

    const clippedRightKneePx = [...valgusPx];
    setJoint(clippedRightKneePx, 'right', 'knee', { x: 990, y: 650 });
    expect(evaluateFraming(valgusRule, clippedRightKneePx, SESSION_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });
  });
});

describe('createPoseSession cho isometric và các kiểu check v2 (spec fe-pose-rules-v2 §5 FPRV-11..14)', () => {
  it('FPRV-11 chuỗi 10 khung Plank (8 thẳng + 2 võng hông) trả đúng correct_form_pct 80 và 1 issue rep_no null', () => {
    const session = createPoseSession({ rule: PLANK_RULE, minVisibility: MIN_VISIBILITY });
    // Khung không thấy người ở đầu không đặt t0 và không tăng evaluated_frames.
    const hidden = session.processFrame(makePoseFrame(500, []));
    expect(hidden.is_body_visible).toBe(false);

    // 4 thẳng (1000..4000), 2 võng hông (5000..6000: góc vai-hông-mắt cá ≈ 144.51° < 160°, nghiêng 17.74° <= 25°), 4 thẳng (7000..10000)
    const sagTimes = new Set([5000, 6000]);
    const results = Array.from({ length: 10 }, (_, idx) => {
      const tMs = (idx + 1) * 1000;
      const hipY = sagTimes.has(tMs) ? 0.58 : 0.5;
      return session.processFrame(makePoseFrame(tMs, plankNormLandmarks(hipY)));
    });

    expect(results[0]).toMatchObject({
      is_body_visible: true,
      state: 'idle',
      phase: 'hold',
      rep_count: 0,
      completed_rep: null,
      last_rep: null,
      partial_mistake_code: null,
      violations: [],
      new_violation_codes: [],
    });
    expect(results[4]?.violations.map((v) => v.mistake_code)).toEqual(['PLANK_HIP_SAG']);
    expect(results[4]?.new_violation_codes).toEqual(['PLANK_HIP_SAG']);
    expect(results[5]?.violations.map((v) => v.mistake_code)).toEqual(['PLANK_HIP_SAG']);
    expect(results[5]?.new_violation_codes).toEqual([]);

    const summary = session.finish(11000);
    expect(summary).toEqual({
      rep_count: 0,
      rep_events: [],
      tempo: null,
      evaluated_frames: 10,
      violating_frames: 2,
      correct_form_pct: 80,
      issues: [
        {
          mistake_code: 'PLANK_HIP_SAG',
          rep_no: null,
          offset_ms: 4000,
          severity: 'warning',
          measured_angle_deg: expect.closeTo(144.51, 1),
        },
      ],
      stopped_at_ms: 11000,
    });

    // Rule isometric thiếu hold_joint phải ném RangeError.
    const invalidIsometric: ExerciseRule = { ...PLANK_RULE, hold_joint: null };
    expect(() => createPoseSession({ rule: invalidIsometric })).toThrow(RangeError);
  });

  it('FPRV-12 khung Plank đẩy hông cao làm đoạn shoulder-hip nghiêng 35° > 25° báo đúng PLANK_HIP_PIKE', () => {
    const session = createPoseSession({ rule: PLANK_RULE, minVisibility: MIN_VISIBILITY });
    const dx = 0.2;
    const dy = dx * Math.tan(35 * DEG_TO_RAD);
    const pikeLandmarks = makeLandmarks(0.1);
    setJoint(pikeLandmarks, 'left', 'shoulder', { x: 0.25, y: 0.5 });
    setJoint(pikeLandmarks, 'left', 'hip', { x: 0.25 + dx, y: 0.5 - dy });
    // Giữ cổ chân thẳng hàng với vai-hông để góc shoulder-hip-ankle = 180°, cô lập đúng lỗi PLANK_HIP_PIKE.
    setJoint(pikeLandmarks, 'left', 'ankle', { x: 0.25 + dx * 2, y: 0.5 - dy * 2 });

    const frameResult = session.processFrame(makePoseFrame(1000, pikeLandmarks));
    expect(frameResult.phase).toBe('hold');
    expect(frameResult.rep_count).toBe(0);
    expect(frameResult.violations).toEqual([
      {
        mistake_code: 'PLANK_HIP_PIKE',
        severity: 'warning',
        joint: ['shoulder', 'hip', 'hip'],
        side: 'left',
        measured_angle_deg: 35,
      },
    ]);
    expect(frameResult.new_violation_codes).toEqual(['PLANK_HIP_PIKE']);

    const summary = session.finish(2000);
    expect(summary.rep_count).toBe(0);
    expect(summary.rep_events).toEqual([]);
    expect(summary.evaluated_frames).toBe(1);
    expect(summary.violating_frames).toBe(1);
    expect(summary.correct_form_pct).toBe(0);
    expect(summary.issues).toEqual([
      {
        mistake_code: 'PLANK_HIP_PIKE',
        rep_no: null,
        offset_ms: 0,
        severity: 'warning',
        measured_angle_deg: 35,
      },
    ]);
  });

  it('FPRV-13 chuỗi 1 rep overhead-press có cổ tay đẩy lệch ra trước ratio 0.55 > 0.40 ở pha concentric', () => {
    const session = createPoseSession({ rule: OHP_RULE, minVisibility: MIN_VISIBILITY });
    const frames = [
      makePoseFrame(1000, ohpNormLandmarks(70, 0)),
      makePoseFrame(2000, ohpNormLandmarks(120, 0.55)),
      makePoseFrame(3000, ohpNormLandmarks(170, 0)),
      makePoseFrame(4000, ohpNormLandmarks(120, 0)),
      makePoseFrame(5000, ohpNormLandmarks(70, 0)),
    ];

    const results = frames.map((frame) => session.processFrame(frame));
    expect(results[1]?.phase).toBe('concentric');
    expect(results[1]?.violations).toEqual([
      {
        mistake_code: 'OHP_BAR_FORWARD',
        severity: 'warning',
        joint: ['wrist', 'shoulder', 'shoulder'],
        side: 'left',
        measured_angle_deg: 0.55,
      },
    ]);
    expect(results[4]?.rep_count).toBe(1);

    const summary = session.finish(6000);
    expect(summary.rep_count).toBe(1);
    expect(summary.rep_events).toHaveLength(1);
    expect(summary.issues).toEqual([
      {
        mistake_code: 'OHP_BAR_FORWARD',
        rep_no: 1,
        offset_ms: 1000,
        severity: 'warning',
        measured_angle_deg: 0.55,
      },
    ]);
  });

  it('FPRV-14 chuỗi 1 rep goblet-squat có thân nghiêng 55° > 45° so với phương đứng ở pha bottom', () => {
    const session = createPoseSession({ rule: GOBLET_RULE, minVisibility: MIN_VISIBILITY });
    const frames = [
      makePoseFrame(1000, gobletNormLandmarks(170, 10)),
      makePoseFrame(2000, gobletNormLandmarks(130, 20)),
      makePoseFrame(3000, gobletNormLandmarks(85, 55)),
      makePoseFrame(4000, gobletNormLandmarks(130, 20)),
      makePoseFrame(5000, gobletNormLandmarks(170, 10)),
    ];

    const results = frames.map((frame) => session.processFrame(frame));
    expect(results[2]?.phase).toBe('bottom');
    expect(results[2]?.violations).toEqual([
      {
        mistake_code: 'GOBLET_TORSO_LEAN',
        severity: 'warning',
        joint: ['hip', 'shoulder', 'shoulder'],
        side: 'left',
        measured_angle_deg: 55,
      },
    ]);
    expect(results[4]?.rep_count).toBe(1);

    const summary = session.finish(6000);
    expect(summary.rep_count).toBe(1);
    expect(summary.rep_events).toHaveLength(1);
    expect(summary.issues).toEqual([
      {
        mistake_code: 'GOBLET_TORSO_LEAN',
        rep_no: 1,
        offset_ms: 2000,
        severity: 'warning',
        measured_angle_deg: 55,
      },
    ]);
  });
});

const SEED_03_PATH = path.resolve(__dirname, '../../database/postgresql/seeds/03_exercises.sql');

const EXPECTED_FIFTEEN_SLUGS = [
  'barbell-back-squat',
  'barbell-bench-press',
  'barbell-curl',
  'barbell-row',
  'bulgarian-split-squat',
  'conventional-deadlift',
  'dumbbell-bench-press',
  'dumbbell-row',
  'goblet-squat',
  'overhead-press',
  'plank',
  'pull-up',
  'push-up',
  'romanian-deadlift',
  'walking-lunge',
] as const;

const V1_SIX_SLUGS = [
  'barbell-back-squat',
  'barbell-curl',
  'conventional-deadlift',
  'overhead-press',
  'push-up',
  'walking-lunge',
] as const;

const V2_NINE_SLUGS = [
  'barbell-bench-press',
  'barbell-row',
  'bulgarian-split-squat',
  'dumbbell-bench-press',
  'dumbbell-row',
  'goblet-squat',
  'plank',
  'pull-up',
  'romanian-deadlift',
] as const;

function readSqlSection(sql: string, tableName: string): string {
  const start = sql.indexOf(`INSERT INTO ${tableName}`);
  if (start === -1) throw new Error(`Không tìm thấy khối INSERT INTO ${tableName}`);
  const end = sql.indexOf(';', start);
  if (end === -1) throw new Error(`Không tìm thấy dấu ; kết thúc khối ${tableName}`);
  return sql.slice(start, end);
}

function parseSeedMistakesBySlug(sql: string): Map<string, Set<string>> {
  const block = readSqlSection(sql, 'catalog.exercise_mistakes');
  const pattern = /\('([a-z0-9-]+)',\s*'([A-Z][A-Z0-9_]*)',/g;
  const map = new Map<string, Set<string>>();
  for (const match of block.matchAll(pattern)) {
    const slug = match[1];
    const code = match[2];
    if (slug === undefined || code === undefined) continue;
    const set = map.get(slug) ?? new Set<string>();
    set.add(code);
    map.set(slug, set);
  }
  return map;
}

function parseSeedAiTrackedSlugs(sql: string): string[] {
  const block = readSqlSection(sql, 'catalog.exercises');
  const slugs: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    const match = /^\s*\('([a-z0-9-]+)',.*,\s*(true|false)\s*\),?\s*$/.exec(line);
    if (match?.[1] !== undefined && match[2] === 'true') slugs.push(match[1]);
  }
  return slugs.sort();
}

function mustGetRule(exercises: Record<string, ExerciseRule>, slug: string): ExerciseRule {
  const rule = exercises[slug];
  if (rule === undefined) throw new Error(`Thiếu luật cho bài ${slug}`);
  return rule;
}

describe('File thật shared/constants/pose-rules.json & đối chiếu seed (spec fe-pose-rules-v2 §5)', () => {
  const rawPoseRules: unknown = require('../../shared/constants/pose-rules.json');
  const seedSql = fs.readFileSync(SEED_03_PATH, 'utf8');

  it('FPRV-01 đọc file pose-rules.json thật qua validatePoseRules: đủ 15 slug, source không rỗng và đúng cấu trúc v2', () => {
    const validated = validatePoseRules(rawPoseRules);
    const { exercises } = validated;

    expect(validated).toBe(rawPoseRules);
    expect(validated.version).toBe(1);
    expect(validated.min_visibility).toBe(0.5);
    expect(Object.keys(exercises).sort()).toEqual([...EXPECTED_FIFTEEN_SLUGS]);

    for (const slug of EXPECTED_FIFTEEN_SLUGS) {
      const rule = mustGetRule(exercises, slug);
      expect(rule.source.trim().length).toBeGreaterThan(0);
    }

    // Spec §6: giữ nguyên ngưỡng đã hiệu chỉnh của push-up.
    expect(mustGetRule(exercises, 'push-up').rep?.extended_deg).toBe(150);

    expect(mustGetRule(exercises, 'plank')).toMatchObject({
      mode: 'isometric',
      view: 'side',
      rep: null,
      hold_joint: ['shoulder', 'hip', 'ankle'],
      checks: [
        {
          mistake_code: 'PLANK_HIP_SAG',
          joint: ['shoulder', 'hip', 'ankle'],
          min_deg: 160,
          max_deg: null,
          phases: ['hold'],
          severity: 'warning',
        },
        {
          type: 'segment_tilt',
          mistake_code: 'PLANK_HIP_PIKE',
          segment: ['shoulder', 'hip'],
          axis: 'horizontal',
          min_deg: null,
          max_deg: 25,
          phases: ['hold'],
          severity: 'warning',
        },
      ],
    });

    expect(mustGetRule(exercises, 'conventional-deadlift').checks).toEqual([
      {
        type: 'x_alignment',
        mistake_code: 'DEADLIFT_BAR_DRIFT',
        points: ['wrist', 'ankle'],
        max_ratio: 0.45,
        phases: ['concentric', 'top', 'eccentric'],
        severity: 'warning',
      },
    ]);

    expect(mustGetRule(exercises, 'overhead-press').checks).toEqual([
      {
        mistake_code: 'OHP_LUMBAR_ARCH',
        joint: ['shoulder', 'hip', 'knee'],
        min_deg: 160,
        max_deg: null,
        phases: ['concentric', 'top', 'eccentric'],
        severity: 'warning',
      },
      {
        type: 'x_alignment',
        mistake_code: 'OHP_BAR_FORWARD',
        points: ['wrist', 'shoulder'],
        max_ratio: 0.4,
        phases: ['concentric', 'top'],
        severity: 'warning',
      },
    ]);

    expect(mustGetRule(exercises, 'goblet-squat').checks).toEqual([
      {
        type: 'segment_tilt',
        mistake_code: 'GOBLET_TORSO_LEAN',
        segment: ['hip', 'shoulder'],
        axis: 'vertical',
        min_deg: null,
        max_deg: 45,
        phases: ['eccentric', 'bottom', 'concentric'],
        severity: 'warning',
      },
    ]);

    expect(mustGetRule(exercises, 'romanian-deadlift').checks).toEqual([
      {
        mistake_code: 'RDL_KNEE_BEND',
        joint: ['hip', 'knee', 'ankle'],
        min_deg: 140,
        max_deg: null,
        phases: ['eccentric', 'bottom', 'concentric'],
        severity: 'warning',
      },
    ]);

    expect(mustGetRule(exercises, 'dumbbell-row').checks).toEqual([
      {
        type: 'segment_tilt',
        mistake_code: 'DB_ROW_ROUNDED_BACK',
        segment: ['hip', 'shoulder'],
        axis: 'horizontal',
        min_deg: null,
        max_deg: 55,
        phases: ['concentric', 'top', 'eccentric'],
        severity: 'warning',
      },
    ]);

    expect(mustGetRule(exercises, 'barbell-row').checks).toEqual([
      {
        type: 'segment_tilt',
        mistake_code: 'BB_ROW_BODY_ENGLISH',
        segment: ['hip', 'shoulder'],
        axis: 'horizontal',
        min_deg: null,
        max_deg: 60,
        phases: ['concentric', 'top', 'eccentric'],
        severity: 'warning',
      },
    ]);

    const pullUpRule = mustGetRule(exercises, 'pull-up');
    expect(pullUpRule.rep?.partial_mistake_code).toBe('PULLUP_PARTIAL_ROM');
    expect(pullUpRule.checks).toEqual([
      {
        mistake_code: 'PULLUP_KIPPING',
        joint: ['shoulder', 'hip', 'knee'],
        min_deg: 150,
        max_deg: null,
        phases: ['concentric', 'top', 'eccentric'],
        severity: 'warning',
      },
    ]);
  });

  it('FPRV-02 100% mistake_code và partial_mistake_code của 15 bài khớp catalog.exercise_mistakes trong 03_exercises.sql', () => {
    const mistakesBySlug = parseSeedMistakesBySlug(seedSql);
    expect(mistakesBySlug.size).toBeGreaterThan(0);

    let checkedCodesCount = 0;
    for (const [slug, rule] of Object.entries(POSE_RULES.exercises)) {
      const codes = rule.checks.map((check) => check.mistake_code);
      if (rule.rep?.partial_mistake_code != null) codes.push(rule.rep.partial_mistake_code);
      if (codes.length === 0) continue;

      const seedCodes = mistakesBySlug.get(slug);
      expect(seedCodes).toBeDefined();
      expect(seedCodes?.size ?? 0).toBeGreaterThan(0);
      for (const code of codes) {
        expect(seedCodes?.has(code)).toBe(true);
        checkedCodesCount += 1;
      }
    }
    expect(checkedCodesCount).toBeGreaterThanOrEqual(16);
  });

  it('FPRV-03 mọi bài supports_ai_tracking = true (14 bài) trong 03_exercises.sql đều trả true qua canUseAiTrainer', () => {
    const aiTrackedSlugs = parseSeedAiTrackedSlugs(seedSql);
    expect(aiTrackedSlugs).toHaveLength(14);

    for (const slug of aiTrackedSlugs) {
      expect(hasAiRules(slug)).toBe(true);
      expect(canUseAiTrainer({ slug, supports_ai_tracking: true })).toBe(true);
    }

    expect(canUseAiTrainer({ slug: 'incline-dumbbell-press', supports_ai_tracking: true })).toBe(false);
    expect(canUseAiTrainer({ slug: 'leg-press', supports_ai_tracking: true })).toBe(false);
  });

  it('FPRV-15 tương thích ngược API công khai @/utils/pose trên danh mục thật 15 bài', () => {
    expect(POSE_RULES).toEqual(rawPoseRules);
    expect(AI_RULE_SLUGS).toEqual([...EXPECTED_FIFTEEN_SLUGS]);
    expect(AI_RULE_SLUGS).toHaveLength(15);
    expect(Object.isFrozen(AI_RULE_SLUGS)).toBe(true);

    for (const slug of [...V1_SIX_SLUGS, ...V2_NINE_SLUGS]) {
      const rule = getPoseRules(slug);
      expect(rule).not.toBeNull();
      expect(rule?.view).toBe('side');
    }

    expect(getPoseRules('incline-dumbbell-press')).toBeNull();
    expect(getPoseRules('__proto__')).toBeNull();

    expect(canUseAiTrainer({ slug: 'walking-lunge', supports_ai_tracking: false })).toBe(false);
    expect(canUseAiTrainer({ slug: 'barbell-back-squat', supports_ai_tracking: false })).toBe(false);
    expect(canUseAiTrainer({ slug: 'plank', supports_ai_tracking: false })).toBe(false);
  });
});

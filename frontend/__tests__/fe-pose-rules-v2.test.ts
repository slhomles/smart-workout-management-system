import {
  checkPose,
  evaluateChecks,
  LANDMARK_INDEX,
  measureKneeValgus,
  measureSegmentTilt,
  measureXAlignment,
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

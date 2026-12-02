import { PoseRulesError, validatePoseRules } from '@/utils/pose';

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

/// <reference types="node" />
/**
 * Test biên dung sai `margin_deg` (spec fe-pose-engine-v3 §2.2, §5: PENG-01..PENG-04).
 */
import fs from 'fs';
import path from 'path';

import { createPoseSession } from '@/screens/ai-trainer/pose-session';
import type { PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import {
  createMarginGate,
  PoseRulesError,
  validatePoseRules,
  type ExerciseRule,
  type FormCheck,
  type PoseFrameContext,
} from '@/utils/pose';

import { NOBODY, SEQ, TR, withVisibility } from '../test-utils/fe-ai-trainer-pose-data';
import { sqWithTilt, TILT_MARGIN_CODE, TILT_MARGIN_RULE, tiltLandmarks } from '../test-utils/fe-pose-engine-v3-data';

type JsonObject = Record<string, unknown>;

type MarginContractStep = {
  value: number | null;
  in_phase: boolean;
  expect_violation: boolean;
};

type MarginContractCase = {
  id: string;
  check: {
    type: 'joint_angle' | 'segment_tilt';
    min_deg: number | null;
    max_deg: number | null;
    margin_deg: number;
  };
  steps: MarginContractStep[];
};

type MarginContractFile = {
  schema: string;
  cases: MarginContractCase[];
};

const MARGIN_CASES_PATH = path.resolve(__dirname, '../../shared/eval-contracts/margin-cases.v1.json');
const MARGIN_CONTRACT = JSON.parse(fs.readFileSync(MARGIN_CASES_PATH, 'utf8')) as MarginContractFile;

const BASE_RULES_FIXTURE: JsonObject = {
  version: 1,
  min_visibility: 0.5,
  exercises: {
    'barbell-back-squat': {
      source: 'test margin_deg',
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
          mistake_code: 'SQUAT_BACK_ROUNDING',
          joint: ['shoulder', 'hip', 'knee'],
          min_deg: 40,
          max_deg: null,
          phases: ['eccentric', 'bottom'],
          severity: 'critical',
        },
        {
          type: 'joint_angle',
          mistake_code: 'SQUAT_TORSO_COLLAPSE',
          joint: ['shoulder', 'hip', 'knee'],
          min_deg: 50,
          max_deg: null,
          phases: ['bottom'],
          severity: 'warning',
        },
        {
          type: 'segment_tilt',
          mistake_code: 'GOBLET_TORSO_LEAN',
          segment: ['hip', 'shoulder'],
          axis: 'vertical',
          min_deg: null,
          max_deg: 25,
          phases: ['eccentric', 'bottom'],
          severity: 'warning',
        },
        {
          type: 'x_alignment',
          mistake_code: 'OHP_BAR_FORWARD',
          points: ['wrist', 'shoulder'],
          max_ratio: 0.4,
          phases: ['concentric'],
          severity: 'warning',
        },
        {
          type: 'knee_valgus',
          mistake_code: 'SQUAT_KNEE_VALGUS',
          min_ratio: 0.7,
          phases: ['bottom'],
          severity: 'critical',
        },
      ],
    },
  },
};

function cloneFixture(): JsonObject {
  return JSON.parse(JSON.stringify(BASE_RULES_FIXTURE)) as JsonObject;
}

function getCheck(file: JsonObject, index: number): JsonObject {
  const exercises = file.exercises as Record<string, JsonObject>;
  const checks = exercises['barbell-back-squat']?.checks as JsonObject[];
  const check = checks[index];
  if (check === undefined) throw new RangeError(`không có check ${index}`);
  return check;
}

function captureValidationError(raw: unknown): unknown {
  try {
    validatePoseRules(raw);
  } catch (error) {
    return error;
  }
  return null;
}

function contractCaseToCheck(contractCase: MarginContractCase): FormCheck {
  const { type, min_deg, max_deg, margin_deg } = contractCase.check;
  if (type === 'segment_tilt') {
    return {
      type: 'segment_tilt',
      mistake_code: 'CONTRACT_TILT',
      segment: ['hip', 'shoulder'],
      axis: 'vertical',
      min_deg,
      max_deg,
      margin_deg,
      phases: ['bottom'],
      severity: 'warning',
    };
  }
  return {
    type: 'joint_angle',
    mistake_code: 'CONTRACT_ANGLE',
    joint: ['shoulder', 'hip', 'knee'],
    min_deg,
    max_deg,
    margin_deg,
    phases: ['bottom'],
    severity: 'warning',
  };
}

function runSession(
  rule: ExerciseRule,
  frames: readonly PoseFrame[],
  options: { margin?: boolean; stabilizer?: boolean } = {},
): PoseSessionResult {
  const session = createPoseSession({
    rule,
    minVisibility: 0.5,
    margin: options.margin,
    stabilizer: options.stabilizer,
  });
  frames.forEach((frame) => session.processFrame(frame));
  return session.finish(20000);
}

describe('PENG-01: validatePoseRules kiểm margin_deg', () => {
  it('PENG-01 luật không có margin_deg và các giá trị hợp lệ 0, 5, 20 trên joint_angle và segment_tilt trả đúng object', () => {
    const withoutMargin = cloneFixture();
    expect(validatePoseRules(withoutMargin)).toBe(withoutMargin);

    for (const marginDeg of [0, 5, 20]) {
      const raw = cloneFixture();
      // Check 0: joint_angle không ghi type; check 1: joint_angle ghi rõ type; check 2: segment_tilt.
      getCheck(raw, 0).margin_deg = marginDeg;
      getCheck(raw, 1).margin_deg = marginDeg;
      getCheck(raw, 2).margin_deg = marginDeg;
      expect(validatePoseRules(raw)).toBe(raw);
    }
  });

  it.each([
    { label: 'âm (-1) trên joint_angle', checkIndex: 0, value: -1 },
    { label: 'vượt 20 (20.5) trên joint_angle', checkIndex: 0, value: 20.5 },
    { label: 'NaN trên joint_angle', checkIndex: 1, value: Number.NaN },
    { label: 'Infinity trên segment_tilt', checkIndex: 2, value: Number.POSITIVE_INFINITY },
    { label: 'chuỗi "5" trên joint_angle', checkIndex: 0, value: '5' },
    { label: 'boolean true trên segment_tilt', checkIndex: 2, value: true },
    { label: 'null trên segment_tilt', checkIndex: 2, value: null },
    { label: 'đặt trên x_alignment (5)', checkIndex: 3, value: 5 },
    { label: 'đặt trên x_alignment (0)', checkIndex: 3, value: 0 },
    { label: 'đặt trên knee_valgus (5)', checkIndex: 4, value: 5 },
    { label: 'đặt trên knee_valgus (0)', checkIndex: 4, value: 0 },
  ])('PENG-01 giá trị không hợp lệ: $label ném PoseRulesError đúng path', ({ checkIndex, value }) => {
    const raw = cloneFixture();
    getCheck(raw, checkIndex).margin_deg = value;
    const expectedPath = `exercises.barbell-back-squat.checks.${checkIndex}.margin_deg`;

    const error = captureValidationError(raw);
    expect(error).toBeInstanceOf(PoseRulesError);
    if (!(error instanceof PoseRulesError)) return;
    expect(error.path).toBe(expectedPath);
    expect(error.message).toContain(`"${expectedPath}"`);
  });
});

describe('PENG-02: createMarginGate chạy toàn bộ ca trong shared/eval-contracts/margin-cases.v1.json', () => {
  it('PENG-02 hợp đồng margin-cases.v1.json đúng schema và không rỗng', () => {
    expect(MARGIN_CONTRACT.schema).toBe('sw-margin-cases/v1');
    expect(MARGIN_CONTRACT.cases.length).toBeGreaterThanOrEqual(5);
  });

  it.each(MARGIN_CONTRACT.cases)('PENG-02 ca "$id" cho đúng expect_violation ở từng bước', (contractCase) => {
    const gate = createMarginGate();
    const check = contractCaseToCheck(contractCase);

    for (const step of contractCase.steps) {
      const phase = step.in_phase ? 'bottom' : 'top';
      const measureFn = () =>
        contractCase.check.type === 'joint_angle' && step.value !== null
          ? { side: 'left' as const, angle_deg: step.value }
          : null;
      const frame: PoseFrameContext | undefined =
        contractCase.check.type === 'segment_tilt'
          ? { landmarks: step.value === null ? [] : tiltLandmarks(step.value, 'vertical'), minVisibility: 0.5 }
          : undefined;

      const violations = gate.evaluate([check], phase, measureFn, frame);
      expect(violations.length > 0).toBe(step.expect_violation);
      if (step.expect_violation && step.value !== null) {
        expect(violations[0]?.mistake_code).toBe(check.mistake_code);
        expect(violations[0]?.measured_angle_deg).toBeCloseTo(step.value, 1);
      }
    }
  });

  it('PENG-02 hai cổng margin giữ trạng thái độc lập và reset() xoá trạng thái đang vi phạm', () => {
    const check: FormCheck = {
      mistake_code: 'ANGLE_MIN',
      joint: ['shoulder', 'hip', 'knee'],
      min_deg: 160,
      max_deg: null,
      margin_deg: 5,
      phases: ['bottom'],
      severity: 'warning',
    };
    const gateA = createMarginGate();
    const gateB = createMarginGate();

    expect(gateA.evaluate([check], 'bottom', () => ({ side: 'left', angle_deg: 154 }))).toHaveLength(1);
    expect(gateB.evaluate([check], 'bottom', () => ({ side: 'left', angle_deg: 158 }))).toHaveLength(0);
    expect(gateA.evaluate([check], 'bottom', () => ({ side: 'left', angle_deg: 158 }))).toHaveLength(1);

    gateA.reset();
    expect(gateA.evaluate([check], 'bottom', () => ({ side: 'left', angle_deg: 158 }))).toHaveLength(0);
  });
});

describe('PENG-03: margin_deg trong createPoseSession', () => {
  it('PENG-03 segment_tilt max 25 margin 5: 29 → 31 → ngoài pha → 27; rồi thiếu khớp và mất người đều reset', () => {
    const session = createPoseSession({ rule: TILT_MARGIN_RULE, minVisibility: 0.5, stabilizer: false });

    // Bắt đầu đứng thẳng ở pha top.
    expect(session.processFrame(sqWithTilt(1000, 170, 0)).phase).toBe('top');

    // Pha eccentric: 29° (<= 30°) không lỗi -> 31° (> 30°) vào lỗi -> 27° (> 25°) giữ lỗi.
    const f29 = session.processFrame(sqWithTilt(2000, 140, 29));
    expect(f29.phase).toBe('eccentric');
    expect(f29.violations).toEqual([]);

    const f31 = session.processFrame(sqWithTilt(3000, 140, 31));
    expect(f31.violations.map((v) => v.mistake_code)).toEqual([TILT_MARGIN_CODE]);

    const fHold27 = session.processFrame(sqWithTilt(3500, 140, 27));
    expect(fHold27.violations.map((v) => v.mistake_code)).toEqual([TILT_MARGIN_CODE]);

    // Khung ngoài pha (top, gối 170°): không lỗi và reset trạng thái margin.
    const fOutOfPhase = session.processFrame(sqWithTilt(4000, 170, 31));
    expect(fOutOfPhase.phase).toBe('top');
    expect(fOutOfPhase.violations).toEqual([]);

    // Quay lại pha eccentric ở 27°: đã reset nên chưa vượt 25 + 5 = 30° -> không lỗi.
    const fAfterOutOfPhase = session.processFrame(sqWithTilt(5000, 140, 27));
    expect(fAfterOutOfPhase.phase).toBe('eccentric');
    expect(fAfterOutOfPhase.violations).toEqual([]);

    // Vào lỗi lại ở 31°, rồi khung trong pha thiếu khớp vai -> reset -> 27° không lỗi.
    expect(session.processFrame(sqWithTilt(6000, 140, 31)).violations).toHaveLength(1);
    const missingShoulder = withVisibility(sqWithTilt(7000, 140, 31), 'shoulder', 'left', 0.1);
    const fMissingJoint = session.processFrame(missingShoulder);
    expect(fMissingJoint.is_body_visible).toBe(true);
    expect(fMissingJoint.phase).toBe('eccentric');
    expect(fMissingJoint.violations).toEqual([]);
    expect(session.processFrame(sqWithTilt(8000, 140, 27)).violations).toEqual([]);

    // Vào lỗi lại ở 31°, rồi khung ẩn người -> reset -> 27° không lỗi.
    expect(session.processFrame(sqWithTilt(9000, 140, 31)).violations).toHaveLength(1);
    expect(session.processFrame(NOBODY(9500)).is_body_visible).toBe(false);
    expect(session.processFrame(sqWithTilt(10000, 140, 27)).violations).toEqual([]);
  });

  it('PENG-03 margin đặt trước debounce khi bật stabilizer', () => {
    const session = createPoseSession({ rule: TILT_MARGIN_RULE, minVisibility: 0.5, stabilizer: true });
    session.processFrame(sqWithTilt(1000, 170, 0));

    // Ở 29° kéo dài 300 ms (> 150 ms debounce) vẫn không được báo lỗi nhờ cổng margin đứng trước.
    expect(session.processFrame(sqWithTilt(1200, 140, 29)).violations).toEqual([]);
    expect(session.processFrame(sqWithTilt(1400, 140, 29)).violations).toEqual([]);
    expect(session.processFrame(sqWithTilt(1600, 140, 29)).violations).toEqual([]);

    // Vượt 30° ở 1700 ms (chưa đủ 150 ms debounce) -> chưa báo; tới 1900 ms (đủ >= 150 ms) -> báo lỗi.
    expect(session.processFrame(sqWithTilt(1700, 140, 31)).violations).toEqual([]);
    const debounced = session.processFrame(sqWithTilt(1900, 140, 31));
    expect(debounced.violations.map((v) => v.mistake_code)).toEqual([TILT_MARGIN_CODE]);
  });
});

describe('PENG-04: tương thích ngược khi không có margin hoặc margin_deg = 0', () => {
  const TR_ZERO_MARGIN: ExerciseRule = {
    ...TR,
    checks: TR.checks.map((check) => ({ ...check, margin_deg: 0 })),
  };

  it('PENG-04 luật không có margin_deg trên SEQ cho PoseSessionResult toEqual khi tắt cổng margin', () => {
    for (const stabilizer of [false, true]) {
      const withDefault = runSession(TR, SEQ, { stabilizer });
      const withMarginOn = runSession(TR, SEQ, { margin: true, stabilizer });
      const withMarginOff = runSession(TR, SEQ, { margin: false, stabilizer });

      expect(withDefault).toEqual(withMarginOff);
      expect(withMarginOn).toEqual(withMarginOff);
    }
  });

  it('PENG-04 luật có margin_deg = 0 trên SEQ cho PoseSessionResult toEqual khi tắt cổng margin', () => {
    for (const stabilizer of [false, true]) {
      const withDefault = runSession(TR_ZERO_MARGIN, SEQ, { stabilizer });
      const withMarginOn = runSession(TR_ZERO_MARGIN, SEQ, { margin: true, stabilizer });
      const withMarginOff = runSession(TR_ZERO_MARGIN, SEQ, { margin: false, stabilizer });

      expect(withDefault).toEqual(withMarginOff);
      expect(withMarginOn).toEqual(withMarginOff);
    }
  });
});

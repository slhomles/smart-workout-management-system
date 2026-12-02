import { REP_VIBRATION_MS, WARNING_VIBRATION_MS } from '@/screens/ai-trainer/constants';
import { createPoseSession } from '@/screens/ai-trainer/pose-session';
import { createTrainerEngine, type EngineStep, type TrainerEngine } from '@/screens/ai-trainer/trainer-engine';
import type { PoseFrame } from '@/types/ai-trainer';
import {
  angleDeg,
  createPoseStabilizer,
  DEFAULT_STABILIZER_CONFIG,
  evaluateChecks,
  LANDMARK_INDEX,
  measureJoint,
  type FormCheck,
  type JointMeasurement,
  type JointTriple,
  type Landmark,
  type PoseViolation,
  type RepEvent,
  type Side,
} from '@/utils/pose';
import { px, SEQ, sq, TR, withVisibility } from '../test-utils/fe-ai-trainer-pose-data';
import {
  buildDropoutSquatSequence,
  buildEngineSpikeSequence,
  buildNoisySquatSequence,
  createSeededRng,
  nextGaussian,
  STEP_30FPS_MS,
} from '../test-utils/fe-pose-stabilizer-data';

const LEG: JointTriple = ['hip', 'knee', 'ankle'];
const MIN_VISIBILITY = 0.5;
const SEGMENT_LENGTH = 200;
const RAD_PER_DEG = Math.PI / 180;

function hasAtMost2Decimals(value: number): boolean {
  return Math.round(value * 100) / 100 === value;
}

function stdDev(values: readonly number[]): number {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Tạo 33 landmark có cả 2 chân trái/phải với góc gối và visibility riêng từng bên. */
function makeTwoSideLegLandmarks(opts: {
  leftDeg: number;
  rightDeg: number;
  leftVis: number;
  rightVis: number;
}): Landmark[] {
  const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }));
  const setLeg = (side: Side, deg: number, visibility: number) => {
    const hip = { x: 500, y: 500, visibility };
    const knee = { x: 500 + SEGMENT_LENGTH, y: 500, visibility };
    const rad = (180 - deg) * RAD_PER_DEG;
    const ankle = {
      x: knee.x + SEGMENT_LENGTH * Math.cos(rad),
      y: knee.y + SEGMENT_LENGTH * Math.sin(rad),
      visibility,
    };
    landmarks[LANDMARK_INDEX.hip[side]] = hip;
    landmarks[LANDMARK_INDEX.knee[side]] = knee;
    landmarks[LANDMARK_INDEX.ankle[side]] = ankle;
  };
  setLeg('left', opts.leftDeg, opts.leftVis);
  setLeg('right', opts.rightDeg, opts.rightVis);
  return landmarks;
}

describe('PoseStabilizer.measureJoint (spec fe-pose-stabilizer §2.2, §5)', () => {
  it('FPST-01 median-3 chặn hoàn toàn spike 1 khung ±50° ở 30fps', () => {
    const stabilizer = createPoseStabilizer();
    const baseline = createPoseStabilizer();
    const trend = [125, 124, 123, 122, 121, 120, 119, 118, 117, 116];
    const withPositiveSpike = trend.map((deg, idx) => (idx === 4 ? deg + 50 : deg));

    const outputs = withPositiveSpike.map((deg, idx) => {
      const frame = px(sq(idx * STEP_30FPS_MS, deg, 170));
      const measured = stabilizer.measureJoint(frame, LEG, {
        tMs: idx * STEP_30FPS_MS,
        minVisibility: MIN_VISIBILITY,
      });
      expect(measured).not.toBeNull();
      return measured?.angle_deg ?? Number.NaN;
    });
    const cleanOutputs = trend.map((deg, idx) => {
      const frame = px(sq(idx * STEP_30FPS_MS, deg, 170));
      return baseline.measureJoint(frame, LEG, {
        tMs: idx * STEP_30FPS_MS,
        minVisibility: MIN_VISIBILITY,
      })?.angle_deg ?? Number.NaN;
    });

    trend.forEach((expectedDeg, idx) => {
      const actualDeg = outputs[idx] ?? Number.NaN;
      const cleanDeg = cleanOutputs[idx] ?? Number.NaN;
      expect(Math.abs(actualDeg - expectedDeg)).toBeLessThanOrEqual(5);
      expect(Math.abs(actualDeg - cleanDeg)).toBeLessThanOrEqual(2);
    });

    const negStabilizer = createPoseStabilizer();
    const withNegativeSpike = [120, 120, 120, 70, 120, 120];
    const negOutputs = withNegativeSpike.map((deg, idx) => {
      const frame = px(sq(idx * STEP_30FPS_MS, deg, 170));
      return negStabilizer.measureJoint(frame, LEG, {
        tMs: idx * STEP_30FPS_MS,
        minVisibility: MIN_VISIBILITY,
      })?.angle_deg;
    });
    expect(negOutputs).toEqual([120, 120, 120, 120, 120, 120]);
  });

  it('FPST-02 giảm độ lệch chuẩn rung Gaussian ±10° quanh 120° xuống < 60% và làm tròn 2 chữ số', () => {
    const rng = createSeededRng(20261202);
    const stabilizer = createPoseStabilizer();
    const rawAngles: number[] = [];
    const filteredAngles: number[] = [];

    for (let i = 0; i < 120; i += 1) {
      const rawDeg = Math.min(175, Math.max(5, 120 + nextGaussian(rng) * 10));
      const frame = px(sq(i * STEP_30FPS_MS, rawDeg, 170));
      const rawMeasured = measureJoint(frame, LEG, MIN_VISIBILITY);
      const stabilized = stabilizer.measureJoint(frame, LEG, {
        tMs: i * STEP_30FPS_MS,
        minVisibility: MIN_VISIBILITY,
      });
      expect(rawMeasured).not.toBeNull();
      expect(stabilized).not.toBeNull();
      const angle = stabilized?.angle_deg ?? Number.NaN;
      expect(hasAtMost2Decimals(angle)).toBe(true);
      rawAngles.push(rawMeasured?.angle_deg ?? Number.NaN);
      filteredAngles.push(angle);
    }

    const rawStd = stdDev(rawAngles);
    const filteredStd = stdDev(filteredAngles);
    expect(rawStd).toBeGreaterThan(7);
    expect(filteredStd).toBeLessThan(rawStd * 0.6);
  });

  it('FPST-03 reset bộ lọc ngay khi khoảng trống >= maxGapMs (500ms) và trả đúng 90', () => {
    const stabilizer = createPoseStabilizer();
    for (let i = 0; i < 4; i += 1) {
      const tMs = i * STEP_30FPS_MS;
      const result = stabilizer.measureJoint(px(sq(tMs, 170, 170)), LEG, {
        tMs,
        minVisibility: MIN_VISIBILITY,
      });
      expect(result).toEqual({ side: 'left', angle_deg: 170 });
    }

    // Biên đúng bằng maxGapMs = 500ms (99 + 500 = 599ms): phải reset ngay, không bị kéo từ 170°.
    const atExactGap = stabilizer.measureJoint(px(sq(599, 90, 170)), LEG, {
      tMs: 599,
      minVisibility: MIN_VISIBILITY,
    });
    expect(atExactGap).toEqual({ side: 'left', angle_deg: 90 });

    // Khoảng trống < maxGapMs (599 + 499 = 1098ms): KHÔNG reset, bộ lọc kéo trễ từ 90°.
    const underGap = stabilizer.measureJoint(px(sq(1098, 170, 170)), LEG, {
      tMs: 1098,
      minVisibility: MIN_VISIBILITY,
    });
    expect(underGap?.angle_deg).toBeGreaterThan(90);
    expect(underGap?.angle_deg).toBeLessThan(170);

    // Khoảng trống > maxGapMs (1098 + 600 = 1698ms): reset ngay, trả đúng 140°.
    const overGap = stabilizer.measureJoint(px(sq(1698, 140, 170)), LEG, {
      tMs: 1698,
      minVisibility: MIN_VISIBILITY,
    });
    expect(overGap).toEqual({ side: 'left', angle_deg: 140 });
  });

  it('FPST-04 giữ nguyên bên trái khi dao động visibility trái/phải chênh < 0.15 trong 10 khung', () => {
    const stabilizer = createPoseStabilizer();
    const initial = makeTwoSideLegLandmarks({ leftDeg: 130, rightDeg: 95, leftVis: 0.85, rightVis: 0.76 });
    const first = stabilizer.measureJoint(initial, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY });
    expect(first?.side).toBe('left');

    for (let frameIdx = 1; frameIdx <= 10; frameIdx += 1) {
      const landmarks = makeTwoSideLegLandmarks({ leftDeg: 130, rightDeg: 95, leftVis: 0.76, rightVis: 0.85 });
      const measured = stabilizer.measureJoint(landmarks, LEG, {
        tMs: frameIdx * STEP_30FPS_MS,
        minVisibility: MIN_VISIBILITY,
      });
      expect(measured?.side).toBe('left');
      expect(measured?.angle_deg).toBe(130);
    }
  });

  it('FPST-05 đổi sang bên phải ở đúng khung thứ 3 khi dẫn >= 0.15, và đổi ngay khi bên trái < minVisibility', () => {
    // Nhánh 1: bên phải dẫn >= 0.15 liên tiếp 3 khung (kể cả biên 0.95 - 0.80 = 0.15).
    const stabilizer = createPoseStabilizer();
    const leftLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.85, rightVis: 0.7 });
    expect(stabilizer.measureJoint(leftLead, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY })?.side).toBe('left');

    const rightLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.8, rightVis: 0.95 });
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 33, minVisibility: MIN_VISIBILITY })?.side).toBe('left');
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 66, minVisibility: MIN_VISIBILITY })?.side).toBe('left');
    // Gián đoạn ở khung kế tiếp (chênh < 0.15) phải reset chuỗi đếm về 0.
    const smallLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.8, rightVis: 0.9 });
    expect(stabilizer.measureJoint(smallLead, LEG, { tMs: 99, minVisibility: MIN_VISIBILITY })?.side).toBe('left');

    // Dẫn bền lại đủ 3 khung liên tiếp mới đổi sang 'right' ở đúng khung thứ 3.
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 132, minVisibility: MIN_VISIBILITY })?.side).toBe('left');
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 165, minVisibility: MIN_VISIBILITY })?.side).toBe('left');
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 198, minVisibility: MIN_VISIBILITY })?.side).toBe('right');

    // Nhánh 2: bên trái tụt xuống < minVisibility → đổi ngay lập tức sang bên phải ở cùng khung đó.
    const dropStabilizer = createPoseStabilizer();
    expect(dropStabilizer.measureJoint(leftLead, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY })?.side).toBe('left');
    const leftDropped = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.45, rightVis: 0.6 });
    expect(dropStabilizer.measureJoint(leftDropped, LEG, { tMs: 33, minVisibility: MIN_VISIBILITY })?.side).toBe(
      'right',
    );
  });

  it('FPST-06 gọi lặp lại cùng (joint, tMs) trả đúng object cache, không cập nhật bộ lọc hay streak hai lần', () => {
    const repeated = createPoseStabilizer();
    const reference = createPoseStabilizer();

    const angles = [170, 120, 100, 130];
    angles.forEach((deg, idx) => {
      const tMs = idx * STEP_30FPS_MS;
      const frame = px(sq(tMs, deg, 170));
      const first = repeated.measureJoint(frame, LEG, { tMs, minVisibility: MIN_VISIBILITY });
      const second = repeated.measureJoint(frame, LEG, { tMs, minVisibility: MIN_VISIBILITY });
      const refResult = reference.measureJoint(frame, LEG, { tMs, minVisibility: MIN_VISIBILITY });
      expect(second).toBe(first);
      expect(first).toEqual(refResult);
    });

    // Kiểm tra streak hysteresis không bị cộng nhiều lần khi gọi lặp trên cùng một tMs.
    const streakStabilizer = createPoseStabilizer();
    const leftLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.85, rightVis: 0.7 });
    const rightLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.7, rightVis: 0.9 });
    expect(streakStabilizer.measureJoint(leftLead, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY })?.side).toBe('left');

    const c1 = streakStabilizer.measureJoint(rightLead, LEG, { tMs: 33, minVisibility: MIN_VISIBILITY });
    const c2 = streakStabilizer.measureJoint(rightLead, LEG, { tMs: 33, minVisibility: MIN_VISIBILITY });
    const c3 = streakStabilizer.measureJoint(rightLead, LEG, { tMs: 33, minVisibility: MIN_VISIBILITY });
    expect(c2).toBe(c1);
    expect(c3).toBe(c1);
    expect(c1?.side).toBe('left');
    // Khung 2 vẫn là 'left', khung 3 mới đổi sang 'right'.
    expect(streakStabilizer.measureJoint(rightLead, LEG, { tMs: 66, minVisibility: MIN_VISIBILITY })?.side).toBe(
      'left',
    );
    expect(streakStabilizer.measureJoint(rightLead, LEG, { tMs: 99, minVisibility: MIN_VISIBILITY })?.side).toBe(
      'right',
    );

    // Kết quả null cũng được cache trên cùng tMs.
    const hiddenFrame = px(withVisibility(sq(132, 120, 170), 'knee', 'left', 0.1));
    expect(streakStabilizer.measureJoint(hiddenFrame, LEG, { tMs: 132, minVisibility: MIN_VISIBILITY })).toBeNull();
    expect(streakStabilizer.measureJoint(leftLead, LEG, { tMs: 132, minVisibility: MIN_VISIBILITY })).toBeNull();
  });
});

describe('measureJoint với use3d và fallback 2D (spec fe-pose-stabilizer §2.1, §5)', () => {
  function make3dLegLandmarks(includeZ: boolean): { landmarks: Landmark[]; hip: Landmark; knee: Landmark; ankle: Landmark } {
    const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }));
    const hip: Landmark = includeZ ? { x: 0, y: 0, z: 0, visibility: 0.9 } : { x: 0, y: 0, visibility: 0.9 };
    const knee: Landmark = includeZ ? { x: 1, y: 0, z: 0, visibility: 0.9 } : { x: 1, y: 0, visibility: 0.9 };
    const ankle: Landmark = includeZ ? { x: 2, y: 0.1, z: 2, visibility: 0.9 } : { x: 2, y: 0.1, visibility: 0.9 };
    landmarks[LANDMARK_INDEX.hip.left] = hip;
    landmarks[LANDMARK_INDEX.knee.left] = knee;
    landmarks[LANDMARK_INDEX.ankle.left] = ankle;
    return { landmarks, hip, knee, ankle };
  }

  it('FPST-11 trả đúng góc 3D khi đủ z và fallback 2D an toàn khi thiếu z', () => {
    const full3d = make3dLegLandmarks(true);
    const expected2d = angleDeg(full3d.hip, full3d.knee, full3d.ankle);
    const expected3d = angleDeg(full3d.hip, full3d.knee, full3d.ankle, { use3d: true });
    expect(expected2d).not.toBeNull();
    expect(expected3d).not.toBeNull();
    expect(Math.abs((expected2d ?? 0) - (expected3d ?? 0))).toBeGreaterThan(40);

    // landmarks.measureJoint: mặc định 2D, use3d: false là 2D, use3d: true là 3D.
    expect(measureJoint(full3d.landmarks, LEG, MIN_VISIBILITY)).toEqual({ side: 'left', angle_deg: expected2d });
    expect(measureJoint(full3d.landmarks, LEG, MIN_VISIBILITY, { use3d: false })).toEqual({
      side: 'left',
      angle_deg: expected2d,
    });
    expect(measureJoint(full3d.landmarks, LEG, MIN_VISIBILITY, { use3d: true })).toEqual({
      side: 'left',
      angle_deg: expected3d,
    });

    // stabilizer.measureJoint cũng hỗ trợ use3d.
    const stabilizer3d = createPoseStabilizer();
    expect(stabilizer3d.measureJoint(full3d.landmarks, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY, use3d: true })).toEqual({
      side: 'left',
      angle_deg: expected3d,
    });

    // Thiếu z ở tất cả các điểm → fallback 2D (không trả null).
    const noZ = make3dLegLandmarks(false);
    expect(measureJoint(noZ.landmarks, LEG, MIN_VISIBILITY, { use3d: true })).toEqual({
      side: 'left',
      angle_deg: expected2d,
    });
    const stabilizerFallback = createPoseStabilizer();
    expect(
      stabilizerFallback.measureJoint(noZ.landmarks, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY, use3d: true }),
    ).toEqual({
      side: 'left',
      angle_deg: expected2d,
    });

    // Thiếu z ở chỉ 1 điểm hoặc z không hữu hạn (NaN) → vẫn fallback 2D an toàn.
    const partialZ = make3dLegLandmarks(true);
    partialZ.landmarks[LANDMARK_INDEX.ankle.left] = { x: 2, y: 0.1, visibility: 0.9 };
    expect(measureJoint(partialZ.landmarks, LEG, MIN_VISIBILITY, { use3d: true })).toEqual({
      side: 'left',
      angle_deg: expected2d,
    });
    partialZ.landmarks[LANDMARK_INDEX.ankle.left] = { x: 2, y: 0.1, z: Number.NaN, visibility: 0.9 };
    expect(measureJoint(partialZ.landmarks, LEG, MIN_VISIBILITY, { use3d: true })).toEqual({
      side: 'left',
      angle_deg: expected2d,
    });
  });
});

describe('createPoseStabilizer: cấu hình mặc định và biên lỗi', () => {
  it('DEFAULT_STABILIZER_CONFIG khớp đúng giá trị mặc định trong spec', () => {
    expect(DEFAULT_STABILIZER_CONFIG).toEqual({
      medianWindow: 3,
      emaAlpha: 0.45,
      maxGapMs: 500,
      sideSwitchMargin: 0.15,
      sideSwitchFrames: 3,
      minRepMs: 400,
      minViolationMs: 150,
    });
  });

  it.each([0, -0.2, 1.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'ném RangeError khi emaAlpha = %s ngoài (0, 1]',
    (emaAlpha) => {
      expect(() => createPoseStabilizer({ emaAlpha })).toThrow(RangeError);
    },
  );

  it('kẹp medianWindow và sideSwitchFrames tối thiểu về 1', () => {
    const stabilizer = createPoseStabilizer({ medianWindow: 0, sideSwitchFrames: 0, emaAlpha: 1 });
    const leftLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.85, rightVis: 0.7 });
    const rightLead = makeTwoSideLegLandmarks({ leftDeg: 140, rightDeg: 100, leftVis: 0.7, rightVis: 0.9 });
    expect(stabilizer.measureJoint(leftLead, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY })).toEqual({
      side: 'left',
      angle_deg: 140,
    });
    // Với sideSwitchFrames kẹp = 1 và emaAlpha = 1, medianWindow = 1: đổi bên ngay ở khung dẫn đầu tiên và trả thẳng 100°.
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 33, minVisibility: MIN_VISIBILITY })).toEqual({
      side: 'right',
      angle_deg: 100,
    });
  });

  it('reset xoá trạng thái bộ lọc, hysteresis và cache của measureJoint', () => {
    const stabilizer = createPoseStabilizer();
    const leftLead = makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 100, leftVis: 0.85, rightVis: 0.7 });
    expect(stabilizer.measureJoint(leftLead, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY })).toEqual({
      side: 'left',
      angle_deg: 170,
    });
    stabilizer.reset();
    const rightLead = makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 100, leftVis: 0.7, rightVis: 0.85 });
    expect(stabilizer.measureJoint(rightLead, LEG, { tMs: 0, minVisibility: MIN_VISIBILITY })).toEqual({
      side: 'right',
      angle_deg: 100,
    });
  });
});

function makeViolation(overrides: Partial<PoseViolation> = {}): PoseViolation {
  return {
    mistake_code: 'SQUAT_BACK_ROUNDING',
    severity: 'warning',
    joint: ['shoulder', 'hip', 'knee'],
    side: 'left',
    measured_angle_deg: 65,
    ...overrides,
  };
}

function makeRepEvent(opts: {
  rep_no: number;
  eccentric_ms: number;
  pause_bottom_ms: number;
  concentric_ms: number;
  start_offset_ms?: number;
}): RepEvent {
  return {
    rep_no: opts.rep_no,
    start_offset_ms: opts.start_offset_ms ?? opts.rep_no * 1000,
    eccentric_ms: opts.eccentric_ms,
    pause_bottom_ms: opts.pause_bottom_ms,
    concentric_ms: opts.concentric_ms,
    pause_top_ms: 200,
    min_joint_angle_deg: 85,
    max_joint_angle_deg: 170,
    is_full_rom: true,
  };
}

describe('PoseStabilizer.debounceViolations, filterReps, reset (spec fe-pose-stabilizer §2.2, §5)', () => {
  it('FPST-07 lọc nháy 3 khung (~66ms < 150ms) và chỉ trả vi phạm khi kéo dài >= 150ms', () => {
    const stabilizer = createPoseStabilizer();
    const violation = makeViolation();

    // Pha 1: 3 khung liên tiếp (t=0, 33, 66ms → kéo dài 66ms < 150ms) rồi tắt ở t=99ms.
    for (const tMs of [0, 33, 66]) {
      expect(stabilizer.debounceViolations([violation], tMs)).toEqual([]);
    }
    expect(stabilizer.debounceViolations([], 99)).toEqual([]);

    // Pha 2: 7 khung liên tiếp từ t=132..330ms; bắt đầu từ t=132 nên mốc đạt >= 150ms là t=297 (165ms).
    const phase2Times = [132, 165, 198, 231, 264, 297, 330];
    phase2Times.forEach((tMs) => {
      const input = [violation];
      const output = stabilizer.debounceViolations(input, tMs);
      expect(output).not.toBe(input);
      if (tMs - 132 < 150) {
        expect(output).toEqual([]);
      } else {
        expect(output).toEqual([violation]);
      }
    });

    // Ca biên đúng 150ms với bước 50ms (0, 50, 100, 150).
    const boundaryStabilizer = createPoseStabilizer();
    expect(boundaryStabilizer.debounceViolations([violation], 0)).toEqual([]);
    expect(boundaryStabilizer.debounceViolations([violation], 50)).toEqual([]);
    expect(boundaryStabilizer.debounceViolations([violation], 100)).toEqual([]);
    expect(boundaryStabilizer.debounceViolations([violation], 150)).toEqual([violation]);

    // Hai mã khác nhau trong cùng khung có mốc bắt đầu khác nhau: chỉ mã đủ >= 150ms mới được trả.
    const multiStabilizer = createPoseStabilizer();
    const vBack = makeViolation({ mistake_code: 'SQUAT_BACK_ROUNDING' });
    const vDepth = makeViolation({
      mistake_code: 'SQUAT_SHALLOW_DEPTH',
      severity: 'info',
      joint: LEG,
      measured_angle_deg: 115,
    });
    expect(multiStabilizer.debounceViolations([vBack], 0)).toEqual([]);
    expect(multiStabilizer.debounceViolations([vBack], 50)).toEqual([]);
    expect(multiStabilizer.debounceViolations([vBack, vDepth], 100)).toEqual([]);
    expect(multiStabilizer.debounceViolations([vBack, vDepth], 150)).toEqual([vBack]);
    expect(multiStabilizer.debounceViolations([vBack, vDepth], 200)).toEqual([vBack]);
    expect(multiStabilizer.debounceViolations([vBack, vDepth], 250)).toEqual([vBack, vDepth]);
  });

  it('FPST-08 trả vi phạm ngay trên luồng khung thưa khi dt >= maxGapMs (500ms)', () => {
    const violation = makeViolation();

    // Luồng thưa dt = 600ms > 500ms.
    const sparse = createPoseStabilizer();
    expect(sparse.debounceViolations([], 0)).toEqual([]);
    const sparseInput = [violation];
    const sparseOut = sparse.debounceViolations(sparseInput, 600);
    expect(sparseOut).toEqual([violation]);
    expect(sparseOut).not.toBe(sparseInput);

    // Ca biên dt đúng bằng 500ms cũng trả ngay.
    const exactGap = createPoseStabilizer();
    expect(exactGap.debounceViolations([], 0)).toEqual([]);
    expect(exactGap.debounceViolations([violation], 500)).toEqual([violation]);

    // Ca đối chứng dt = 499ms < 500ms với vi phạm mới → không trả ngay.
    const underGap = createPoseStabilizer();
    expect(underGap.debounceViolations([], 0)).toEqual([]);
    expect(underGap.debounceViolations([violation], 499)).toEqual([]);
  });

  it('FPST-09 lọc bỏ rep nhiễu < minRepMs, đánh lại rep_no thành [1, 2] và không biến đổi đầu vào', () => {
    const stabilizer = createPoseStabilizer();
    const reps: RepEvent[] = [
      makeRepEvent({ rep_no: 1, start_offset_ms: 0, eccentric_ms: 600, pause_bottom_ms: 100, concentric_ms: 500 }),
      makeRepEvent({ rep_no: 2, start_offset_ms: 1500, eccentric_ms: 40, pause_bottom_ms: 20, concentric_ms: 40 }),
      makeRepEvent({ rep_no: 3, start_offset_ms: 2000, eccentric_ms: 450, pause_bottom_ms: 50, concentric_ms: 450 }),
      makeRepEvent({ rep_no: 4, start_offset_ms: 3500, eccentric_ms: 150, pause_bottom_ms: 50, concentric_ms: 150 }),
    ];
    const snapshot = reps.map((rep) => ({ ...rep }));

    const filtered = stabilizer.filterReps(reps);

    expect(filtered).toEqual([
      { ...snapshot[0], rep_no: 1 },
      { ...snapshot[2], rep_no: 2 },
    ]);
    expect(filtered.map((rep) => rep.rep_no)).toEqual([1, 2]);
    // Mảng và object đầu vào giữ nguyên, không bị biến đổi; object trả về là bản sao mới.
    expect(reps).toEqual(snapshot);
    expect(reps[2]?.rep_no).toBe(3);
    expect(filtered[0]).not.toBe(reps[0]);
    expect(filtered[1]).not.toBe(reps[2]);

    // Ca biên đúng 400ms được giữ lại, 399ms bị loại.
    const boundaryReps: RepEvent[] = [
      makeRepEvent({ rep_no: 1, eccentric_ms: 199, pause_bottom_ms: 0, concentric_ms: 200 }),
      makeRepEvent({ rep_no: 2, eccentric_ms: 200, pause_bottom_ms: 0, concentric_ms: 200 }),
    ];
    expect(stabilizer.filterReps(boundaryReps)).toEqual([{ ...boundaryReps[1], rep_no: 1 }]);
  });

  it('FPST-10 reset xoá sạch bộ lọc, hysteresis, cache và debounce như bộ lọc mới khởi tạo', () => {
    const stabilizerA = createPoseStabilizer();
    const violation = makeViolation();
    const leftLead170 = makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 100, leftVis: 0.85, rightVis: 0.7 });
    const rightLead170 = makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 100, leftVis: 0.7, rightVis: 0.9 });

    // Tích luỹ trạng thái: bộ lọc (góc 170°), hysteresis (đang left + streak 2 khung bên phải dẫn >= 0.15),
    // debounce (vi phạm liên tục >= 150ms và prevFrameMs = 165).
    for (const tMs of [0, 33, 66, 99]) {
      stabilizerA.measureJoint(leftLead170, LEG, { tMs, minVisibility: MIN_VISIBILITY });
      stabilizerA.debounceViolations([violation], tMs);
    }
    for (const tMs of [132, 165]) {
      const m = stabilizerA.measureJoint(rightLead170, LEG, { tMs, minVisibility: MIN_VISIBILITY });
      expect(m?.side).toBe('left');
    }
    expect(stabilizerA.debounceViolations([violation], 132)).toEqual([]);
    expect(stabilizerA.debounceViolations([violation], 165)).toEqual([violation]);

    stabilizerA.reset();
    const stabilizerB = createPoseStabilizer();

    // Chuỗi mới bắt đầu tại chính tMs = 165 (lộ cache), góc 90° (lộ bộ lọc 170°),
    // bên phải dẫn ngay khung đầu (lộ hysteresis/streak), cùng mã vi phạm với dt < 500 (lộ debounce).
    const sequence: { tMs: number; landmarks: Landmark[]; violations: PoseViolation[] }[] = [
      {
        tMs: 165,
        landmarks: makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 90, leftVis: 0.7, rightVis: 0.9 }),
        violations: [violation],
      },
      {
        tMs: 198,
        landmarks: makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 110, leftVis: 0.8, rightVis: 0.75 }),
        violations: [violation],
      },
      {
        tMs: 231,
        landmarks: makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 120, leftVis: 0.8, rightVis: 0.75 }),
        violations: [violation],
      },
      {
        tMs: 264,
        landmarks: makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 125, leftVis: 0.8, rightVis: 0.75 }),
        violations: [violation],
      },
      {
        tMs: 297,
        landmarks: makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 130, leftVis: 0.8, rightVis: 0.75 }),
        violations: [violation],
      },
      {
        tMs: 330,
        landmarks: makeTwoSideLegLandmarks({ leftDeg: 170, rightDeg: 135, leftVis: 0.8, rightVis: 0.75 }),
        violations: [violation],
      },
    ];

    sequence.forEach((step, idx) => {
      const mA = stabilizerA.measureJoint(step.landmarks, LEG, { tMs: step.tMs, minVisibility: MIN_VISIBILITY });
      const mB = stabilizerB.measureJoint(step.landmarks, LEG, { tMs: step.tMs, minVisibility: MIN_VISIBILITY });
      expect(mA).toEqual(mB);

      const vA = stabilizerA.debounceViolations(step.violations, step.tMs);
      const vB = stabilizerB.debounceViolations(step.violations, step.tMs);
      expect(vA).toEqual(vB);

      if (idx === 0) {
        expect(mA).toEqual({ side: 'right', angle_deg: 90 });
        expect(vA).toEqual([]);
      }
      if (step.tMs === 330) {
        expect(vA).toEqual([violation]);
      }
    });
  });
});

function runPoseSession(
  frames: readonly PoseFrame[],
  stoppedAtMs: number,
  opts: Parameters<typeof createPoseSession>[0],
) {
  const session = createPoseSession(opts);
  const frameResults = frames.map((frame) => session.processFrame(frame));
  return { frameResults, result: session.finish(stoppedAtMs) };
}

describe('evaluateChecks (spec fe-pose-stabilizer §2.1, §2.3)', () => {
  const CHECKS: readonly FormCheck[] = [
    {
      mistake_code: 'SQUAT_BACK_ROUNDING',
      joint: ['shoulder', 'hip', 'knee'],
      min_deg: 40,
      max_deg: null,
      phases: ['eccentric', 'bottom', 'concentric'],
      severity: 'critical',
    },
    {
      mistake_code: 'TEST_TOP_MAX',
      joint: ['shoulder', 'elbow', 'wrist'],
      min_deg: null,
      max_deg: 90,
      phases: ['top'],
      severity: 'warning',
    },
  ];

  it('FPST-12 evaluateChecks trả [] khi phase null và bỏ qua check khác phase mà không gọi measureFn', () => {
    const measureFn = jest.fn<JointMeasurement | null, [JointTriple]>(() => ({ side: 'left', angle_deg: 20 }));

    expect(evaluateChecks(CHECKS, null, measureFn)).toEqual([]);
    expect(measureFn).not.toHaveBeenCalled();

    // Pha 'top' chỉ khớp TEST_TOP_MAX → không gọi measureFn cho SQUAT_BACK_ROUNDING.
    measureFn.mockReturnValue({ side: 'right', angle_deg: 95 });
    const topViolations = evaluateChecks(CHECKS, 'top', measureFn);
    expect(measureFn).toHaveBeenCalledTimes(1);
    expect(measureFn).toHaveBeenCalledWith(['shoulder', 'elbow', 'wrist']);
    expect(topViolations).toEqual([
      {
        mistake_code: 'TEST_TOP_MAX',
        severity: 'warning',
        joint: ['shoulder', 'elbow', 'wrist'],
        side: 'right',
        measured_angle_deg: 95,
      },
    ]);
    expect(topViolations[0]?.joint).not.toBe(CHECKS[1]?.joint);
  });

  it('FPST-12 evaluateChecks bỏ qua góc bằng ngưỡng hoặc null và giữ đúng thứ tự checks', () => {
    const bothPhaseChecks: readonly FormCheck[] = [
      { ...CHECKS[0]!, phases: ['bottom'] },
      { ...CHECKS[1]!, phases: ['bottom'] },
    ];
    // Bằng ngưỡng (40 và 90) không vi phạm.
    const atBoundary = jest.fn<JointMeasurement | null, [JointTriple]>((joint) =>
      joint[1] === 'hip' ? { side: 'left', angle_deg: 40 } : { side: 'left', angle_deg: 90 },
    );
    expect(evaluateChecks(bothPhaseChecks, 'bottom', atBoundary)).toEqual([]);

    // Góc null không vi phạm.
    expect(evaluateChecks(bothPhaseChecks, 'bottom', () => null)).toEqual([]);

    // Cả hai vi phạm giữ nguyên thứ tự checks.
    const bothViolated = evaluateChecks(bothPhaseChecks, 'bottom', (joint) =>
      joint[1] === 'hip' ? { side: 'left', angle_deg: 35.5 } : { side: 'right', angle_deg: 102.25 },
    );
    expect(bothViolated).toEqual([
      {
        mistake_code: 'SQUAT_BACK_ROUNDING',
        severity: 'critical',
        joint: ['shoulder', 'hip', 'knee'],
        side: 'left',
        measured_angle_deg: 35.5,
      },
      {
        mistake_code: 'TEST_TOP_MAX',
        severity: 'warning',
        joint: ['shoulder', 'elbow', 'wrist'],
        side: 'right',
        measured_angle_deg: 102.25,
      },
    ]);
  });
});

describe('createPoseSession tích hợp stabilizer & use3d (spec fe-pose-stabilizer §2.3, §5)', () => {
  it('FPST-12 stress nhiễu 30fps (5 rep + Gaussian ±9° + 6 spike ±50° + 1 khung gù giả): stabilizer đếm đúng 5 rep và 100% đúng form', () => {
    const seq = buildNoisySquatSequence();
    expect(seq.spikeIndices).toHaveLength(6);

    const stabilized = runPoseSession(seq.frames, seq.stoppedAtMs, {
      rule: TR,
      minVisibility: MIN_VISIBILITY,
      stabilizer: true,
    });
    expect(stabilized.result.rep_count).toBe(5);
    expect(stabilized.result.rep_events).toHaveLength(5);
    expect(stabilized.result.rep_events.map((rep) => rep.rep_no)).toEqual([1, 2, 3, 4, 5]);
    expect(stabilized.result.correct_form_pct).toBe(100);
    expect(stabilized.result.violating_frames).toBe(0);
    expect(stabilized.result.issues.map((issue) => issue.mistake_code)).not.toContain('SQUAT_BACK_ROUNDING');
    expect(stabilized.result.issues).toEqual([]);

    const raw = runPoseSession(seq.frames, seq.stoppedAtMs, {
      rule: TR,
      minVisibility: MIN_VISIBILITY,
      stabilizer: false,
    });
    expect(raw.result.rep_count).not.toBe(5);
    expect(raw.result.correct_form_pct).toBeLessThan(100);
    expect(raw.result.issues.map((issue) => issue.mistake_code)).toContain('SQUAT_BACK_ROUNDING');
  });

  it('FPST-12 lọc rep nhiễu quá ngắn (< minRepMs) không tăng rep_count, không trả completed_rep/partial và đánh số lại rep sau', () => {
    // Khung thưa >= 500ms sẽ reset bộ lọc góc để điều khiển góc chính xác, sau đó tạo 1 rep rất ngắn (100ms < 400ms)
    // rồi 1 rep hợp lệ (800ms >= 400ms).
    const frames: PoseFrame[] = [
      sq(0, 170, 170),
      // Rep nhiễu thiếu biên độ kéo dài 100ms (< minRepMs 400ms):
      sq(600, 125, 170),
      sq(700, 170, 170),
      // Rep hợp lệ kéo dài 1000ms (>= 400ms):
      sq(1300, 140, 170),
      sq(1800, 90, 170),
      sq(2300, 170, 170),
    ];
    const { frameResults, result } = runPoseSession(frames, 2500, {
      rule: TR,
      minVisibility: MIN_VISIBILITY,
      stabilizer: { ...DEFAULT_STABILIZER_CONFIG, emaAlpha: 1, medianWindow: 1, minRepMs: 400 },
    });

    // Ở khung t=700ms: rep nhiễu 100ms bị lọc → không tăng rep_count, không có completed_rep hay partial_mistake_code.
    expect(frameResults[2]?.rep_count).toBe(0);
    expect(frameResults[2]?.completed_rep).toBeNull();
    expect(frameResults[2]?.partial_mistake_code).toBeNull();
    expect(frameResults[2]?.last_rep).toBeNull();

    // Ở khung t=2300ms: rep hợp lệ được đánh lại rep_no = 1.
    expect(frameResults[5]?.rep_count).toBe(1);
    expect(frameResults[5]?.completed_rep?.rep_no).toBe(1);
    expect(frameResults[5]?.last_rep?.rep_no).toBe(1);

    expect(result.rep_count).toBe(1);
    expect(result.rep_events.map((rep) => rep.rep_no)).toEqual([1]);
    expect(result.issues).toEqual([]);
  });

  it('FPST-13 mất 20% khung + 1 đoạn gù lưng thật 300ms: stabilizer đếm đúng 4 rep và ghi đúng 1 issue SQUAT_BACK_ROUNDING', () => {
    const seq = buildDropoutSquatSequence();
    const dropRatio = seq.droppedCount / seq.frames.length;
    expect(dropRatio).toBeGreaterThanOrEqual(0.15);
    expect(dropRatio).toBeLessThanOrEqual(0.25);
    expect(seq.roundingDurationMs).toBeGreaterThanOrEqual(300);

    const { result } = runPoseSession(seq.frames, seq.stoppedAtMs, {
      rule: TR,
      minVisibility: MIN_VISIBILITY,
      stabilizer: true,
    });

    expect(result.rep_count).toBe(4);
    expect(result.rep_events).toHaveLength(4);
    expect(result.rep_events.map((rep) => rep.rep_no)).toEqual([1, 2, 3, 4]);
    const backRoundingIssues = result.issues.filter((issue) => issue.mistake_code === 'SQUAT_BACK_ROUNDING');
    expect(backRoundingIssues).toHaveLength(1);
    expect(backRoundingIssues[0]?.rep_no).toBe(seq.roundingRepNo);
    expect(result.correct_form_pct).not.toBeNull();
    expect(result.correct_form_pct ?? 100).toBeLessThan(100);
  });

  it('FPST-13 tuỳ chọn use3d truyền qua createPoseSession đo góc 3D đúng và fallback an toàn khi thiếu z', () => {
    // Dựng khung 3D: trên 2D góc gối ~174° (vùng at_start >= 160°), nhưng có z làm góc 3D ~116.5° (moving_out).
    const make3dFrame = (tMs: number, ankleZ: number): PoseFrame => {
      const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }));
      landmarks[LANDMARK_INDEX.shoulder.left] = { x: 0.2, y: 0.2, z: 0, visibility: 0.9 };
      landmarks[LANDMARK_INDEX.hip.left] = { x: 0.2, y: 0.5, z: 0, visibility: 0.9 };
      landmarks[LANDMARK_INDEX.knee.left] = { x: 0.4, y: 0.5, z: 0, visibility: 0.9 };
      landmarks[LANDMARK_INDEX.ankle.left] = { x: 0.6, y: 0.52, z: ankleZ, visibility: 0.9 };
      return { t_ms: tMs, landmarks, width: 1000, height: 1000 };
    };

    const session2d = createPoseSession({ rule: TR, minVisibility: MIN_VISIBILITY, use3d: false });
    expect(session2d.processFrame(make3dFrame(0, 0)).state).toBe('at_start');
    // Trong 2D bỏ qua z nên góc vẫn ~174° → ở nguyên at_start.
    expect(session2d.processFrame(make3dFrame(600, 0.4)).state).toBe('at_start');

    const session3d = createPoseSession({ rule: TR, minVisibility: MIN_VISIBILITY, use3d: true, stabilizer: true });
    expect(session3d.processFrame(make3dFrame(0, 0)).state).toBe('at_start');
    // Trong 3D góc tụt xuống ~116.5° (< 160°) → chuyển sang moving_out.
    expect(session3d.processFrame(make3dFrame(600, 0.4)).state).toBe('moving_out');
    // Thiếu z (khung sq chỉ có x, y) vẫn fallback 2D bình thường.
    expect(session3d.processFrame(sq(1200, 170, 170)).is_body_visible).toBe(true);
  });
});

function runTrainerEngine(engine: TrainerEngine, frames: readonly PoseFrame[], stoppedAtMs: number) {
  const steps: EngineStep[] = frames.map((frame) => engine.feed(frame));
  return { steps, result: engine.finish(stoppedAtMs) };
}

describe('createTrainerEngine mặc định bật stabilizer & tương thích ngược (spec fe-pose-stabilizer §2.3, §5)', () => {
  it('FPST-14 createTrainerEngine mặc định lọc sạch spike ±50° và nháy lỗi 1 khung ở 30fps', () => {
    const seq = buildEngineSpikeSequence();
    const allFrames = [...seq.alignFrames, ...seq.trackingFrames];

    const stabilized = runTrainerEngine(createTrainerEngine(TR), allFrames, seq.stoppedAtMs);
    const alignLastStep = stabilized.steps[seq.alignFrames.length - 1];
    expect(stabilized.steps[0]?.stage).toBe('aligning');
    expect(alignLastStep?.stage).toBe('tracking');

    const trackingSteps = stabilized.steps.filter(
      (step): step is Extract<EngineStep, { stage: 'tracking' }> => step.stage === 'tracking',
    );
    expect(trackingSteps).toHaveLength(seq.trackingFrames.length + 1);
    expect(stabilized.result.rep_count).toBe(seq.repCount);
    expect(stabilized.result.correct_form_pct).toBe(100);
    expect(stabilized.result.issues.map((issue) => issue.mistake_code)).not.toContain('SQUAT_BACK_ROUNDING');
    expect(stabilized.result.issues).toEqual([]);

    trackingSteps.forEach((step) => {
      expect(step.snapshot.frame.violations).toEqual([]);
      expect(step.snapshot.frame.new_violation_codes).toEqual([]);
    });
    const allVibrations = stabilized.steps.flatMap((step) => step.vibrations);
    expect(allVibrations.filter((ms) => ms === REP_VIBRATION_MS)).toHaveLength(seq.repCount);
    expect(allVibrations.filter((ms) => ms === WARNING_VIBRATION_MS)).toHaveLength(0);

    // Đối chứng stabilizer: false chứng minh chuỗi thật sự có spike và nháy lỗi 1 khung.
    const raw = runTrainerEngine(createTrainerEngine(TR, { stabilizer: false }), allFrames, seq.stoppedAtMs);
    const rawTrackingSteps = raw.steps.filter(
      (step): step is Extract<EngineStep, { stage: 'tracking' }> => step.stage === 'tracking',
    );
    expect(raw.result.rep_count).not.toBe(seq.repCount);
    expect(raw.result.correct_form_pct).toBeLessThan(100);
    expect(raw.result.issues.map((issue) => issue.mistake_code)).toContain('SQUAT_BACK_ROUNDING');
    expect(
      rawTrackingSteps.some((step) =>
        step.snapshot.frame.violations.some((violation) => violation.mistake_code === 'SQUAT_BACK_ROUNDING'),
      ),
    ).toBe(true);
    expect(raw.steps.flatMap((step) => step.vibrations)).toContain(WARNING_VIBRATION_MS);
  });

  it('FPST-14 tương thích ngược luồng thưa (>= 500ms) và finish khi chưa vào tracking trả 0 rep', () => {
    const sparseFrames: PoseFrame[] = [
      sq(6000, 170, 170),
      sq(7000, 170, 170),
      sq(8000, 170, 170),
      sq(9000, 170, 170),
      ...SEQ,
    ];
    const defaultRun = runTrainerEngine(createTrainerEngine(TR), sparseFrames, 20000);
    const rawRun = runTrainerEngine(createTrainerEngine(TR, { stabilizer: false }), sparseFrames, 20000);

    expect(defaultRun.steps[3]?.stage).toBe('tracking');
    expect(defaultRun.result.rep_count).toBe(3);
    expect(defaultRun.result).toEqual(rawRun.result);

    // Dừng trước khi căn chỉnh xong vẫn trả kết quả 0 rep.
    const earlyEngine = createTrainerEngine(TR);
    expect(earlyEngine.feed(sq(0, 170, 170)).stage).toBe('aligning');
    expect(earlyEngine.finish(1000)).toEqual({
      rep_count: 0,
      rep_events: [],
      tempo: null,
      evaluated_frames: 0,
      violating_frames: 0,
      correct_form_pct: null,
      issues: [],
      stopped_at_ms: 1000,
    });
  });
});

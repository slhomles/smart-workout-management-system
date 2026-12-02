import {
  angleDeg,
  createPoseStabilizer,
  DEFAULT_STABILIZER_CONFIG,
  LANDMARK_INDEX,
  measureJoint,
  type JointTriple,
  type Landmark,
  type Side,
} from '@/utils/pose';
import { px, sq, withVisibility } from '../test-utils/fe-ai-trainer-pose-data';

const LEG: JointTriple = ['hip', 'knee', 'ankle'];
const MIN_VISIBILITY = 0.5;
const STEP_30FPS_MS = 33;
const SEGMENT_LENGTH = 200;
const RAD_PER_DEG = Math.PI / 180;

function hasAtMost2Decimals(value: number): boolean {
  return Math.round(value * 100) / 100 === value;
}

/** PRNG tất định mulberry32 (tránh Math.random trong test nhiễu Gaussian). */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mẫu phân phối chuẩn N(0, 1) tất định bằng biến đổi Box–Muller. */
function nextGaussian(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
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

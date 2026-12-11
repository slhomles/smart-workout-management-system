/// <reference types="node" />
/**
 * Test hold timer, engine profile và bộ replay tất định C4 -> C5 (spec fe-pose-engine-v3 §2.3, §2.5, §5: PENG-05..PENG-08).
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  buildSessionOptions,
  getEngineProfileConfig,
  parseEngineProfile,
  type EngineProfile,
} from '@/screens/ai-trainer/engine-profile';
import { parseLandmarkSequence, ReplayInputError } from '@/screens/ai-trainer/replay/landmark-sequence';
import { runReplay, toReplayPrediction } from '@/screens/ai-trainer/replay/replay-run';
import { createHoldTimer, POSE_RULES } from '@/utils/pose';

import appJson from '../app.json';
import {
  buildC4Sequence,
  buildPlankC4Sequence,
  buildSquatC4Sequence,
  plankC4Landmarks,
  type RawC4Sequence,
} from '../test-utils/fe-pose-engine-v3-data';
import { runReplayBatch } from '../tools/pose-replay/run.replay';

type JsonObject = Record<string, unknown>;

const REPO_ROOT = path.resolve(__dirname, '../..');
const RULES_PATH = path.join(REPO_ROOT, 'shared/constants/pose-rules.json');
const C4_EXAMPLE_PATH = path.join(REPO_ROOT, 'shared/eval-contracts/landmark-sequence.v1.example.json');
const C5_EXAMPLE_PATH = path.join(REPO_ROOT, 'shared/eval-contracts/replay-predictions.v1.example.json');

const RAW_RULES_BYTES = fs.readFileSync(RULES_PATH);
const REAL_RULES_SHA256 = crypto.createHash('sha256').update(RAW_RULES_BYTES).digest('hex');
const C4_EXAMPLE = JSON.parse(fs.readFileSync(C4_EXAMPLE_PATH, 'utf8')) as JsonObject;
const C5_EXAMPLE = JSON.parse(fs.readFileSync(C5_EXAMPLE_PATH, 'utf8')) as JsonObject;

const REP_EVENT_KEYS = [
  'rep_no',
  'start_offset_ms',
  'eccentric_ms',
  'pause_bottom_ms',
  'concentric_ms',
  'pause_top_ms',
  'min_joint_angle_deg',
  'max_joint_angle_deg',
  'is_full_rom',
].sort();

function cloneRaw(obj: unknown): JsonObject {
  return JSON.parse(JSON.stringify(obj)) as JsonObject;
}

function captureReplayError(raw: unknown): unknown {
  try {
    parseLandmarkSequence(raw);
  } catch (error) {
    return error;
  }
  return null;
}

function expectReplayError(raw: unknown, expectedPath: string): void {
  const error = captureReplayError(raw);
  expect(error).toBeInstanceOf(ReplayInputError);
  if (!(error instanceof ReplayInputError)) return;
  expect(error.path).toBe(expectedPath);
  expect(error.message).toContain(`"${expectedPath}"`);
}

function validTwoFrameC4(): RawC4Sequence {
  return buildC4Sequence('barbell-back-squat', [
    { t_ms: 0, landmarks: plankC4Landmarks() },
    { t_ms: 33, landmarks: null },
  ]);
}

function assertValidRepEvents(events: readonly Record<string, unknown>[]): void {
  for (const event of events) {
    expect(Object.keys(event).sort()).toEqual(REP_EVENT_KEYS);
    expect(typeof event.rep_no).toBe('number');
    expect(typeof event.start_offset_ms).toBe('number');
    expect(typeof event.eccentric_ms).toBe('number');
    expect(typeof event.pause_bottom_ms).toBe('number');
    expect(typeof event.concentric_ms).toBe('number');
    expect(typeof event.pause_top_ms).toBe('number');
    expect(event.min_joint_angle_deg === null || typeof event.min_joint_angle_deg === 'number').toBe(true);
    expect(event.max_joint_angle_deg === null || typeof event.max_joint_angle_deg === 'number').toBe(true);
    expect(typeof event.is_full_rom).toBe('boolean');
  }
}

function typeTag(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

describe('PENG-05: parseLandmarkSequence kiểm hợp đồng C4 sw-landmarks/v1', () => {
  it('PENG-05 đọc đúng ví dụ C4 thật, bỏ qua labels/origin/key lạ và đổi khung null thành mảng rỗng', () => {
    const parsedExample = parseLandmarkSequence(C4_EXAMPLE);
    expect(parsedExample.meta.schema).toBe('sw-landmarks/v1');
    expect(parsedExample.meta.sequence_id).toBe('ec3d_synth-squat-demo-3f');
    expect(parsedExample.meta.exercise_slug).toBe('barbell-back-squat');
    expect(parsedExample.meta.width).toBe(1280);
    expect(parsedExample.meta.height).toBe(720);
    expect(parsedExample.frames).toHaveLength(3);
    expect(parsedExample.frames[0]?.landmarks).toHaveLength(33);
    expect(parsedExample.frames[0]?.width).toBe(1280);
    expect(parsedExample.frames[0]?.height).toBe(720);

    const withNullAndExtra: JsonObject = {
      ...validTwoFrameC4(),
      labels: { rep_count: 1 },
      origin: { dataset_sample_id: 'demo' },
      extra_ignored_key: 'future-v2',
    };
    const parsed = parseLandmarkSequence(withNullAndExtra);
    expect(parsed.frames).toHaveLength(2);
    expect(parsed.frames[0]?.landmarks).toHaveLength(33);
    expect(parsed.frames[1]).toEqual({ t_ms: 33, landmarks: [], width: 1000, height: 1000 });
  });

  it.each([
    { label: 'root không phải object', mutate: () => null, expectedPath: '' },
    { label: 'root là mảng', mutate: () => [], expectedPath: '' },
    {
      label: 'sai schema',
      mutate: (c4: JsonObject) => ({ ...c4, schema: 'sw-landmarks/v2' }),
      expectedPath: 'schema',
    },
    {
      label: 'sequence_id rỗng',
      mutate: (c4: JsonObject) => ({ ...c4, sequence_id: '   ' }),
      expectedPath: 'sequence_id',
    },
    {
      label: 'slug không có trong bảng luật',
      mutate: (c4: JsonObject) => ({ ...c4, exercise_slug: 'non-existent-exercise' }),
      expectedPath: 'exercise_slug',
    },
    {
      label: 'slug trùng prototype (__proto__)',
      mutate: (c4: JsonObject) => ({ ...c4, exercise_slug: '__proto__' }),
      expectedPath: 'exercise_slug',
    },
    {
      label: 'source không hợp lệ',
      mutate: (c4: JsonObject) => ({ ...c4, source: 'youtube_clip' }),
      expectedPath: 'source',
    },
    {
      label: 'fps bằng 0',
      mutate: (c4: JsonObject) => ({ ...c4, fps: 0 }),
      expectedPath: 'fps',
    },
    {
      label: 'fps không hữu hạn (Infinity)',
      mutate: (c4: JsonObject) => ({ ...c4, fps: Number.POSITIVE_INFINITY }),
      expectedPath: 'fps',
    },
    {
      label: 'width bằng 0',
      mutate: (c4: JsonObject) => ({ ...c4, width: 0 }),
      expectedPath: 'width',
    },
    {
      label: 'height không nguyên',
      mutate: (c4: JsonObject) => ({ ...c4, height: 720.5 }),
      expectedPath: 'height',
    },
    {
      label: 'sai layout',
      mutate: (c4: JsonObject) => ({ ...c4, layout: 'coco17' }),
      expectedPath: 'layout',
    },
    {
      label: 'model_id không phải chuỗi hoặc null',
      mutate: (c4: JsonObject) => ({ ...c4, model_id: 42 }),
      expectedPath: 'model_id',
    },
    {
      label: 'frames rỗng',
      mutate: (c4: JsonObject) => ({ ...c4, frames: [] }),
      expectedPath: 'frames',
    },
  ])('PENG-05 ca lỗi mức gốc: $label ném ReplayInputError đúng path', ({ mutate, expectedPath }) => {
    const raw = mutate(cloneRaw(validTwoFrameC4()));
    expectReplayError(raw, expectedPath);
  });

  it('PENG-05 t_ms không tăng nghiêm ngặt, khung khác 33 điểm, và toạ độ/visibility lỗi ném ReplayInputError đúng path', () => {
    const equalT = validTwoFrameC4();
    equalT.frames[1] = { t_ms: 0, landmarks: null };
    expectReplayError(equalT, 'frames.1.t_ms');

    const decreasingT = validTwoFrameC4();
    decreasingT.frames[0] = { t_ms: 50, landmarks: plankC4Landmarks() };
    decreasingT.frames[1] = { t_ms: 49, landmarks: null };
    expectReplayError(decreasingT, 'frames.1.t_ms');

    const negativeT = validTwoFrameC4();
    negativeT.frames[0] = { t_ms: -1, landmarks: null };
    expectReplayError(negativeT, 'frames.0.t_ms');

    const wrongCount = validTwoFrameC4();
    wrongCount.frames[0] = { t_ms: 0, landmarks: plankC4Landmarks().slice(0, 32) };
    expectReplayError(wrongCount, 'frames.0.landmarks');

    const nanCoord = validTwoFrameC4();
    const badPoint = plankC4Landmarks();
    badPoint[11] = [Number.NaN, 0.5, 0, 0.9];
    nanCoord.frames[0] = { t_ms: 0, landmarks: badPoint };
    expectReplayError(nanCoord, 'frames.0.landmarks.11.0');

    const infCoord = validTwoFrameC4();
    const infPoint = plankC4Landmarks();
    infPoint[23] = [0.5, Number.POSITIVE_INFINITY, 0, 0.9];
    infCoord.frames[0] = { t_ms: 0, landmarks: infPoint };
    expectReplayError(infCoord, 'frames.0.landmarks.23.1');

    const badVisibility = validTwoFrameC4();
    const visPoint = plankC4Landmarks();
    visPoint[25] = [0.5, 0.5, 0, 1.2];
    badVisibility.frames[0] = { t_ms: 0, landmarks: visPoint };
    expectReplayError(badVisibility, 'frames.0.landmarks.25.3');
  });
});

describe('PENG-06: runReplay + C5 trên squat tổng hợp với luật barbell-back-squat thật', () => {
  it('PENG-06 2 rep đủ (cong lưng rep 2) + 1 rep nông cho rep_count 3, 3 rep_events đủ 9 field, mistake_counts đúng, partial_reps 1, hold_ms null', () => {
    const parsed = parseLandmarkSequence(buildSquatC4Sequence(2, 2, 'ec3d_synth-squat-2full-1partial'));
    const run = runReplay(parsed, POSE_RULES, 'v3');
    const c5 = toReplayPrediction(run, { rulesSha256: REAL_RULES_SHA256 });

    expect(c5.rep_count).toBe(3);
    expect(c5.rep_events).toHaveLength(3);
    assertValidRepEvents(c5.rep_events);
    expect(c5.rep_events.map((event) => event.is_full_rom)).toEqual([true, true, false]);
    expect(c5.mistake_counts).toEqual({ SQUAT_BACK_ROUNDING: 1, SQUAT_SHALLOW_DEPTH: 1 });
    expect(c5.count_unit).toBe('issues');
    expect(c5.partial_reps).toBe(1);
    expect(c5.hold_ms).toBeNull();
    expect(c5.evaluated_frames).toBeGreaterThan(0);
  });

  it('PENG-06 3 rep đủ (cong lưng rep 2) + 1 rep nông cho rep_count 4 (3 đủ + 1 nông), mistake_counts đúng, partial_reps 1, hold_ms null', () => {
    const parsed = parseLandmarkSequence(buildSquatC4Sequence(3, 2, 'ec3d_synth-squat-3full-1partial'));
    const run = runReplay(parsed, POSE_RULES, 'v3');
    const c5 = toReplayPrediction(run, { rulesSha256: REAL_RULES_SHA256 });

    expect(c5.rep_count).toBe(4);
    expect(c5.rep_events).toHaveLength(4);
    assertValidRepEvents(c5.rep_events);
    expect(c5.rep_events.filter((event) => event.is_full_rom)).toHaveLength(3);
    expect(c5.rep_events.filter((event) => !event.is_full_rom)).toHaveLength(1);
    expect(c5.mistake_counts).toEqual({ SQUAT_BACK_ROUNDING: 1, SQUAT_SHALLOW_DEPTH: 1 });
    expect(c5.partial_reps).toBe(1);
    expect(c5.hold_ms).toBeNull();
  });

  it('PENG-06 engine-profile trả đúng cấu hình v3/legacy và dựng PoseSessionOptions dùng chung', () => {
    expect(parseEngineProfile(undefined)).toBe('v3');
    expect(parseEngineProfile('v3')).toBe('v3');
    expect(parseEngineProfile('legacy')).toBe('legacy');
    expect(parseEngineProfile('unknown')).toBe('v3');

    expect(getEngineProfileConfig('v3')).toEqual({
      profile: 'v3',
      delegateMode: 'auto',
      modelVariant: 'full',
      useCameraFormat: true,
      throttlePublish: true,
      margin: true,
    });
    expect(getEngineProfileConfig('legacy')).toEqual({
      profile: 'legacy',
      delegateMode: 'cpu',
      modelVariant: 'full',
      useCameraFormat: false,
      throttlePublish: false,
      margin: false,
    });

    const squatRule = POSE_RULES.exercises['barbell-back-squat'];
    expect(squatRule).toBeDefined();
    if (squatRule === undefined) return;
    expect(buildSessionOptions(squatRule, 'v3', 0.5)).toEqual({
      rule: squatRule,
      minVisibility: 0.5,
      stabilizer: true,
      margin: true,
    });
    expect(buildSessionOptions(squatRule, 'legacy', 0.5)).toEqual({
      rule: squatRule,
      minVisibility: 0.5,
      stabilizer: true,
      margin: false,
    });
  });
});

describe('PENG-07: runReplay + createHoldTimer trên plank tổng hợp', () => {
  it('PENG-07 plank có khoảng hở 2 giây và khung không người cho hold_ms đúng công thức §2.3 và rep_events rỗng', () => {
    const parsed = parseLandmarkSequence(buildPlankC4Sequence());
    const run = runReplay(parsed, POSE_RULES, 'v3');
    const c5 = toReplayPrediction(run, { rulesSha256: REAL_RULES_SHA256 });

    // 0->200 (+200), 200->400 (+200), 400->2400 (+min(2000,500)=500), 2600 null (reset), 2800 (+0), 2800->3100 (+300) = 1200.
    expect(c5.hold_ms).toBe(1200);
    expect(c5.rep_events).toEqual([]);
    expect(c5.rep_count).toBe(0);
    expect(c5.partial_reps).toBe(0);
    expect(c5.mistake_counts).toEqual({});
    expect(c5.evaluated_frames).toBe(6);
  });

  it('PENG-07 createHoldTimer trả giá trị đang chạy qua từng khung, kẹp khoảng hở và reset sạch', () => {
    const timer = createHoldTimer();
    expect(timer.getHoldMs()).toBe(0);
    expect(timer.update(0, true)).toBe(0);
    expect(timer.update(200, true)).toBe(200);
    expect(timer.update(200, true)).toBe(200);
    expect(timer.update(2200, true)).toBe(700);
    expect(timer.update(2400, false)).toBe(700);
    expect(timer.update(2600, true)).toBe(700);
    expect(timer.update(2950, true)).toBe(1050);
    expect(timer.getHoldMs()).toBe(1050);

    timer.reset();
    expect(timer.getHoldMs()).toBe(0);
    expect(timer.update(100, true)).toBe(0);
    expect(timer.update(350, true)).toBe(250);
  });
});

describe('PENG-08: định dạng C5 khớp replay-predictions.v1.example.json và lớp I/O replay', () => {
  it.each<EngineProfile>(['v3', 'legacy'])(
    'PENG-08 output C5 profile %s có đúng 13 key, cùng kiểu với file mẫu, đúng engine_version và rules_sha256',
    (profile) => {
      const parsed = parseLandmarkSequence(buildSquatC4Sequence(2, 2, `ec3d_synth-squat-${profile}`));
      const run = runReplay(parsed, POSE_RULES, profile);
      const output = toReplayPrediction(run, { rulesSha256: REAL_RULES_SHA256 }) as Record<string, unknown>;

      const expectedKeys = Object.keys(C5_EXAMPLE).sort();
      expect(expectedKeys).toHaveLength(13);
      expect(Object.keys(output).sort()).toEqual(expectedKeys);

      for (const key of expectedKeys) {
        expect(typeTag(output[key])).toBe(typeTag(C5_EXAMPLE[key]));
      }

      expect(output.schema).toBe('sw-replay/v1');
      expect(output.engine).toBe('ts');
      expect(output.engine_version).toMatch(/^\d+\.\d+\.\d+\+(v3|legacy)$/);
      expect(output.engine_version).toBe(`${appJson.expo.version}+${profile}`);
      expect(output.rules_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(output.rules_sha256).toBe(REAL_RULES_SHA256);
    },
  );

  it('PENG-08 lớp I/O runReplayBatch đọc thư mục C4 và ghi đúng file <sequence_id>.ts.json chuẩn C5', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-pose-replay-'));
    const inDir = path.join(tmpRoot, 'in');
    const outDir = path.join(tmpRoot, 'out');
    fs.mkdirSync(inDir, { recursive: true });
    try {
      const squatSeq = buildSquatC4Sequence(2, 2, 'batch-squat-01');
      const plankSeq = buildPlankC4Sequence('batch-plank-01');
      fs.writeFileSync(path.join(inDir, '01-squat.json'), JSON.stringify(squatSeq), 'utf8');
      fs.writeFileSync(path.join(inDir, '02-plank.json'), JSON.stringify(plankSeq), 'utf8');

      const summary = runReplayBatch({
        SW_REPLAY_IN: inDir,
        SW_REPLAY_OUT: outDir,
        SW_REPLAY_PROFILE: 'v3',
      });

      expect(summary.count).toBe(2);
      expect(summary.rulesSha256).toBe(REAL_RULES_SHA256);

      const squatOut = JSON.parse(fs.readFileSync(path.join(outDir, 'batch-squat-01.ts.json'), 'utf8')) as JsonObject;
      const plankOut = JSON.parse(fs.readFileSync(path.join(outDir, 'batch-plank-01.ts.json'), 'utf8')) as JsonObject;
      expect(Object.keys(squatOut).sort()).toEqual(Object.keys(C5_EXAMPLE).sort());
      expect(Object.keys(plankOut).sort()).toEqual(Object.keys(C5_EXAMPLE).sort());
      expect(squatOut.rep_count).toBe(3);
      expect(plankOut.hold_ms).toBe(1200);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

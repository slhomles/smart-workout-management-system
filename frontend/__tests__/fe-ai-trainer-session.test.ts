import { MAX_POSE_ISSUES, POSE_MODEL_VERSION } from '@/screens/ai-trainer/constants';
import { createPoseSession } from '@/screens/ai-trainer/pose-session';
import { aiWeightPrefill, buildAiSetRequest, buildPoseAnalysisRequest } from '@/screens/ai-trainer/requests';
import type { DetectedIssue, FrameResult, PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseRule } from '@/utils/pose';

import {
  NOBODY,
  SEQ,
  SEQ_REP_EVENTS,
  seqFrame,
  sq,
  SQ_DETAIL,
  TARGET_SE1,
  TR,
  TR0,
  WS,
} from '../test-utils/fe-ai-trainer-fixtures';
import { exerciseSet } from '../test-utils/fe-workout-session-data';

type Run = { frames: FrameResult[]; result: PoseSessionResult };

function run(rule: ExerciseRule, frames: readonly PoseFrame[], stoppedAtMs: number): Run {
  const session = createPoseSession({ rule, minVisibility: 0.5 });
  const results = frames.map((frame) => session.processFrame(frame));
  return { frames: results, result: session.finish(stoppedAtMs) };
}

function framesF(from: number, to: number): PoseFrame[] {
  return Array.from({ length: to - from + 1 }, (_, i) => seqFrame(from + i));
}

function at(frames: FrameResult[], index: number): FrameResult {
  const frame = frames[index];
  if (frame === undefined) throw new RangeError(`không có khung ${index}`);
  return frame;
}

const SE1 = WS.exercises[0]!;

describe('createPoseSession trên SEQ', () => {
  const { frames, result } = run(TR, SEQ, 20000);
  const f = (n: number): FrameResult => at(frames, n - 1);

  it('AITR-03 trạng thái và pha theo từng khung F1–F5', () => {
    expect([f(1).state, f(1).phase]).toEqual(['at_start', 'top']);
    expect([f(2).state, f(2).phase]).toEqual(['moving_out', 'eccentric']);
    expect([f(3).state, f(3).phase]).toEqual(['at_end', 'bottom']);
    expect([f(4).state, f(4).phase]).toEqual(['at_end', 'bottom']);
    expect([f(5).state, f(5).phase]).toEqual(['moving_back', 'concentric']);
    for (const n of [1, 2, 3, 4, 5]) {
      expect(f(n).is_body_visible).toBe(true);
      expect(f(n).completed_rep).toBeNull();
      expect(f(n).rep_count).toBe(0);
      expect(f(n).last_rep).toBeNull();
    }
  });

  it('AITR-03 F6 hoàn tất rep 1 và last_rep bằng rep đó', () => {
    expect(f(6).completed_rep).toEqual({
      rep_no: 1,
      start_offset_ms: 1000,
      eccentric_ms: 1000,
      pause_bottom_ms: 1000,
      concentric_ms: 500,
      pause_top_ms: 0,
      min_joint_angle_deg: 95,
      max_joint_angle_deg: 165,
      is_full_rom: true,
    });
    expect(f(6).rep_count).toBe(1);
    expect(f(6).last_rep).toEqual(f(6).completed_rep);
    expect(f(6).partial_mistake_code).toBeNull();
  });

  it('AITR-03 F7 có vi phạm mới, F8 vẫn vi phạm nhưng không có mã mới, F9 hết vi phạm', () => {
    expect(f(7).violations).toHaveLength(1);
    expect(f(7).violations[0]?.mistake_code).toBe('SQUAT_BACK_ROUNDING');
    expect(f(7).violations[0]?.measured_angle_deg).toBeCloseTo(35, 1);
    expect(f(7).new_violation_codes).toEqual(['SQUAT_BACK_ROUNDING']);
    expect(f(8).violations.map((v) => v.mistake_code)).toEqual(['SQUAT_BACK_ROUNDING']);
    expect(f(8).new_violation_codes).toEqual([]);
    expect(f(9).violations).toEqual([]);
    expect(f(9).new_violation_codes).toEqual([]);
  });

  it('AITR-03 F10 hoàn tất rep 2', () => {
    expect(f(10).rep_count).toBe(2);
    expect(f(10).completed_rep).toMatchObject({
      rep_no: 2,
      start_offset_ms: 4500,
      eccentric_ms: 1000,
      pause_bottom_ms: 500,
      concentric_ms: 500,
    });
  });

  it('AITR-03 F13 hoàn tất rep 3 thiếu biên độ', () => {
    expect(f(13).partial_mistake_code).toBe('SQUAT_SHALLOW_DEPTH');
    expect(f(13).completed_rep).toMatchObject({
      rep_no: 3,
      start_offset_ms: 7000,
      eccentric_ms: 500,
      pause_bottom_ms: 0,
      concentric_ms: 1000,
      min_joint_angle_deg: 125,
      max_joint_angle_deg: 165,
      is_full_rom: false,
    });
    expect(f(13).rep_count).toBe(3);
  });

  it('AITR-03 F14 không thấy người giữ trạng thái hiện tại', () => {
    expect(f(14)).toEqual({
      is_body_visible: false,
      state: 'at_start',
      phase: 'top',
      rep_count: 3,
      completed_rep: null,
      last_rep: f(13).completed_rep,
      partial_mistake_code: null,
      violations: [],
      new_violation_codes: [],
    });
  });

  it('AITR-03 finish trả rep, tempo, % đúng form và lỗi', () => {
    expect(result.rep_count).toBe(3);
    expect(result.rep_events.map((rep) => rep.pause_top_ms)).toEqual([1000, 500, 0]);
    expect(result.rep_events).toEqual(SEQ_REP_EVENTS);
    expect(result.tempo).toEqual({
      rep_count: 3,
      avg_eccentric_ms: 833,
      avg_pause_bottom_ms: 500,
      avg_concentric_ms: 667,
      avg_pause_top_ms: 500,
      time_under_tension_ms: 7500,
      full_rom_pct: 66.7,
    });
    expect(result.evaluated_frames).toBe(13);
    expect(result.violating_frames).toBe(2);
    expect(result.correct_form_pct).toBe(84.62);
    expect(result.stopped_at_ms).toBe(20000);
  });

  it('AITR-03 finish ghi mỗi lỗi một lần theo rep, sắp theo offset', () => {
    expect(result.issues).toEqual([
      {
        mistake_code: 'SQUAT_BACK_ROUNDING',
        rep_no: 2,
        offset_ms: 4500,
        severity: 'critical',
        measured_angle_deg: expect.closeTo(35, 1),
      },
      {
        mistake_code: 'SQUAT_SHALLOW_DEPTH',
        rep_no: 3,
        offset_ms: 8500,
        severity: 'warning',
        measured_angle_deg: 125,
      },
    ]);
  });
});

describe('createPoseSession: biên', () => {
  it('AITR-04 (a) khung không người không đặt t0; lỗi của rep chưa xong có rep_no null', () => {
    const { result } = run(TR, [NOBODY(9000), ...framesF(1, 6), sq(14500, 150, 35)], 15000);
    expect(result.rep_count).toBe(1);
    expect(result.rep_events[0]?.start_offset_ms).toBe(1000);
    expect(result.issues).toEqual([
      {
        mistake_code: 'SQUAT_BACK_ROUNDING',
        rep_no: null,
        offset_ms: 4500,
        severity: 'critical',
        measured_angle_deg: expect.closeTo(35, 1),
      },
    ]);
    expect(result.evaluated_frames).toBe(7);
    expect(result.violating_frames).toBe(1);
    expect(result.correct_form_pct).toBe(85.71);
    expect(result.stopped_at_ms).toBe(15000);
  });

  it('AITR-04 (b) chỉ có khung không người', () => {
    const { frames, result } = run(TR, [NOBODY(1000), NOBODY(2000)], 3000);
    expect(frames.map((frame) => frame.is_body_visible)).toEqual([false, false]);
    expect(at(frames, 0)).toMatchObject({ state: 'idle', phase: null, rep_count: 0, last_rep: null });
    expect(result).toEqual({
      rep_count: 0,
      rep_events: [],
      tempo: null,
      evaluated_frames: 0,
      violating_frames: 0,
      correct_form_pct: null,
      issues: [],
      stopped_at_ms: 3000,
    });
  });

  it('AITR-04 (c) new_violation_codes so với khung có người liền trước; lỗi trong một rep chỉ ghi một lần', () => {
    const extra = [sq(14500, 150, 35), sq(15000, 140, 50), sq(15500, 95, 30)];
    const { frames, result } = run(TR, [...framesF(1, 6), ...extra], 16000);
    expect(at(frames, 6).new_violation_codes).toEqual(['SQUAT_BACK_ROUNDING']);
    expect(at(frames, 7).violations).toEqual([]);
    expect(at(frames, 7).new_violation_codes).toEqual([]);
    expect(at(frames, 8).new_violation_codes).toEqual(['SQUAT_BACK_ROUNDING']);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: null, offset_ms: 4500 });
  });

  it('AITR-04 (c) khung không người ở giữa không xoá mã vi phạm của khung có người trước đó', () => {
    const { frames } = run(TR, [...framesF(1, 6), sq(14500, 150, 35), NOBODY(15000), sq(15500, 95, 30)], 16000);
    expect(at(frames, 7).new_violation_codes).toEqual([]);
    expect(at(frames, 8).violations).toHaveLength(1);
    expect(at(frames, 8).new_violation_codes).toEqual([]);
  });

  it('AITR-04 (d) rule không có luật kiểm tra chỉ ghi lỗi thiếu biên độ', () => {
    const { frames, result } = run(TR0, framesF(1, 13), 19000);
    expect(frames.every((frame) => frame.violations.length === 0)).toBe(true);
    expect(result.violating_frames).toBe(0);
    expect(result.correct_form_pct).toBe(100);
    expect(result.issues.map((issue) => issue.mistake_code)).toEqual(['SQUAT_SHALLOW_DEPTH']);
  });

  it('AITR-04 minVisibility mặc định theo POSE_RULES và rule sai ngưỡng thì ném lỗi', () => {
    const session = createPoseSession({ rule: TR });
    expect(session.processFrame(seqFrame(1)).is_body_visible).toBe(true);
    const badRule: ExerciseRule = { ...TR, rep: { ...TR.rep, extended_deg: 90 } };
    expect(() => createPoseSession({ rule: badRule })).toThrow(RangeError);
  });

  it('AITR-04 finish gọi lại không làm thay đổi kết quả trước', () => {
    const session = createPoseSession({ rule: TR, minVisibility: 0.5 });
    framesF(1, 13).forEach((frame) => session.processFrame(frame));
    const first = session.finish(19000);
    first.issues.splice(0);
    expect(session.finish(19000).issues).toHaveLength(2);
  });
});

describe('request sau hiệp AI', () => {
  const R = run(TR, SEQ, 20000).result;

  it('AITR-05 (a) body hiệp AI có hoặc không có mức tạ, không có reps', () => {
    const withWeight = buildAiSetRequest({ rep_events: R.rep_events, weight_kg: 60 });
    expect(withWeight).toEqual({ set_type: 'working', source: 'ai_realtime', weight_kg: 60, rep_events: R.rep_events });
    const noWeight = buildAiSetRequest({ rep_events: R.rep_events, weight_kg: undefined });
    expect(noWeight).toEqual({ set_type: 'working', source: 'ai_realtime', rep_events: R.rep_events });
    expect(Object.keys(noWeight)).not.toContain('weight_kg');
    expect(Object.keys(withWeight)).not.toContain('reps');
    expect(Object.keys(noWeight)).not.toContain('reps');
  });

  it('AITR-05 (b) body phân tích đổi mã lỗi sang mistake_id', () => {
    const body = buildPoseAnalysisRequest({
      set_id: 101,
      result: R,
      mistakes: SQ_DETAIL.mistakes,
      analyzed_at: '2026-11-29T03:00:00.000Z',
    });
    expect(body).toEqual({
      set_id: 101,
      model_name: 'mediapipe_blazepose',
      model_version: POSE_MODEL_VERSION,
      correct_form_pct: 84.62,
      detected_rep_count: 3,
      analyzed_at: '2026-11-29T03:00:00.000Z',
      issues: [
        { mistake_id: 1, rep_no: 2, offset_ms: 4500, severity: 'critical', measured_angle_deg: expect.closeTo(35, 1) },
        { mistake_id: 4, rep_no: 3, offset_ms: 8500, severity: 'warning', measured_angle_deg: 125 },
      ],
    });
    for (const key of ['overall_score', 'feedback_summary', 'mode']) expect(Object.keys(body)).not.toContain(key);
    expect(body.issues.every((issue) => !('frame_index' in issue))).toBe(true);
    expect(POSE_MODEL_VERSION.length).toBeGreaterThanOrEqual(1);
    expect(POSE_MODEL_VERSION.length).toBeLessThanOrEqual(50);
  });

  it('AITR-05 (c) mã lỗi không có trong mistakes của bài thì bỏ', () => {
    const mistakes = SQ_DETAIL.mistakes.filter((mistake) => mistake.code !== 'SQUAT_SHALLOW_DEPTH');
    const body = buildPoseAnalysisRequest({ set_id: 101, result: R, mistakes, analyzed_at: '2026-11-29T03:00:00.000Z' });
    expect(body.issues.map((issue) => issue.mistake_id)).toEqual([1]);
  });

  it('AITR-23 offset_ms lẻ được làm tròn thành số nguyên không âm', () => {
    const issue = (offset: number): DetectedIssue => ({
      mistake_code: 'SQUAT_BACK_ROUNDING',
      rep_no: 1,
      offset_ms: offset,
      severity: 'critical',
      measured_angle_deg: 30,
    });
    const body = buildPoseAnalysisRequest({
      set_id: 101,
      result: { ...R, issues: [issue(1234.6), issue(0.4), issue(-0.2)] },
      mistakes: SQ_DETAIL.mistakes,
      analyzed_at: '2026-11-29T03:00:00.000Z',
    });
    expect(body.issues.map((item) => item.offset_ms)).toEqual([0, 0, 1235]);
    expect(body.issues.every((item) => Number.isInteger(item.offset_ms))).toBe(true);
  });

  it('AITR-05 (d) tối đa 500 lỗi đầu theo offset_ms tăng dần', () => {
    const issue = (offset: number): DetectedIssue => ({
      mistake_code: 'SQUAT_BACK_ROUNDING',
      rep_no: 1,
      offset_ms: offset,
      severity: 'critical',
      measured_angle_deg: 30,
    });
    // Đảo thứ tự đầu vào để kiểm hàm tự sắp theo offset_ms.
    const issues = Array.from({ length: 501 }, (_, i) => issue(500 - i));
    const body = buildPoseAnalysisRequest({
      set_id: 101,
      result: { ...R, issues },
      mistakes: SQ_DETAIL.mistakes,
      analyzed_at: '2026-11-29T03:00:00.000Z',
    });
    expect(MAX_POSE_ISSUES).toBe(500);
    expect(body.issues).toHaveLength(500);
    expect(body.issues[0]?.offset_ms).toBe(0);
    expect(body.issues.at(-1)?.offset_ms).toBe(499);
  });

  it('AITR-05 (b) correct_form_pct null (không có khung đánh giá) thì ném lỗi thay vì bịa số', () => {
    const empty = run(TR, [NOBODY(1000)], 2000).result;
    const input = { set_id: 101, result: empty, mistakes: SQ_DETAIL.mistakes, analyzed_at: '2026-11-29T03:00:00.000Z' };
    expect(() => buildPoseAnalysisRequest(input)).toThrow(RangeError);
  });

  it('AITR-05 (e) aiWeightPrefill theo hiệp set_no lớn nhất, rồi mục tiêu', () => {
    const noSets = { ...SE1, sets: [] };
    expect(aiWeightPrefill(SE1, TARGET_SE1)).toBe(60);
    expect(aiWeightPrefill(noSets, TARGET_SE1)).toBe(50);
    expect(aiWeightPrefill(noSets, null)).toBeNull();
    // Hiệp cuối không ghi tạ thì không lùi về hiệp trước mà dùng mục tiêu; đặt ngược thứ tự để kiểm theo set_no.
    const lastNull = {
      ...SE1,
      sets: [exerciseSet({ id: 302, set_no: 2, weight_kg: null }), exerciseSet({ id: 301, set_no: 1, weight_kg: 55 })],
    };
    expect(aiWeightPrefill(lastNull, TARGET_SE1)).toBe(50);
  });

  it('AITR-05 (e) aiWeightPrefill chọn theo set_no chứ không theo vị trí trong mảng', () => {
    const reversed = { ...SE1, sets: [...SE1.sets].reverse() };
    expect(aiWeightPrefill(reversed, null)).toBe(60);
    const bodyweight = { ...SE1, sets: [exerciseSet({ id: 303, set_no: 1, weight_kg: 0 })] };
    expect(aiWeightPrefill(bodyweight, TARGET_SE1)).toBe(0);
  });
});

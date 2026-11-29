import { isBodyInFrame, nextAlignment, type AlignmentState } from '@/screens/ai-trainer/alignment';
import { formatFormPct, formatTempoLine, lastAnalysisLine } from '@/screens/ai-trainer/ai-format';
import { ALIGN_COUNTDOWN_SECONDS } from '@/screens/ai-trainer/constants';
import { skeletonSegments, type SkeletonSegment } from '@/screens/ai-trainer/skeleton';
import { checkPose, measureJoint } from '@/utils/pose';

import {
  makePoseAnalysis,
  NOBODY,
  px,
  SEQ,
  seqFrame,
  sq,
  TR,
  TR0,
  withAllVisibility,
  withVisibility,
} from '../test-utils/fe-ai-trainer-pose-data';

const ALL_KEYS = [
  'cross:hip',
  'cross:shoulder',
  'left:elbow-wrist',
  'left:hip-knee',
  'left:knee-ankle',
  'left:shoulder-elbow',
  'left:shoulder-hip',
  'right:elbow-wrist',
  'right:hip-knee',
  'right:knee-ankle',
  'right:shoulder-elbow',
  'right:shoulder-hip',
];

function sortedKeys(segments: SkeletonSegment[]): string[] {
  return segments.map((segment) => segment.key).sort();
}

function violatingKeys(segments: SkeletonSegment[]): string[] {
  return segments.filter((segment) => segment.is_violation).map((segment) => segment.key).sort();
}

describe('fixture sq', () => {
  it.each([
    [170, 170],
    [95, 30],
    [150, 35],
    [165, 50],
    [125, 170],
  ])('AITR-02 sq(t, %d, %d) dựng đúng góc gối và góc hông', (knee, hip) => {
    const landmarks = px(sq(0, knee, hip));
    expect(landmarks).toHaveLength(33);
    expect(measureJoint(landmarks, ['hip', 'knee', 'ankle'], 0.5)?.angle_deg).toBeCloseTo(knee, 1);
    expect(measureJoint(landmarks, ['shoulder', 'hip', 'knee'], 0.5)?.angle_deg).toBeCloseTo(hip, 1);
    expect(measureJoint(landmarks, ['hip', 'knee', 'ankle'], 0.5)?.side).toBe('left');
  });

  it('AITR-02 SEQ có 14 khung, F14 không có người', () => {
    expect(SEQ).toHaveLength(14);
    expect(seqFrame(1).t_ms).toBe(10000);
    expect(seqFrame(14)).toEqual(NOBODY(19000));
    expect(() => seqFrame(15)).toThrow(RangeError);
  });
});

describe('nextAlignment', () => {
  it('AITR-01 đếm ngược 3-2-1 theo t_ms, mất người thì đếm lại', () => {
    const calls: [boolean, number][] = [
      [true, 0],
      [true, 999],
      [true, 1000],
      [true, 2001],
      [false, 2500],
      [true, 2600],
      [true, 5599],
      [true, 5600],
    ];
    const results: AlignmentState[] = [];
    let prev: AlignmentState = { ready_since_ms: null, seconds_left: null, is_done: false };
    for (const [isReady, t] of calls) {
      prev = nextAlignment(prev, isReady, t);
      results.push(prev);
    }
    expect(results.map((r) => r.seconds_left)).toEqual([3, 3, 2, 1, null, 3, 1, 0]);
    expect(results.map((r) => r.ready_since_ms)).toEqual([0, 0, 0, 0, null, 2600, 2600, 2600]);
    expect(results.map((r) => r.is_done)).toEqual([false, false, false, false, false, false, false, true]);
    expect(ALIGN_COUNTDOWN_SECONDS).toBe(3);
  });

  it('AITR-01 không đủ điều kiện trả null, null, false', () => {
    expect(nextAlignment({ ready_since_ms: 100 }, false, 9000)).toEqual({
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
    });
  });
});

describe('isBodyInFrame', () => {
  it('AITR-02 cần đo được khớp rep và mọi khớp của checks', () => {
    const frame = sq(0, 170, 170);
    const dimShoulder = withVisibility(frame, 'shoulder', 'left', 0.3);
    expect(isBodyInFrame(TR, px(frame), 0.5)).toBe(true);
    expect(isBodyInFrame(TR, px(dimShoulder), 0.5)).toBe(false);
    expect(isBodyInFrame(TR0, px(dimShoulder), 0.5)).toBe(true);
    expect(isBodyInFrame(TR, [], 0.5)).toBe(false);
  });
});

describe('skeletonSegments', () => {
  const options = { minVisibility: 0.5, width: 1000, isMirrored: false };

  it('AITR-02 chỉ vẽ đoạn có hai đầu thấy rõ và tô đoạn vi phạm', () => {
    const landmarks = px(sq(0, 95, 30));
    const violations = checkPose(TR, landmarks, 'bottom');
    expect(violations.map((v) => v.mistake_code)).toEqual(['SQUAT_BACK_ROUNDING']);
    const segments = skeletonSegments(landmarks, violations, options);
    expect(sortedKeys(segments)).toEqual(['left:hip-knee', 'left:knee-ankle', 'left:shoulder-hip']);
    expect(violatingKeys(segments)).toEqual(['left:hip-knee', 'left:shoulder-hip']);
    const shoulderHip = segments.find((segment) => segment.key === 'left:shoulder-hip');
    expect(shoulderHip).toMatchObject({ x1: landmarks[11]?.x, y1: landmarks[11]?.y, x2: 500, y2: 500 });
  });

  it('AITR-02 mọi landmark thấy rõ thì đủ 12 đoạn, đoạn cross không vi phạm', () => {
    const landmarks = px(withAllVisibility(sq(0, 95, 30), 0.9));
    const violations = checkPose(TR, landmarks, 'bottom');
    const segments = skeletonSegments(landmarks, violations, options);
    expect(sortedKeys(segments)).toEqual(ALL_KEYS);
    expect(violatingKeys(segments)).toEqual(['left:hip-knee', 'left:shoulder-hip']);
    expect(segments.filter((segment) => segment.key.startsWith('cross:')).every((s) => !s.is_violation)).toBe(true);
  });

  it('AITR-02 lật gương đổi x thành width − x', () => {
    const landmarks = px(sq(0, 95, 30));
    const violations = checkPose(TR, landmarks, 'bottom');
    const plain = skeletonSegments(landmarks, violations, options);
    const mirrored = skeletonSegments(landmarks, violations, { ...options, isMirrored: true });
    expect(mirrored.map((s) => s.key)).toEqual(plain.map((s) => s.key));
    mirrored.forEach((segment, i) => {
      expect(segment.x1).toBeCloseTo(1000 - (plain[i]?.x1 ?? Number.NaN), 6);
      expect(segment.x2).toBeCloseTo(1000 - (plain[i]?.x2 ?? Number.NaN), 6);
      expect(segment.y1).toBe(plain[i]?.y1);
      expect(segment.is_violation).toBe(plain[i]?.is_violation);
    });
  });

  it('AITR-02 bỏ đoạn thiếu điểm hoặc toạ độ không hữu hạn, thiếu visibility coi là 1', () => {
    // Bỏ visibility (coi là 1), gối trái NaN, cắt mảng trước hai cổ chân (chỉ số 27, 28).
    const landmarks = px(sq(0, 95, 30)).map(({ x, y }) => ({ x, y }));
    landmarks[25] = { x: Number.NaN, y: 0 };
    const segments = skeletonSegments(landmarks.slice(0, 27), [], options);
    expect(sortedKeys(segments)).toEqual([
      'cross:hip',
      'cross:shoulder',
      'left:elbow-wrist',
      'left:shoulder-elbow',
      'left:shoulder-hip',
      'right:elbow-wrist',
      'right:hip-knee',
      'right:shoulder-elbow',
      'right:shoulder-hip',
    ]);
    expect(skeletonSegments([], [], options)).toEqual([]);
  });
});

describe('ai-format', () => {
  it('AITR-06 formatTempoLine làm tròn 1 chữ số kiểu vi-VN', () => {
    expect(formatTempoLine({ eccentric_ms: 1000, concentric_ms: 500 })).toBe('Xuống 1 s • Lên 0,5 s');
    expect(formatTempoLine({ eccentric_ms: 833, concentric_ms: 667 })).toBe('Xuống 0,8 s • Lên 0,7 s');
    expect(formatTempoLine({ eccentric_ms: 3000, concentric_ms: 1000 })).toBe('Xuống 3 s • Lên 1 s');
  });

  it('AITR-06 formatFormPct', () => {
    expect(formatFormPct(84.62)).toBe('84,6 %');
    expect(formatFormPct(100)).toBe('100 %');
    expect(formatFormPct(null)).toBe('—');
  });

  it('AITR-06 lastAnalysisLine ghép %, số rep và ngày', () => {
    expect(lastAnalysisLine(makePoseAnalysis())).toBe('Lần trước: 76 % đúng form • 8 rep • 26/11/2026');
    expect(
      lastAnalysisLine(
        makePoseAnalysis({ detected_rep_count: null, analyzed_at: null, created_at: '2026-11-25T03:00:00Z' }),
      ),
    ).toBe('Lần trước: 76 % đúng form • 25/11/2026');
    expect(lastAnalysisLine(makePoseAnalysis({ correct_form_pct: null })).startsWith('Lần trước: — đúng form')).toBe(true);
  });
});

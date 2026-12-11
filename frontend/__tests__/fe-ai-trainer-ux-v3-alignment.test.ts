/**
 * Unit test cho căn khung dung sai `ALIGN_GRACE_MS = 400`
 * (spec fe-ai-trainer-ux-v3 §2.4, §5: AIUX-07).
 */
import { nextAlignmentWithGrace, type AlignmentState } from '@/screens/ai-trainer/alignment';
import { ALIGN_GRACE_MS } from '@/screens/ai-trainer/constants';
import { createTrainerEngine, INITIAL_ALIGNMENT } from '@/screens/ai-trainer/trainer-engine';
import type { PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, type JointName, type Side } from '@/utils/pose';

import { NOBODY, sq, TR } from '../test-utils/fe-ai-trainer-pose-data';

const VISIBLE_VISIBILITY = 0.9;
const ALIGNMENT_KEYS = ['is_done', 'ready_since_ms', 'seconds_left'];

function withPoint(
  frame: PoseFrame,
  joint: JointName,
  side: Side,
  point: { x: number; y: number },
): PoseFrame {
  const index = LANDMARK_INDEX[joint][side];
  const landmarks = frame.landmarks.map((landmark, i) =>
    i === index ? { ...landmark, x: point.x, y: point.y, visibility: VISIBLE_VISIBILITY } : landmark,
  );
  return { ...frame, landmarks };
}

/** Khung xoay chính diện (`wrong_angle` với bài `side` TR, phỏng theo `fe-camera-framing.test.tsx`). */
function facingCameraAt(t_ms: number): PoseFrame {
  let frame = sq(t_ms, 170, 170);
  frame = withPoint(frame, 'shoulder', 'left', { x: 0.5, y: 0.3 });
  frame = withPoint(frame, 'hip', 'left', { x: 0.5, y: 0.5 });
  frame = withPoint(frame, 'knee', 'left', { x: 0.5, y: 0.75 });
  frame = withPoint(frame, 'ankle', 'left', { x: 0.5, y: 0.9 });
  frame = withPoint(frame, 'shoulder', 'right', { x: 0.65, y: 0.3 });
  frame = withPoint(frame, 'hip', 'right', { x: 0.65, y: 0.5 });
  return frame;
}

describe('nextAlignmentWithGrace (spec fe-ai-trainer-ux-v3 §2.4)', () => {
  it('AIUX-07 hàm thuần giữ đếm ngược khi khung chưa sẵn sàng cách khung sẵn sàng gần nhất dưới 400 ms', () => {
    expect(ALIGN_GRACE_MS).toBe(400);

    const step0 = nextAlignmentWithGrace(INITIAL_ALIGNMENT, true, 0, null);
    expect(step0).toEqual({ ready_since_ms: 0, seconds_left: 3, is_done: false });

    const step1 = nextAlignmentWithGrace(step0, true, 1000, 0);
    expect(step1).toEqual({ ready_since_ms: 0, seconds_left: 2, is_done: false });

    // Cách khung sẵn sàng gần nhất 399 ms (< 400 ms): đếm ngược chạy tiếp, không đặt lại.
    const stepGrace = nextAlignmentWithGrace(step1, false, 1399, 1000);
    expect(stepGrace).toEqual({ ready_since_ms: 0, seconds_left: 2, is_done: false });
    expect(Object.keys(stepGrace).sort()).toEqual(ALIGNMENT_KEYS);

    const step2 = nextAlignmentWithGrace(stepGrace, true, 2000, 1000);
    expect(step2).toEqual({ ready_since_ms: 0, seconds_left: 1, is_done: false });

    const stepDone = nextAlignmentWithGrace(step2, true, 3000, 2000);
    expect(stepDone).toEqual({ ready_since_ms: 0, seconds_left: 0, is_done: true });
    expect(Object.keys(stepDone).sort()).toEqual(ALIGNMENT_KEYS);
  });

  it('AIUX-07 hàm thuần đặt lại đếm ngược ở biên đúng 400 ms và trên 400 ms', () => {
    const prev: AlignmentState = { ready_since_ms: 0, seconds_left: 2, is_done: false };

    const atBoundary = nextAlignmentWithGrace(prev, false, 1400, 1000);
    expect(atBoundary).toEqual({ ready_since_ms: null, seconds_left: null, is_done: false });
    expect(Object.keys(atBoundary).sort()).toEqual(ALIGNMENT_KEYS);

    const pastBoundary = nextAlignmentWithGrace(prev, false, 1500, 1000);
    expect(pastBoundary).toEqual({ ready_since_ms: null, seconds_left: null, is_done: false });
  });

  it('AIUX-07 hàm thuần đặt lại khi chưa từng sẵn sàng và không bao giờ kết thúc ở khung chưa sẵn sàng', () => {
    expect(nextAlignmentWithGrace(INITIAL_ALIGNMENT, false, 100, null)).toEqual({
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
    });
    expect(nextAlignmentWithGrace(INITIAL_ALIGNMENT, false, 100, 50)).toEqual({
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
    });
    expect(nextAlignmentWithGrace({ ready_since_ms: 0 }, false, 100, null)).toEqual({
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
    });

    // Dù đã quá 3 giây kể từ ready_since_ms, khung chưa sẵn sàng vẫn giữ seconds_left >= 1 và is_done = false.
    const atThreeSecondsNotReady = nextAlignmentWithGrace({ ready_since_ms: 0 }, false, 3000, 2700);
    expect(atThreeSecondsNotReady).toEqual({ ready_since_ms: 0, seconds_left: 1, is_done: false });
    expect(Object.keys(atThreeSecondsNotReady).sort()).toEqual(ALIGNMENT_KEYS);
  });
});

describe('createTrainerEngine căn khung dung sai (spec fe-ai-trainer-ux-v3 §2.4)', () => {
  it('AIUX-07 engine giữ ready_since_ms khi wrong_angle hoặc mất người chớp nhoáng < 400 ms và sang tracking đúng mốc 3 giây', () => {
    const engine = createTrainerEngine(TR);

    expect(engine.feed(sq(0, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 3, is_done: false, framing_issue: null },
      vibrations: [],
    });
    expect(engine.feed(sq(1000, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 2, is_done: false, framing_issue: null },
      vibrations: [],
    });

    // Xoay sai góc trong 399 ms: giữ nguyên ready_since_ms = 0, không thêm key ngoài AlignmentState.
    expect(engine.feed(facingCameraAt(1399))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 2, is_done: false, framing_issue: 'wrong_angle' },
      vibrations: [],
    });

    expect(engine.feed(sq(2000, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 1, is_done: false, framing_issue: null },
      vibrations: [],
    });

    // Mất người chớp nhoáng 300 ms: vẫn giữ đếm ngược.
    expect(engine.feed(NOBODY(2300))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 1, is_done: false, framing_issue: 'no_person' },
      vibrations: [],
    });

    // Đúng mốc 3 giây với khung sẵn sàng -> chuyển sang tracking.
    expect(engine.feed(sq(3000, 170, 170)).stage).toBe('tracking');
  });

  it('AIUX-07 engine đặt lại đếm ngược khi khung chưa sẵn sàng kéo dài từ 400 ms trở lên', () => {
    const engine = createTrainerEngine(TR);
    engine.feed(sq(0, 170, 170));
    engine.feed(sq(1000, 170, 170));

    // Khung chưa sẵn sàng lúc 1200 ms (< 400 ms) giữ đếm ngược nhưng KHÔNG cập nhật lastReadyMs.
    expect(engine.feed(facingCameraAt(1200))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 2, is_done: false, framing_issue: 'wrong_angle' },
      vibrations: [],
    });

    // Đến 1400 ms (đúng 400 ms kể từ khung sẵn sàng 1000 ms) -> phải đặt lại.
    expect(engine.feed(facingCameraAt(1400))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'wrong_angle' },
      vibrations: [],
    });

    // Khung sẵn sàng mới bắt đầu đếm lại từ 3 giây.
    expect(engine.feed(sq(1500, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 1500, seconds_left: 3, is_done: false, framing_issue: null },
      vibrations: [],
    });

    // Kiểm tra biên 400 ms với NOBODY.
    expect(engine.feed(NOBODY(1900))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'no_person' },
      vibrations: [],
    });
  });

  it('AIUX-07 engine không sang tracking ở khung chưa sẵn sàng dù quá mốc 3 giây trong cửa sổ dung sai', () => {
    const engine = createTrainerEngine(TR);
    engine.feed(sq(0, 170, 170));
    engine.feed(sq(2700, 170, 170));

    expect(engine.feed(NOBODY(3000))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 1, is_done: false, framing_issue: 'no_person' },
      vibrations: [],
    });

    expect(engine.feed(sq(3050, 170, 170)).stage).toBe('tracking');
  });
});

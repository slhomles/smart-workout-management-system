import { render, screen } from '@testing-library/react-native';

import { AligningOverlay } from '@/screens/ai-trainer/AligningOverlay';
import { isBodyInFrame, nextAlignment, type AlignmentState } from '@/screens/ai-trainer/alignment';
import { ALIGN_COUNTDOWN_SECONDS } from '@/screens/ai-trainer/constants';
import { evaluateFraming, framingHint, type FrameSize } from '@/screens/ai-trainer/framing';
import { createTrainerEngine, INITIAL_ALIGNMENT, type EngineStep } from '@/screens/ai-trainer/trainer-engine';
import type { PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, type ExerciseRule, type JointName, type Side } from '@/utils/pose';

import { NOBODY, px, sq, TR, TR0, withVisibility } from '../test-utils/fe-ai-trainer-pose-data';
import { mockTrainerApi, pressStart, renderTrainer, sendFrame } from '../test-utils/fe-ai-trainer-screen';
import { cleanupClients, resetWorkoutState } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/ai-trainer');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/workout');
jest.mock('@/services/auth');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(20_000);

const NOT_READY_HINT = 'Lùi lại để toàn thân lọt vào khung hình';
const BODY_CLIPPED_HINT = 'Lùi lại một bước để không bị cắt người ở mép khung hình';
const WRONG_ANGLE_SIDE_HINT = 'Hãy quay ngang người so với camera';
const WRONG_ANGLE_FRONT_HINT = 'Hãy quay thẳng mặt về phía camera';
const READY_HINT = 'Đã thấy toàn thân';

const MIN_VISIBILITY = 0.5;
const NON_SQUARE_SIZE: FrameSize = { width: 720, height: 1280 };
const TR_FRONT: ExerciseRule = { ...TR, view: 'front' };
const VISIBLE_VISIBILITY = 0.9;

type TorsoLayout = {
  span: number;
  leftTorso: number;
  rightTorso: number;
  rightShoulderVisibility?: number;
  rightHipVisibility?: number;
};

function withPoint(
  frame: PoseFrame,
  joint: JointName,
  side: Side,
  point: { x: number; y: number; visibility?: number },
): PoseFrame {
  const index = LANDMARK_INDEX[joint][side];
  const landmarks = frame.landmarks.map((landmark, i) => {
    if (i !== index) return landmark;
    const next = { ...landmark, x: point.x, y: point.y };
    if (point.visibility !== undefined) next.visibility = point.visibility;
    return next;
  });
  return { ...frame, landmarks };
}

function uprightFrame(layout: TorsoLayout): PoseFrame {
  const shoulderY = 0.3;
  const leftX = 0.5;
  const rightX = leftX + layout.span;
  let frame = sq(0, 170, 170);
  frame = withPoint(frame, 'shoulder', 'left', { x: leftX, y: shoulderY, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'hip', 'left', { x: leftX, y: shoulderY + layout.leftTorso, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'knee', 'left', { x: leftX, y: 0.75, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'ankle', 'left', { x: leftX, y: 0.9, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'shoulder', 'right', {
    x: rightX,
    y: shoulderY,
    visibility: layout.rightShoulderVisibility ?? VISIBLE_VISIBILITY,
  });
  frame = withPoint(frame, 'hip', 'right', {
    x: rightX,
    y: shoulderY + layout.rightTorso,
    visibility: layout.rightHipVisibility ?? VISIBLE_VISIBILITY,
  });
  return frame;
}

function withSize(frame: PoseFrame, size: FrameSize): PoseFrame {
  return { ...frame, width: size.width, height: size.height };
}

function sizeOf(frame: PoseFrame): FrameSize {
  return { width: frame.width, height: frame.height };
}

function at(frame: PoseFrame, t_ms: number): PoseFrame {
  return { ...frame, t_ms };
}

function facingCameraAt(t_ms: number): PoseFrame {
  return at(uprightFrame({ span: 0.15, leftTorso: 0.2, rightTorso: 0.2 }), t_ms);
}

function expectAligningStep(step: EngineStep): AlignmentState {
  expect(step.stage).toBe('aligning');
  if (step.stage !== 'aligning') throw new Error('Expected aligning step');
  return step.alignment;
}

describe('evaluateFraming', () => {
  it('FCAF-01 trả no_person khi pxLandmarks rỗng', () => {
    expect(evaluateFraming(TR, [], { width: 1000, height: 1000 }, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'no_person',
    });

    const nobody = NOBODY(0);
    expect(evaluateFraming(TR, px(nobody), sizeOf(nobody), MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'no_person',
    });
  });

  it('FCAF-02 trả low_visibility khi thiếu khớp vai hoặc visibility dưới ngưỡng', () => {
    const dimShoulder = withVisibility(sq(0, 170, 170), 'shoulder', 'left', 0.3);
    expect(evaluateFraming(TR, px(dimShoulder), sizeOf(dimShoulder), MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'low_visibility',
    });

    const missingShoulder = px(sq(0, 170, 170)).slice(0, LANDMARK_INDEX.shoulder.left);
    expect(evaluateFraming(TR, missingShoulder, { width: 1000, height: 1000 }, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'low_visibility',
    });

    const nanShoulder = withPoint(sq(0, 170, 170), 'shoulder', 'left', { x: Number.NaN, y: 0.5 });
    expect(evaluateFraming(TR, px(nanShoulder), sizeOf(nanShoulder), MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'low_visibility',
    });

    // Đối chứng: TR0 không có checks nên không yêu cầu khớp vai.
    expect(evaluateFraming(TR0, px(dimShoulder), sizeOf(dimShoulder), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });
  });

  it('FCAF-03 trả body_clipped khi cổ chân hoặc khớp đang dùng nằm sát biên khung hình', () => {
    const base = withSize(sq(0, 170, 170), NON_SQUARE_SIZE);

    const clippedBottom = withPoint(base, 'ankle', 'left', { x: 0.5, y: 0.99 });
    expect(evaluateFraming(TR, px(clippedBottom), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });

    const clippedLeft = withPoint(base, 'ankle', 'left', { x: 0.01, y: 0.5 });
    expect(evaluateFraming(TR, px(clippedLeft), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });

    const clippedRight = withPoint(base, 'ankle', 'left', { x: 0.99, y: 0.5 });
    expect(evaluateFraming(TR, px(clippedRight), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });

    // Khớp từ rule.checks (vai trái sát biên trên).
    const clippedCheckTop = withPoint(base, 'shoulder', 'left', { x: 0.5, y: 0.01 });
    expect(evaluateFraming(TR, px(clippedCheckTop), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });

    // Đối chứng: TR0 không dùng khớp vai nên không tính vai bị sát biên.
    expect(evaluateFraming(TR0, px(clippedCheckTop), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });
  });

  it('FCAF-04 trả wrong_angle cho bài side khi tỉ lệ vai/thân vượt 0.55 và ưu tiên body_clipped', () => {
    const facingCamera = uprightFrame({ span: 0.15, leftTorso: 0.2, rightTorso: 0.2 });
    expect(evaluateFraming(TR, px(facingCamera), sizeOf(facingCamera), MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'wrong_angle',
    });

    // Chỉ hông trái rõ (hông phải mờ 0.3) vẫn tính torsoHeight từ bên trái.
    const oneHipVisible = uprightFrame({
      span: 0.15,
      leftTorso: 0.2,
      rightTorso: 0.2,
      rightHipVisibility: 0.3,
    });
    expect(evaluateFraming(TR, px(oneHipVisible), sizeOf(oneHipVisible), MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'wrong_angle',
    });

    // Thứ tự ưu tiên: body_clipped chạy trước wrong_angle.
    const clippedAndWrongAngle = withPoint(facingCamera, 'ankle', 'left', { x: 0.5, y: 0.99 });
    expect(
      evaluateFraming(TR, px(clippedAndWrongAngle), sizeOf(clippedAndWrongAngle), MIN_VISIBILITY),
    ).toEqual({
      is_ready: false,
      issue: 'body_clipped',
    });
  });

  it('FCAF-05 trả is_ready true cho bài side khi chỉ một bên rõ, tỉ lệ hợp lệ hoặc torsoHeight bằng 0', () => {
    const singleSide = sq(0, 170, 170);
    expect(evaluateFraming(TR, px(singleSide), sizeOf(singleSide), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    const narrowSide = uprightFrame({ span: 0.04, leftTorso: 0.2, rightTorso: 0.2 });
    expect(evaluateFraming(TR, px(narrowSide), sizeOf(narrowSide), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    // Span lớn nhưng vai phải mờ (chỉ thấy một vai) → không báo wrong_angle.
    const oneShoulder = uprightFrame({
      span: 0.3,
      leftTorso: 0.2,
      rightTorso: 0.2,
      rightShoulderVisibility: 0.3,
    });
    expect(evaluateFraming(TR, px(oneShoulder), sizeOf(oneShoulder), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    // Trung bình hai bên: torso trái 0.2, phải 0.3 → trung bình 0.25; span 0.13 → ratio 0.52 (≤ 0.55).
    const averagedTorso = uprightFrame({ span: 0.13, leftTorso: 0.2, rightTorso: 0.3 });
    expect(evaluateFraming(TR, px(averagedTorso), sizeOf(averagedTorso), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    // Biên đúng 0.55 (110 / 200) vẫn hợp lệ do so sánh nghiêm ngặt (>).
    const exactSideBoundary = uprightFrame({ span: 0.11, leftTorso: 0.2, rightTorso: 0.2 });
    expect(
      evaluateFraming(TR, px(exactSideBoundary), sizeOf(exactSideBoundary), MIN_VISIBILITY),
    ).toEqual({
      is_ready: true,
      issue: null,
    });

    // Spec §6 ý 3 (sửa 03/12/2026): độ dài thân đo bằng khoảng cách thật; vai trùng hông cả hai bên
    // (torsoHeight = 0) bỏ qua kiểm tra wrong_angle, không chia 0. Vai và hông chỉ trùng y là thân nằm ngang (FCAF-17).
    // Vai trùng hông cũng làm góc hông không đo được nên low_visibility đứng trước; điều cần là không báo wrong_angle.
    let zeroTorso = uprightFrame({ span: 0.2, leftTorso: 0.2, rightTorso: 0.2 });
    zeroTorso = withPoint(zeroTorso, 'shoulder', 'left', { x: 0.3, y: 0.6, visibility: VISIBLE_VISIBILITY });
    zeroTorso = withPoint(zeroTorso, 'hip', 'left', { x: 0.3, y: 0.6, visibility: VISIBLE_VISIBILITY });
    zeroTorso = withPoint(zeroTorso, 'shoulder', 'right', { x: 0.7, y: 0.6, visibility: VISIBLE_VISIBILITY });
    zeroTorso = withPoint(zeroTorso, 'hip', 'right', { x: 0.7, y: 0.6, visibility: VISIBLE_VISIBILITY });
    expect(evaluateFraming(TR, px(zeroTorso), sizeOf(zeroTorso), MIN_VISIBILITY)).toEqual({
      is_ready: false,
      issue: 'low_visibility',
    });

    // Chỉ một bên suy biến (vai phải trùng hông phải) thì bỏ bên đó khỏi trung bình: thân 0,2, vai 0,1 → 0,5 hợp lệ
    // (nếu tính cả bên 0 thì thân còn 0,1 và tỉ lệ 1,0 bị báo nhầm wrong_angle).
    let oneDegenerate = uprightFrame({ span: 0.1, leftTorso: 0.2, rightTorso: 0.2 });
    oneDegenerate = withPoint(oneDegenerate, 'hip', 'right', { x: 0.6, y: 0.3, visibility: VISIBLE_VISIBILITY });
    expect(evaluateFraming(TR, px(oneDegenerate), sizeOf(oneDegenerate), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });
  });

  it('FCAF-06 phân biệt wrong_angle và hợp lệ cho bài front theo ngưỡng 0.25', () => {
    const turnedSideways = uprightFrame({ span: 0.03, leftTorso: 0.2, rightTorso: 0.2 });
    expect(
      evaluateFraming(TR_FRONT, px(turnedSideways), sizeOf(turnedSideways), MIN_VISIBILITY),
    ).toEqual({
      is_ready: false,
      issue: 'wrong_angle',
    });

    const facingFront = uprightFrame({ span: 0.13, leftTorso: 0.2, rightTorso: 0.2 });
    expect(evaluateFraming(TR_FRONT, px(facingFront), sizeOf(facingFront), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    // Chỉ thấy một vai → bỏ qua kiểm tra wrong_angle.
    const oneShoulderFront = uprightFrame({
      span: 0.03,
      leftTorso: 0.2,
      rightTorso: 0.2,
      rightShoulderVisibility: 0.3,
    });
    expect(
      evaluateFraming(TR_FRONT, px(oneShoulderFront), sizeOf(oneShoulderFront), MIN_VISIBILITY),
    ).toEqual({
      is_ready: true,
      issue: null,
    });

    // Biên đúng 0.25 (50 / 200) vẫn hợp lệ do so sánh nghiêm ngặt (<).
    const exactFrontBoundary = uprightFrame({ span: 0.05, leftTorso: 0.2, rightTorso: 0.2 });
    expect(
      evaluateFraming(TR_FRONT, px(exactFrontBoundary), sizeOf(exactFrontBoundary), MIN_VISIBILITY),
    ).toEqual({
      is_ready: true,
      issue: null,
    });
  });

  it('FCAF-07 trả is_ready true khi khớp ở biên an toàn và không tính bên không được chọn', () => {
    const base = withSize(sq(0, 170, 170), NON_SQUARE_SIZE);
    const safeMargins = withPoint(
      withPoint(base, 'ankle', 'left', { x: 0.5, y: 0.95 }),
      'shoulder',
      'left',
      { x: 0.05, y: 0.5 },
    );
    expect(evaluateFraming(TR, px(safeMargins), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    // Biên đúng 0.03 và 0.97 vẫn hợp lệ vì điều kiện cắt là so sánh nghiêm ngặt (< / >).
    const exactBoundary = withPoint(
      withPoint(base, 'ankle', 'left', { x: 0.5, y: 0.97 }),
      'shoulder',
      'left',
      { x: 0.03, y: 0.5 },
    );
    expect(evaluateFraming(TR, px(exactBoundary), NON_SQUARE_SIZE, MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });

    // Fixture sq đặt bên phải ở (0, 0) với visibility 0.1 — bên không được chọn không gây body_clipped.
    const original = sq(0, 170, 170);
    expect(evaluateFraming(TR, px(original), sizeOf(original), MIN_VISIBILITY)).toEqual({
      is_ready: true,
      issue: null,
    });
  });
});

describe('createTrainerEngine ở giai đoạn aligning (spec fe-camera-framing §2.1)', () => {
  it('FCAF-08 reset đếm ngược khi xoay chính diện, gắn framing_issue và dùng đúng kích thước khung', () => {
    const engine = createTrainerEngine(TR);
    engine.feed(sq(0, 170, 170));
    engine.feed(sq(1000, 170, 170));
    expect(engine.feed(sq(2000, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 0, seconds_left: 1, is_done: false, framing_issue: null },
      vibrations: [],
    });

    const wrongAngleExpected: EngineStep = {
      stage: 'aligning',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'wrong_angle' },
      vibrations: [],
    };
    expect(engine.feed(facingCameraAt(2500))).toEqual(wrongAngleExpected);
    // Quá mốc 3 giây cũ (3000, 3500) vẫn phải ở aligning do đã reset.
    expect(engine.feed(facingCameraAt(3000))).toEqual(wrongAngleExpected);
    expect(engine.feed(facingCameraAt(3500))).toEqual(wrongAngleExpected);

    // Chứng minh engine truyền kích thước thật của khung (720x1280) vào evaluateFraming.
    const nonSquareBase = withSize(sq(3600, 170, 170), NON_SQUARE_SIZE);
    const clippedAnkle = withPoint(nonSquareBase, 'ankle', 'left', { x: 0.5, y: 0.99 });
    expect(engine.feed(clippedAnkle)).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'body_clipped' },
      vibrations: [],
    });
    const safeAnkle = withPoint(at(nonSquareBase, 3700), 'ankle', 'left', { x: 0.5, y: 0.95 });
    expect(engine.feed(safeAnkle)).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 3700, seconds_left: 3, is_done: false, framing_issue: null },
      vibrations: [],
    });
  });

  it('FCAF-09 quay lại đúng góc ngang đủ 3 giây thì chuyển sang tracking đúng mốc và không chặn khi tracking', () => {
    const engine = createTrainerEngine(TR);
    engine.feed(sq(0, 170, 170));
    engine.feed(sq(2000, 170, 170));
    expect(engine.feed(facingCameraAt(2500))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'wrong_angle' },
      vibrations: [],
    });

    expect(engine.feed(sq(4000, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 4000, seconds_left: 3, is_done: false, framing_issue: null },
      vibrations: [],
    });
    expect(engine.feed(sq(6999, 170, 170))).toEqual({
      stage: 'aligning',
      alignment: { ready_since_ms: 4000, seconds_left: 1, is_done: false, framing_issue: null },
      vibrations: [],
    });

    const started = engine.feed(sq(7000, 170, 170));
    expect(started.stage).toBe('tracking');
    // Spec §3: đã vào tracking thì framing check không chạy và không đưa ngược về aligning.
    expect(engine.feed(facingCameraAt(7500)).stage).toBe('tracking');
  });

  it('FCAF-12 giữ nguyên tương thích ngược cho nextAlignment, INITIAL_ALIGNMENT, isBodyInFrame và chuỗi AITR-13', () => {
    expect(ALIGN_COUNTDOWN_SECONDS).toBe(3);
    expect(INITIAL_ALIGNMENT).toEqual({ ready_since_ms: null, seconds_left: null, is_done: false });
    expect(Object.keys(INITIAL_ALIGNMENT).sort()).toEqual(['is_done', 'ready_since_ms', 'seconds_left']);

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
    let prev: AlignmentState = INITIAL_ALIGNMENT;
    const results = calls.map(([isReady, t]) => {
      prev = nextAlignment(prev, isReady, t);
      return prev;
    });
    expect(results).toEqual([
      { ready_since_ms: 0, seconds_left: 3, is_done: false },
      { ready_since_ms: 0, seconds_left: 3, is_done: false },
      { ready_since_ms: 0, seconds_left: 2, is_done: false },
      { ready_since_ms: 0, seconds_left: 1, is_done: false },
      { ready_since_ms: null, seconds_left: null, is_done: false },
      { ready_since_ms: 2600, seconds_left: 3, is_done: false },
      { ready_since_ms: 2600, seconds_left: 1, is_done: false },
      { ready_since_ms: 2600, seconds_left: 0, is_done: true },
    ]);
    for (const item of results) {
      expect(Object.keys(item).sort()).toEqual(['is_done', 'ready_since_ms', 'seconds_left']);
    }

    const engine = createTrainerEngine(TR);
    const aligningFrames = [NOBODY(5000), sq(6000, 170, 170), sq(7000, 170, 170), sq(8000, 170, 170), NOBODY(8500), sq(9000, 170, 170)];
    const alignments = aligningFrames.map((frame) => expectAligningStep(engine.feed(frame)));
    expect(alignments.map((a) => a.seconds_left)).toEqual([null, 3, 2, 1, null, 3]);
    expect(alignments.map((a) => a.framing_issue)).toEqual(['no_person', null, null, null, 'no_person', null]);
    expect(engine.feed(sq(12000, 170, 170)).stage).toBe('tracking');

    expect(isBodyInFrame(TR, px(sq(0, 170, 170)), MIN_VISIBILITY)).toBe(true);
    expect(isBodyInFrame(TR, px(NOBODY(0)), MIN_VISIBILITY)).toBe(false);
    expect(isBodyInFrame(TR, [], MIN_VISIBILITY)).toBe(false);
  });
});

function queryRing() {
  return screen.queryByLabelText(/^Còn \d+ giây$/);
}

describe('AligningOverlay hiện hướng dẫn khung hình (spec fe-camera-framing §2.3)', () => {
  it('FCAF-10 hiện hướng dẫn quay ngang cho bài side và gắn accessibilityLiveRegion polite', async () => {
    const alignment: AlignmentState = {
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
      framing_issue: 'wrong_angle',
    };
    await render(<AligningOverlay alignment={alignment} view="side" />);

    const hint = screen.getByText(WRONG_ANGLE_SIDE_HINT);
    expect(hint).toBeTruthy();
    expect(hint.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.queryByText(WRONG_ANGLE_FRONT_HINT)).toBeNull();
    expect(screen.queryByText(NOT_READY_HINT)).toBeNull();
    expect(screen.queryByText(READY_HINT)).toBeNull();
    expect(queryRing()).toBeNull();
  });

  it('FCAF-10 hiện hướng dẫn quay thẳng mặt cho bài front', async () => {
    const alignment: AlignmentState = {
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
      framing_issue: 'wrong_angle',
    };
    await render(<AligningOverlay alignment={alignment} view="front" />);

    const hint = screen.getByText(WRONG_ANGLE_FRONT_HINT);
    expect(hint).toBeTruthy();
    expect(hint.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.queryByText(WRONG_ANGLE_SIDE_HINT)).toBeNull();
    expect(screen.queryByText(NOT_READY_HINT)).toBeNull();
    expect(screen.queryByText(READY_HINT)).toBeNull();
    expect(queryRing()).toBeNull();
  });

  it('FCAF-11 hiện hướng dẫn lùi lại một bước khi body_clipped', async () => {
    const alignment: AlignmentState = {
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
      framing_issue: 'body_clipped',
    };
    await render(<AligningOverlay alignment={alignment} view="side" />);

    expect(screen.getByText(BODY_CLIPPED_HINT)).toBeTruthy();
    expect(screen.queryByText(NOT_READY_HINT)).toBeNull();
    expect(screen.queryByText(READY_HINT)).toBeNull();
    expect(queryRing()).toBeNull();
  });

  it('FCAF-11 giữ nguyên câu lùi lại toàn thân khi no_person', async () => {
    const alignment: AlignmentState = {
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
      framing_issue: 'no_person',
    };
    await render(<AligningOverlay alignment={alignment} view="side" />);

    expect(screen.getByText(NOT_READY_HINT)).toBeTruthy();
    expect(screen.queryByText(BODY_CLIPPED_HINT)).toBeNull();
    expect(screen.queryByText(READY_HINT)).toBeNull();
    expect(queryRing()).toBeNull();
  });

  it.each<{ label: string; alignment: AlignmentState }>([
    {
      label: 'low_visibility',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'low_visibility' },
    },
    {
      label: 'null',
      alignment: { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: null },
    },
    {
      label: 'INITIAL_ALIGNMENT thiếu key framing_issue',
      alignment: INITIAL_ALIGNMENT,
    },
  ])('FCAF-11 giữ câu tương thích AITR-12/13 khi framing_issue là $label', async ({ alignment }) => {
    await render(<AligningOverlay alignment={alignment} view="front" />);

    expect(screen.getByText(NOT_READY_HINT)).toBeTruthy();
    expect(screen.queryByText(BODY_CLIPPED_HINT)).toBeNull();
    expect(screen.queryByText(READY_HINT)).toBeNull();
    expect(queryRing()).toBeNull();
  });

  it('FCAF-11 hiện Đã thấy toàn thân và vòng đếm ngược khi sẵn sàng', async () => {
    const alignment: AlignmentState = {
      ready_since_ms: 0,
      seconds_left: 3,
      is_done: false,
      framing_issue: null,
    };
    await render(<AligningOverlay alignment={alignment} view="side" />);

    expect(screen.getByText(READY_HINT)).toBeTruthy();
    expect(screen.getByLabelText('Còn 3 giây')).toBeTruthy();
    expect(screen.queryByText(NOT_READY_HINT)).toBeNull();
    expect(screen.queryByText(BODY_CLIPPED_HINT)).toBeNull();
  });

  it('FCAF-11 framingHint ánh xạ đủ mọi framing_issue và view theo spec §2.3', () => {
    expect(framingHint('body_clipped', 'front')).toBe(BODY_CLIPPED_HINT);
    expect(framingHint('wrong_angle', 'side')).toBe(WRONG_ANGLE_SIDE_HINT);
    expect(framingHint('wrong_angle', 'front')).toBe(WRONG_ANGLE_FRONT_HINT);
    expect(framingHint('no_person', 'side')).toBe(NOT_READY_HINT);
    expect(framingHint('low_visibility', 'front')).toBe(NOT_READY_HINT);
    expect(framingHint(null, 'side')).toBe(NOT_READY_HINT);
    expect(framingHint(undefined, 'front')).toBe(NOT_READY_HINT);
  });
});

describe('Nối dây màn AiTrainerScreen truyền view tới AligningOverlay (spec fe-camera-framing §2.3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetWorkoutState();
    mockTrainerApi();
  });

  afterEach(async () => {
    await cleanupClients();
  });

  it('FCAF-10 màn AI Trainer bài side hiện hướng dẫn quay ngang khi xoay chính diện rồi đếm ngược khi quay ngang', async () => {
    await renderTrainer();
    await pressStart();

    await sendFrame(facingCameraAt(5000));
    expect(screen.getByText(WRONG_ANGLE_SIDE_HINT)).toBeTruthy();
    expect(screen.queryByText(NOT_READY_HINT)).toBeNull();
    expect(screen.queryByText(READY_HINT)).toBeNull();

    await sendFrame(sq(6000, 170, 170));
    expect(screen.getByText(READY_HINT)).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.queryByText(WRONG_ANGLE_SIDE_HINT)).toBeNull();
  });
});

type Point = { x: number; y: number };
type TorsoPoints = { leftShoulder: Point; rightShoulder: Point; leftHip: Point; rightHip: Point };

/** Khung có hai vai, hai hông rõ ở vị trí cho trước (khung vuông nên toạ độ chuẩn hoá tỉ lệ với pixel). */
function torsoFrame(points: TorsoPoints): PoseFrame {
  let frame = sq(0, 170, 170);
  frame = withPoint(frame, 'shoulder', 'left', { ...points.leftShoulder, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'shoulder', 'right', { ...points.rightShoulder, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'hip', 'left', { ...points.leftHip, visibility: VISIBLE_VISIBILITY });
  frame = withPoint(frame, 'hip', 'right', { ...points.rightHip, visibility: VISIBLE_VISIBILITY });
  return frame;
}

function issueOf(rule: ExerciseRule, frame: PoseFrame) {
  return evaluateFraming(rule, px(frame), sizeOf(frame), MIN_VISIBILITY).issue;
}

describe('wrong_angle đo bằng khoảng cách thật, không phụ thuộc thân đứng/cúi/nằm (spec fe-camera-framing §2.2 ý 4)', () => {
  it('FCAF-17 nằm ngang nhìn nghiêng (chống đẩy, plank): không báo wrong_angle cho bài side', () => {
    // Thân nằm ngang: hiệu dọc vai–hông chỉ 0,01 (cách đo cũ cho tỉ lệ 3,0 > 0,55); độ dài thân thật ≈ 0,35.
    const lying = torsoFrame({
      leftShoulder: { x: 0.3, y: 0.6 },
      rightShoulder: { x: 0.33, y: 0.6 },
      leftHip: { x: 0.65, y: 0.61 },
      rightHip: { x: 0.68, y: 0.61 },
    });
    expect(issueOf(TR, lying)).not.toBe('wrong_angle');
  });

  it('FCAF-18 cúi người (chèo tạ, deadlift): không báo wrong_angle cho bài side', () => {
    // Thân nghiêng ~68°: hiệu dọc 0,10 (cách đo cũ: 0,08/0,10 = 0,8 > 0,55); độ dài thân thật ≈ 0,27 → tỉ lệ ≈ 0,30.
    const bentOver = torsoFrame({
      leftShoulder: { x: 0.35, y: 0.45 },
      rightShoulder: { x: 0.43, y: 0.45 },
      leftHip: { x: 0.6, y: 0.55 },
      rightHip: { x: 0.68, y: 0.55 },
    });
    expect(issueOf(TR, bentOver)).not.toBe('wrong_angle');
  });

  it('FCAF-19 tỉ lệ không đổi khi xoay thân 90°: chính diện vẫn bị bắt dù đang nằm', () => {
    // Chính diện đứng thẳng: vai rộng 0,15, thân 0,2 → 0,75 > 0,55 → wrong_angle cho bài side.
    const upright = torsoFrame({
      leftShoulder: { x: 0.45, y: 0.3 },
      rightShoulder: { x: 0.6, y: 0.3 },
      leftHip: { x: 0.45, y: 0.5 },
      rightHip: { x: 0.6, y: 0.5 },
    });
    // Cùng tư thế xoay 90° (nằm, mặt hướng camera): cách đo cũ thấy vai rộng 0 nên bỏ sót.
    const rotated = torsoFrame({
      leftShoulder: { x: 0.3, y: 0.45 },
      rightShoulder: { x: 0.3, y: 0.6 },
      leftHip: { x: 0.5, y: 0.45 },
      rightHip: { x: 0.5, y: 0.6 },
    });
    expect(issueOf(TR, upright)).toBe('wrong_angle');
    expect(issueOf(TR, rotated)).toBe('wrong_angle');
    // Bài front: chính diện là đúng góc ở cả hai tư thế.
    expect(issueOf(TR_FRONT, upright)).not.toBe('wrong_angle');
    expect(issueOf(TR_FRONT, rotated)).not.toBe('wrong_angle');
  });
});

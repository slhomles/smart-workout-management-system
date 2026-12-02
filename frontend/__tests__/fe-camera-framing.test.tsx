import { evaluateFraming, type FrameSize } from '@/screens/ai-trainer/framing';
import type { PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, type ExerciseRule, type JointName, type Side } from '@/utils/pose';

import { NOBODY, px, sq, TR, TR0, withVisibility } from '../test-utils/fe-ai-trainer-pose-data';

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

    // Spec §6 ý 3: vai và hông trùng y (torsoHeight = 0) bỏ qua kiểm tra wrong_angle, không chia 0.
    let zeroTorso = uprightFrame({ span: 0.2, leftTorso: 0.2, rightTorso: 0.2 });
    zeroTorso = withPoint(zeroTorso, 'shoulder', 'left', { x: 0.3, y: 0.6, visibility: VISIBLE_VISIBILITY });
    zeroTorso = withPoint(zeroTorso, 'hip', 'left', { x: 0.5, y: 0.6, visibility: VISIBLE_VISIBILITY });
    zeroTorso = withPoint(zeroTorso, 'shoulder', 'right', { x: 0.7, y: 0.6, visibility: VISIBLE_VISIBILITY });
    zeroTorso = withPoint(zeroTorso, 'hip', 'right', { x: 0.7, y: 0.6, visibility: VISIBLE_VISIBILITY });
    expect(evaluateFraming(TR, px(zeroTorso), sizeOf(zeroTorso), MIN_VISIBILITY)).toEqual({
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

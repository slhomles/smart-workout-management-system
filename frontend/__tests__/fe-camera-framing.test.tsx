import { evaluateFraming, type FrameSize } from '@/screens/ai-trainer/framing';
import type { PoseFrame } from '@/types/ai-trainer';
import { LANDMARK_INDEX, type JointName, type Side } from '@/utils/pose';

import { NOBODY, px, sq, TR, TR0, withVisibility } from '../test-utils/fe-ai-trainer-pose-data';

const MIN_VISIBILITY = 0.5;
const NON_SQUARE_SIZE: FrameSize = { width: 720, height: 1280 };

function withPoint(
  frame: PoseFrame,
  joint: JointName,
  side: Side,
  point: { x: number; y: number },
): PoseFrame {
  const index = LANDMARK_INDEX[joint][side];
  const landmarks = frame.landmarks.map((landmark, i) =>
    i === index ? { ...landmark, x: point.x, y: point.y } : landmark,
  );
  return { ...frame, landmarks };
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
